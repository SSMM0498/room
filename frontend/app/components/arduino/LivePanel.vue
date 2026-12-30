<template>
  <section
    class="flex flex-col min-h-0 text-xs max-lg:absolute max-lg:inset-0 z-40 lg:relative pointer-events-auto"
    :class="[WORKSHOP_ISLAND, folded ? 'max-lg:hidden lg:self-end lg:mt-auto lg:shrink-0' : 'lg:flex-[2] lg:min-h-56 lg:w-0 lg:min-w-full']" data-testid="live-panel" :data-folded="folded"
  >
    <header class="flex items-center gap-1 px-1.5 h-11 shrink-0">
      <div class="flex items-center gap-0.5 p-0.5 rounded-pill bg-elevated">
        <button
          v-for="tab in tabs" :key="tab.id" type="button" :data-testid="`live-tab-${tab.id}`" :aria-pressed="!folded && shown === tab.id"
          class="h-7 px-2 rounded-pill font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors outline-none focus-visible:ring-3 focus-visible:ring-primary/35"
          :class="!folded && shown === tab.id ? 'bg-inverted text-inverted' : 'text-muted hover:text-default'" @click="show(tab.id)"
        >
          {{ tab.label }}
          <span v-if="tab.badge" class="min-w-4 px-1 rounded-full bg-amber-500 text-white text-center text-[10px] leading-4 font-bold" :data-testid="`live-badge-${tab.id}`">{{ tab.badge }}</span>
        </button>
      </div>
      <workshop-fold v-model="folded" class="ml-auto max-lg:hidden" :what="fr ? 'Questions et participants' : 'Questions and people'" />
      <DsButton class="ml-auto lg:hidden" size="sm" variant="ghost" color="neutral" icon="i-heroicons-x-mark-20-solid" :aria-label="fr ? 'Fermer' : 'Close'" @click="folded = true" />
    </header>

    <div v-show="!folded" class="flex-1 min-h-0 flex flex-col">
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
    </div>
  </section>
</template>

<script setup lang="ts">
/** An island of the right column during a live, which folds into a pill: the questions, and who is there. It takes the width of the column, which a long question never widens. */
import { peerColour } from '~/lib/arduino/live/colours';
import { WORKSHOP_ISLAND } from '~/utils/workshop-ui';
import { type LiveMessage, type LivePerson, type LiveRoomView, MAX_MESSAGE_CHARS } from '~/lib/arduino/live/protocol';

const props = defineProps<{ messages: LiveMessage[]; room: LiveRoomView | null; isHost: boolean; signedIn: boolean; waiting: string[]; locale: 'fr' | 'en'; thing?: 'circuit' | 'model' }>();
const emit = defineEmits<{
  say: [text: string]; unsay: [id: string]; control: [id: string, on: boolean]; askShare: [id: string]; stopShare: []; expel: [id: string];
}>();
const folded = defineModel<boolean>('folded', { required: true });

const fr = computed(() => props.locale === 'fr');
/** What is worked on: a circuit, or a model in the 3D workshop. */
const thing = computed(() => (props.thing === 'model' ? (fr.value ? 'modèle' : 'model') : ('circuit')));
const onPhone = computed(() => (fr.value ? 'Son écran est trop petit pour l’atelier' : 'Their screen is too small for the workshop'));
const shown = ref<'chat' | 'people'>('chat');
const text = ref('');
const list = ref<HTMLElement | null>(null);

/** Those who asked for the floor first, then those who take part. */
const people = computed(() => [...props.room?.people ?? []].sort((a, b) =>
  Number(b.hand) - Number(a.hand) || Number(b.control) - Number(a.control) || a.user.username.localeCompare(b.user.username)));
const hands = computed(() => people.value.filter(person => person.hand).length);
const reading = computed(() => !folded.value && shown.value === 'chat');
/** The questions already on screen once: the others are counted on the tab. */
const read = ref(new Set<string>());
watch(() => [reading.value, props.messages] as const, () => {
  if (reading.value) read.value = new Set(props.messages.map(message => message.id));
}, { immediate: true });
const tabs = computed(() => [
  { id: 'chat' as const, label: 'Questions', badge: reading.value ? 0 : props.messages.filter(message => !read.value.has(message.id)).length },
  { id: 'people' as const, label: 'Participants', badge: props.isHost ? hands.value : 0 },
]);
function show(tab: 'chat' | 'people') {
  shown.value = tab;
  folded.value = false;
}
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

watch(() => [props.messages.length, shown.value, folded.value], async () => {
  const el = list.value;
  const atEnd = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  await nextTick();
  if (atEnd) list.value?.scrollTo({ top: list.value.scrollHeight });
}, { immediate: true });
</script>
