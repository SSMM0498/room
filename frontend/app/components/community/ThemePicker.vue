<template>
  <div class="flex flex-wrap gap-2">
    <DsButton
v-for="theme in themes" :key="theme.id" size="sm" :variant="selected.includes(theme.id) ? 'solid' : 'outline'"
      :color="selected.includes(theme.id) ? 'primary' : 'neutral'" @click="toggle(theme.id)">
      {{ locale === 'fr' && theme.name_fr ? theme.name_fr : theme.name }}
    </DsButton>
    <span v-if="!themes.length" class="text-sm text-muted">{{ $t('community.themes.none') }}</span>
  </div>
</template>

<script setup lang="ts">
import type { Theme } from '#shared/types/school';

/** Toggle chips for the themes (at most five, the limit of the field). */
const selected = defineModel<string[]>({ default: () => [] });
const { locale } = useI18n();
const { data } = await useFetch<Theme[]>('/api/themes', { default: () => [] });
const themes = computed(() => data.value ?? []);

function toggle(id: string) {
  if (selected.value.includes(id)) selected.value = selected.value.filter(t => t !== id);
  else if (selected.value.length < 5) selected.value = [...selected.value, id];
}
</script>
