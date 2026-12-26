<template>
  <aside class="flex flex-col min-h-0 bg-default text-xs" data-testid="live-panel">
    <header class="flex items-center gap-2 px-3 h-11 shrink-0 border-b border-default">
      <DsButton v-for="tab in tabs" :key="tab.id" size="xs" color="neutral" :variant="shown === tab.id ? 'soft' : 'ghost'" :icon="tab.icon" :data-testid="`live-tab-${tab.id}`" @click="shown = tab.id">
        {{ tab.label }}
        <span v-if="tab.badge" class="ml-0.5 px-1 rounded-full bg-amber-500 text-white">{{ tab.badge }}</span>
      </DsButton>
      <DsButton class="ml-auto" size="xs" variant="ghost" color="neutral" icon="i-heroicons-x-mark-20-solid" :aria-label="fr ? 'Fermer' : 'Close'" @click="emit('close')" />
    </header>

    <template v-if="shown === 'chat'">
      <div ref="list" class="flex-1 min-h-0 overflow-y-auto p-3 space-y-3" role="log">
        <p v-if="messages.length === 0" class="text-gray-500 text-center py-6">
          {{ fr ? 'Aucune question pour l’instant.' : 'No question yet.' }}
        </p>
        <div v-for="message in messages" :key="message.id" class="group flex gap-2" data-testid="live-message">
          <DsAvatar :face="message.from.face" :alt="message.from.username" size="sm" class="shrink-0" />
          <div class="min-w-0 flex-1">
            <p class="font-semibold" :class="message.host ? 'text-primary' : ''">{{ message.from.username }}</p>
            <p class="whitespace-pre-line break-words text-sm">{{ message.text }}</p>
          </div>
          <DsButton
            v-if="isHost" size="xs" variant="ghost" color="neutral" icon="i-heroicons-trash" class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            :aria-label="fr ? 'Supprimer ce message' : 'Delete this message'" @click="emit('unsay', message.id)"
          />
        </div>
      </div>
      <ul v-if="waiting.length > 0" class="shrink-0 max-h-24 overflow-y-auto px-3 pb-2 space-y-1 text-muted" data-testid="live-waiting">
        <li v-for="(question, index) in waiting" :key="index" class="flex items-center gap-1.5">
          <Icon name="i-heroicons-clock" class="size-3.5 shrink-0" :title="fr ? 'En attente d’envoi' : 'Waiting to be sent'" />
          <span class="truncate">{{ question }}</span>
        </li>
      </ul>
      <form v-if="signedIn" class="flex gap-1.5 p-2 border-t border-gray-200 dark:border-gray-800" @submit.prevent="send">
        <DsInput v-model="text" size="sm" class="flex-1 min-w-0" :maxlength="MAX_MESSAGE_CHARS" :placeholder="isHost ? (fr ? 'Écrire à tous…' : 'Write to everyone…') : (fr ? 'Poser une question…' : 'Ask a question…')" data-testid="live-say" />
        <DsButton type="submit" size="sm" icon="i-heroicons-paper-airplane" :disabled="!text.trim()" :aria-label="fr ? 'Envoyer' : 'Send'" />
      </form>
      <p v-else class="p-3 border-t border-gray-200 dark:border-gray-800 text-gray-500">
        {{ fr ? 'Connectez-vous pour poser une question.' : 'Sign in to ask a question.' }}
      </p>
    </template>

    <div v-else class="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
      <p class="px-1 py-1 text-gray-500">{{ countLabel }}</p>
      <div
        v-for="person in people" :key="person.id"
        class="px-2 py-1.5 rounded border border-gray-200 dark:border-gray-800 space-y-1.5" :data-testid="`live-person-${person.user.username}`"
      >
        <div class="flex items-center gap-2">
          <DsAvatar :face="person.user.face" :alt="person.user.username" size="sm" />
          <span class="font-medium truncate">{{ person.user.username }}</span>
          <span v-if="person.n && (person.control || room?.sharing === person.id)" class="size-2.5 rounded-full shrink-0" :style="{ background: peerColour(person.n) }" />
          <Icon v-if="person.hand" name="i-heroicons-hand-raised" class="size-4 text-amber-500 shrink-0" :title="fr ? 'Demande la parole' : 'Raised a hand'" />
          <span class="ml-auto text-gray-500 shrink-0">{{ stateOf(person) }}</span>
        </div>
        <div v-if="isHost" class="flex flex-wrap gap-1">
          <DsButton v-if="person.control" size="xs" variant="soft" color="warning" data-testid="live-take" @click="emit('control', person.id, false)">{{ fr ? 'Reprendre la main' : 'Take control back' }}</DsButton>
          <DsButton v-else-if="room?.sharing === person.id" size="xs" variant="soft" color="warning" data-testid="live-share-stop" @click="emit('stopShare')">{{ fr ? `Revenir à mon ${thing}` : `Back to my ${thing}` }}</DsButton>
          <template v-else>
            <DsButton size="xs" variant="soft" :disabled="!!room?.sharing || person.small" :title="person.small ? onPhone : undefined" data-testid="live-give" @click="emit('control', person.id, true)">{{ fr ? 'Donner la main' : 'Give control' }}</DsButton>
            <DsButton v-if="room?.asked === person.id" size="xs" variant="soft" color="warning" data-testid="live-ask-cancel" @click="emit('stopShare')">{{ fr ? 'Annuler la demande' : 'Cancel the request' }}</DsButton>
            <DsButton v-else size="xs" variant="soft" color="neutral" :disabled="!!room?.sharing || !!room?.asked || person.small" :title="person.small ? onPhone : undefined" data-testid="live-ask-share" @click="emit('askShare', person.id)">{{ fr ? `Demander son ${thing}` : `Ask for their ${thing}` }}</DsButton>
            <DsButton size="xs" variant="ghost" color="error" @click="emit('expel', person.id)">{{ fr ? 'Retirer' : 'Remove' }}</DsButton>
          </template>
        </div>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
