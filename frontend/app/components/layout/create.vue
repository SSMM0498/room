<template>
  <!-- What a signed-in account can create. The word appears where the header has room for it. -->
  <DsMenu align="end" :items="items">
    <DsButton size="sm" icon="i-ri-add-line" class="max-xl:w-9 max-xl:h-9 max-xl:px-0" :aria-label="$t('header.create.button')" data-testid="create">
      <span class="hidden xl:inline">{{ $t('header.create.button') }}</span>
    </DsButton>
  </DsMenu>
</template>

<script setup lang="ts">
import type { DsMenuItem } from '~/utils/ds';

const { t } = useI18n();
const localePath = useLocalePath();
const user = useAuthUser();

const items = computed<DsMenuItem[][]>(() => {
  const everyone: DsMenuItem[] = [
    { label: t('header.create.montage'), icon: 'i-ri-cpu-line', to: localePath('/arduino') },
    { label: t('header.create.model'), icon: 'i-ri-box-3-line', to: localePath('/design') },
    { label: t('header.create.tutorial'), icon: 'i-ri-slideshow-line', to: localePath('/publish') },
    { label: t('header.create.liveArduino'), icon: 'i-ri-live-line', to: localePath({ path: '/arduino', query: { teach: '1' } }) },
    { label: t('header.create.liveDesign'), icon: 'i-ri-live-line', to: localePath({ path: '/design', query: { teach: '1' } }) },
  ];
  if (user.value?.role !== 'admin') return [everyone];
  return [everyone, [
    { label: t('header.create.course'), icon: 'i-ri-graduation-cap-line', to: localePath({ path: '/publish', query: { kind: 'course' } }) },
    { label: t('header.create.product'), icon: 'i-ri-shopping-bag-3-line', to: localePath({ path: '/admin', query: { tab: 'shop', create: '1' } }) },
  ]];
});
</script>
