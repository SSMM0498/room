<template>
  <!-- Over the shield of a course being watched: the panels can still be folded. -->
  <DsButton
    class="relative z-35" size="sm" variant="ghost" color="neutral" :icon="folded ? 'i-ri-add-line' : 'i-ri-subtract-line'" :aria-expanded="!folded"
    :title="label" :aria-label="label" @click="folded = !folded"
  />
</template>

<script setup lang="ts">
/** Folds and unfolds a panel of a workshop. */
const props = defineProps<{ what: string }>();
const folded = defineModel<boolean>({ required: true });
const { locale } = useI18n();
const label = computed(() => (locale.value === 'fr'
  ? `${folded.value ? 'Déplier' : 'Replier'} : ${props.what}`
  : `${folded.value ? 'Unfold' : 'Fold'}: ${props.what}`));
</script>