/** Beside the workshop during a live: who is there, and the questions. */
import { peerColour } from '~/lib/arduino/live/colours';
import { type LiveMessage, type LivePerson, type LiveRoomView, MAX_MESSAGE_CHARS } from '~/lib/arduino/live/protocol';

const props = defineProps<{ messages: LiveMessage[]; room: LiveRoomView | null; isHost: boolean; signedIn: boolean; waiting: string[]; locale: 'fr' | 'en'; thing?: 'circuit' | 'model' }>();
const emit = defineEmits<{
  close: []; say: [text: string]; unsay: [id: string]; control: [id: string, on: boolean]; askShare: [id: string]; stopShare: []; expel: [id: string];
}>();

const fr = computed(() => props.locale === 'fr');
/** What is worked on: a circuit, or a model in the 3D workshop. */
const thing = computed(() => (props.thing === 'model' ? (fr.value ? 'modèle' : 'model') : (fr.value ? 'montage' : 'circuit')));
const onPhone = computed(() => (fr.value ? 'Son écran est trop petit pour l’atelier' : 'Their screen is too small for the workshop'));
const shown = ref<'chat' | 'people'>('chat');
const text = ref('');
const list = ref<HTMLElement | null>(null);

/** Those who asked for the floor first, then those who take part. */
const people = computed(() => [...props.room?.people ?? []].sort((a, b) =>
  Number(b.hand) - Number(a.hand) || Number(b.control) - Number(a.control) || a.user.username.localeCompare(b.user.username)));
const hands = computed(() => people.value.filter(person => person.hand).length);
const tabs = computed(() => [
  { id: 'chat' as const, icon: 'i-heroicons-chat-bubble-left-right', label: 'Questions', badge: 0 },
  { id: 'people' as const, icon: 'i-heroicons-users', label: 'Participants', badge: props.isHost ? hands.value : 0 },
]);
const countLabel = computed(() => {
  const visitors = (props.room?.viewers ?? 0) - people.value.length;
  const total = props.room?.viewers ?? 0;
  if (fr.value) return `${total} ${total > 1 ? 'personnes suivent' : 'personne suit'} ce live${visitors > 0 ? `, dont ${visitors} sans compte` : ''}`;
  return `${total} ${total === 1 ? 'person follows' : 'people follow'} this live${visitors > 0 ? `, ${visitors} without an account` : ''}`;
});

function stateOf(person: LivePerson) {
  if (person.control) return fr.value ? 'a la main' : 'has control';
  if (props.room?.sharing === person.id) return fr.value ? `partage son ${thing.value}` : `shares their ${thing.value}`;
  if (props.room?.asked === person.id) return fr.value ? 'réponse attendue' : 'waiting for an answer';
  if (person.small) return fr.value ? 'petit écran' : 'small screen';
  return '';
}

function send() {
  if (!text.value.trim()) return;
  emit('say', text.value);
  text.value = '';
}

watch(() => [props.messages.length, shown.value], async () => {
  const el = list.value;
  const atEnd = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  await nextTick();
  if (atEnd) list.value?.scrollTo({ top: list.value.scrollHeight });
}, { immediate: true });
</script>
