<template>
  <div
    class="shrink-0 border-t px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs bg-white dark:bg-gray-900"
    :class="stance === 'follow' ? 'border-gray-200 dark:border-gray-800' : 'border-amber-400 dark:border-amber-500'" data-testid="live-bar" :data-stance="stance"
  >
    <DsTag color="error" variant="solid" size="sm">{{ fr ? 'En direct' : 'Live' }}</DsTag>
    <span class="min-w-0 flex-1 basis-48">
      <span class="block font-semibold truncate">{{ title }}</span>
      <span class="block text-gray-500 truncate" data-testid="live-status">{{ status }}</span>
    </span>

    <div class="flex flex-wrap items-center gap-1.5">
      <DsButton v-if="soundBlocked" size="sm" icon="i-heroicons-speaker-wave" data-testid="live-sound" @click="emit('sound')">{{ fr ? 'Activer le son' : 'Turn the sound on' }}</DsButton>
      <template v-if="stance === 'follow' && signedIn && !watchOnly">
        <DsButton size="sm" variant="soft" icon="i-heroicons-wrench-screwdriver" data-testid="live-try" @click="emit('try', false)">{{ fr ? 'Essayer sur une copie' : 'Try on a copy' }}</DsButton>
        <DsButton v-if="hasCopy" size="sm" variant="ghost" color="neutral" @click="emit('try', true)">{{ fr ? 'Reprendre ma copie' : 'Back to my copy' }}</DsButton>
      </template>
      <template v-if="stance === 'try'">
        <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-bookmark" @click="emit('keep')">{{ fr ? 'Copier dans Mes montages' : 'Copy to My montages' }}</DsButton>
        <DsButton size="sm" icon="i-heroicons-signal" data-testid="live-back" @click="emit('back')">{{ fr ? 'Revenir au direct' : 'Back to the live' }}</DsButton>
      </template>
      <DsButton v-if="stance === 'share'" size="sm" color="warning" icon="i-heroicons-stop" data-testid="live-stop-sharing" @click="emit('stopSharing')">{{ fr ? 'Arrêter de partager' : 'Stop sharing' }}</DsButton>
      <DsButton
        v-if="signedIn && !watchOnly && (stance === 'follow' || stance === 'try')" size="sm" :variant="hand ? 'solid' : 'soft'" :color="hand ? 'warning' : 'neutral'"
        icon="i-heroicons-hand-raised" :aria-pressed="hand" data-testid="live-hand" @click="emit('hand', !hand)"
      >
        {{ hand ? (fr ? 'Baisser la main' : 'Lower my hand') : (fr ? 'Lever la main' : 'Raise my hand') }}
      </DsButton>
      <DsButton size="sm" variant="soft" color="neutral" icon="i-heroicons-chat-bubble-left-right" data-testid="live-panel-toggle" @click="emit('panel')">Questions</DsButton>
      <DsMenu v-if="signedIn" :items="more">
        <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-ellipsis-horizontal" :aria-label="fr ? 'Plus' : 'More'" />
      </DsMenu>
      <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-x-mark" data-testid="live-leave" @click="emit('leave')">{{ fr ? 'Quitter' : 'Leave' }}</DsButton>
    </div>
  </div>
</template>

<script setup lang="ts">
/** Under the workshop, for a learner who follows a live. */
import type { LiveStance } from '~/composables/useLiveRoom';
import type { DsMenuItem } from '~/utils/ds';

const props = defineProps<{
  title: string; author: string; stance: LiveStance; hand: boolean; connected: boolean; paused: boolean; hostAway: boolean; sharing: string;
  soundBlocked: boolean; signedIn: boolean; watchOnly: boolean; hasCopy: boolean; canEnd: boolean; locale: 'fr' | 'en';
  /** What is worked on: a circuit, or a model in the 3D workshop. */
  thing?: 'circuit' | 'model';
}>();
const emit = defineEmits<{
  sound: []; try: [resume: boolean]; back: []; keep: []; stopSharing: []; hand: [up: boolean]; panel: []; leave: []; report: []; end: [];
}>();
const fr = computed(() => props.locale === 'fr');
const thing = computed(() => (props.thing === 'model' ? { fr: 'modèle', Fr: 'Modèle', en: 'model', En: 'Model' } : { fr: 'montage', Fr: 'Montage', en: 'circuit', En: 'Circuit' }));

const status = computed(() => {
  const say = (french: string, english: string) => (fr.value ? french : english);
  if (!props.connected) return say('Connexion…', 'Connecting…');
  if (props.stance === 'try') return say('Vous essayez sur votre copie. Le live continue.', 'You are trying on your copy. The live goes on.');
  if (props.stance === 'share') return say(`Tout le monde voit votre ${thing.value.fr}. L’instructeur peut le modifier.`, `Everyone sees your ${thing.value.en}. The instructor can change it.`);
  if (props.hostAway) return say('L’instructeur a perdu la connexion. On l’attend…', 'The instructor lost the connection. Waiting…');
  if (props.paused) return say('Le live est en pause', 'The live is paused');
  if (props.stance === 'control') return say(`Vous avez la main sur le ${thing.value.fr} de l’instructeur`, `You have control of the instructor’s ${thing.value.en}`);
  if (props.sharing) return say(`${thing.value.Fr} de ${props.sharing}`, `${thing.value.En} of ${props.sharing}`);
  return say(`Avec ${props.author}`, `With ${props.author}`);
});

const more = computed<DsMenuItem[][]>(() => [[
  { label: fr.value ? 'Signaler ce live' : 'Report this live', icon: 'i-heroicons-flag', onSelect: () => emit('report') },
  ...(props.canEnd ? [{ label: fr.value ? 'Arrêter ce live' : 'Stop this live', icon: 'i-heroicons-stop', onSelect: () => emit('end') }] : []),
]]);
</script>
