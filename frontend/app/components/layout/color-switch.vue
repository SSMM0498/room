<script lang="ts" setup>
import type { DsMenuItem } from '~/utils/ds';

// The menu has no element of its own: a class given to this component goes to its button.
defineOptions({ inheritAttrs: false });

const colorMode = useColorMode();
const { t } = useI18n();

/** The three theme choices, in order. */
const modes = [
  { value: 'light', icon: 'i-ph-sun-dim-duotone', key: 'header.light_mode' },
  { value: 'dark', icon: 'i-ph-moon-stars-duotone', key: 'header.dark_mode' },
  { value: 'system', icon: 'i-ph-desktop-duotone', key: 'header.system_mode' },
] as const;

const items = computed<DsMenuItem[][]>(() => [
  modes.map(m => ({
    label: t(m.key),
    icon: colorMode.preference === m.value ? 'i-ri-check-line' : m.icon,
    onSelect: () => { colorMode.preference = m.value; },
  })),
]);
</script>

<template>
  <DsMenu :items="items" align="end">
    <DsButton v-bind="$attrs" :icon="colorMode.value === 'dark' ? 'i-ph-moon-stars-duotone' : 'i-ph-sun-dim-duotone'" variant="ghost" :aria-label="t('header.light_mode')" />
  </DsMenu>
</template>
