<template>
  <!-- Teaching live, in the panel of the courses of both workshops: now, or announced for later. -->
  <form class="space-y-2 text-xs" data-testid="live-form" @submit.prevent="submit">
    <h4 class="font-semibold">{{ fr ? 'Enseigner en direct' : 'Teach live' }}</h4>
    <p class="text-gray-500">
      {{ fr
        ? 'Votre atelier et votre voix sont diffusés à tous ceux qui ouvrent le live. À la fin, vous pourrez le publier comme un cours.'
        : 'Your workshop and your voice are broadcast to everyone who opens the live. At the end you can publish it as a course.' }}
    </p>
    <p v-if="!user?.verified" class="text-amber-600">
      {{ fr ? 'Il faut un compte dont l’adresse est vérifiée.' : 'It takes an account with a verified address.' }}
    </p>
    <template v-else>
      <DsInput v-model="title" size="xs" class="w-full" :maxlength="80" :placeholder="fr ? 'Titre du live' : 'Title of the live'" data-testid="live-title" />
      <div class="flex flex-wrap gap-x-4 gap-y-1">
        <DsCheckbox v-if="!later" v-model="voice" :label="fr ? 'Avec ma voix' : 'With my voice'" data-testid="live-voice" />
        <DsCheckbox v-model="later" :label="fr ? 'Programmer pour plus tard' : 'Schedule for later'" data-testid="live-later" />
      </div>
      <DsInput
        v-if="later" v-model="at" type="datetime-local" size="xs" class="w-full" :min="localTime(new Date())"
        :aria-label="fr ? 'Date et heure du live' : 'Date and time of the live'" data-testid="live-at"
      />
      <DsButton
        type="submit" size="xs" :color="later ? 'primary' : 'error'" :icon="later ? 'i-ri-calendar-line' : 'i-heroicons-signal'"
        :loading="busy" :disabled="!title.trim() || (later && !at)" data-testid="live-start"
      >
        {{ later ? (fr ? 'Programmer' : 'Schedule') : (fr ? 'Passer en direct' : 'Go live') }}
      </DsButton>

      <div v-if="planned.length" class="space-y-1 pt-1">
        <p class="font-semibold">{{ fr ? 'Mes lives programmés' : 'My scheduled lives' }}</p>
        <div v-for="live in planned" :key="live.id" class="flex items-center gap-1.5" :data-testid="`planned-${live.id}`">
          <span class="flex-1 min-w-0">
            <span class="block truncate font-medium">{{ live.title }}</span>
            <span class="block text-gray-500">{{ liveDate(live.starts!, locale) }}</span>
          </span>
          <DsButton type="button" size="xs" color="error" icon="i-heroicons-signal" data-testid="planned-start" @click="emit('start', live.title, voice, live.id)">
            {{ fr ? 'Démarrer' : 'Start' }}
          </DsButton>
          <DsButton
            type="button" size="xs" variant="ghost" color="neutral" icon="i-heroicons-link"
            :title="fr ? 'Copier le lien du live' : 'Copy the link of the live'" :aria-label="fr ? 'Copier le lien du live' : 'Copy the link of the live'" @click="copyLink(live)"
          />
          <DsButton
            type="button" size="xs" variant="ghost" color="error" icon="i-heroicons-trash"
            :title="fr ? 'Annuler ce live' : 'Cancel this live'" :aria-label="fr ? 'Annuler ce live' : 'Cancel this live'" data-testid="planned-cancel" @click="cancel(live)"
          />
        </div>
      </div>
    </template>
  </form>
</template>

<script setup lang="ts">
import type { Workshop } from '#shared/types/school';

const props = defineProps<{ workshop: Workshop; locale: 'fr' | 'en' }>();
/** `planned` is the id of the live announced before, when it is that one that begins. */
const emit = defineEmits<{ start: [title: string, voice: boolean, planned?: string] }>();

const fr = computed(() => props.locale === 'fr');
const user = useAuthUser();
const { lives, refresh, announce, cancel, copyLink } = usePlannedLives();
// Prepared on the page "Create": its title is already there.
const draft = useLiveDraft();
const title = ref(draft.value?.title ?? '');
const voice = ref(draft.value?.voice ?? true);
draft.value = null;
const later = ref(false);
const at = ref('');
const busy = ref(false);
const planned = computed(() => lives.value.filter(live => live.workshop === props.workshop));
onMounted(refresh);

async function submit() {
  const name = title.value.trim();
  if (!name || busy.value) return;
  if (!later.value) return emit('start', name, voice.value);
  busy.value = true;
  if (await announce(name, props.workshop, at.value)) {
    title.value = at.value = '';
    later.value = false;
  }
  busy.value = false;
}
</script>
