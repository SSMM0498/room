<script setup lang="ts">
import type { DsMenuItem } from '~/utils/ds';

// The class goes to the button: the menu around it draws no element.
defineOptions({ inheritAttrs: false });

const { locales, locale, setLocale } = useI18n();

const items = locales.value.map((item) => {
  if (typeof item == "object") {
    return [{
      label: item.name!,
      onSelect() {
        setLocale(item.code);
      }
    }]
  }
}) as DsMenuItem[][]
</script>

<template>
  <DsMenu :items="items">
    <DsButton
v-bind="$attrs" variant="link" size="xs" color="neutral" :label="locale" icon="i-ri-global-line"
      trailing-icon="i-heroicons-chevron-down-20-solid" />
  </DsMenu>
</template>

