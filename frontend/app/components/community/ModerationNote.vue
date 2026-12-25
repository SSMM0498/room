<template>
  <p class="text-sm">
    <template v-for="(part, i) in parts" :key="i">
      <span v-if="i">, </span>{{ part }}
    </template>
  </p>
</template>

<script setup lang="ts">
/** A moderation note: reason codes from the pre-sort (translated) or free text from an administrator. */
const props = defineProps<{ note: string }>();
const { t, te } = useI18n();
const parts = computed(() => props.note.split(', ').map(code => (te(`community.reasons.${code}`) ? t(`community.reasons.${code}`) : code)));
</script>
