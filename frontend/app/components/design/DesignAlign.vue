<template>
  <div class="p-2 space-y-1.5 text-xs">
    <div v-for="(row, axis) in ALIGN" :key="axis" class="flex items-center gap-1">
      <span class="w-3 font-mono font-bold">{{ 'XYZ'[axis] }}</span>
      <DsButton
        v-for="(mode, index) in ALIGN_MODES" :key="mode" size="xs" variant="soft" color="neutral" class="w-20 justify-center"
        :data-testid="`design-align-${'xyz'[axis]}-${mode}`" @click="emit('align', axis as 0 | 1 | 2, mode)"
      >
        {{ locale === 'fr' ? row.fr[index] : row.en[index] }}
      </DsButton>
    </div>
  </div>
</template>

<script setup lang="ts">
/** The ways to align the objects that are picked, on each axis. */
defineProps<{ locale: 'fr' | 'en' }>();
const emit = defineEmits<{ align: [axis: 0 | 1 | 2, mode: (typeof ALIGN_MODES)[number]] }>();

const ALIGN_MODES = ['min', 'centre', 'max'] as const;
const ALIGN = [
  { fr: ['Gauche', 'Centre', 'Droite'], en: ['Left', 'Centre', 'Right'] },
  { fr: ['Avant', 'Centre', 'Arrière'], en: ['Front', 'Centre', 'Back'] },
  { fr: ['Bas', 'Centre', 'Haut'], en: ['Bottom', 'Centre', 'Top'] },
];
</script>
