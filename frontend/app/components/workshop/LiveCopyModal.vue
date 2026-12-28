<template>
  <DsModal :open="title !== null" :title="fr ? 'Votre copie du live' : 'Your copy from the live'" @update:open="emit('later')">
    <template #body>
      <div class="space-y-4 text-sm" data-testid="live-copy">
        <p>
          {{ fr
            ? `Vous avez travaillé sur une copie pendant « ${title} ». Voulez-vous la garder dans Mes créations ? Votre ${thing === 'model' ? 'modèle' : 'circuit'} d’avant le live n’a pas changé.`
            : `You worked on a copy during “${title}”. Do you want to keep it in My creations? Your ${thing === 'model' ? 'model' : 'circuit'} from before the live has not changed.` }}
        </p>
        <div class="flex justify-end gap-2">
          <DsButton variant="ghost" color="neutral" data-testid="live-copy-drop" @click="emit('drop')">{{ fr ? 'Ne pas la garder' : 'Do not keep it' }}</DsButton>
          <DsButton icon="i-heroicons-bookmark" data-testid="live-copy-save" @click="emit('save')">{{ fr ? 'Garder ma copie' : 'Keep my copy' }}</DsButton>
        </div>
      </div>
    </template>
  </DsModal>
</template>

<script setup lang="ts">
/** What a learner made on a copy is not lost with the live: it is offered once the live is over. Closed, it is offered again later. */
const props = defineProps<{ title: string | null; locale: 'fr' | 'en'; thing?: 'circuit' | 'model' }>();
const emit = defineEmits<{ save: []; drop: []; later: [] }>();
const fr = computed(() => props.locale === 'fr');
</script>
