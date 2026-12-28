<template>
  <!-- Leads to the page where one chooses what to create. The word appears where the header has room for it. -->
  <DsButton
    size="sm" icon="i-ri-add-line" class="max-xl:w-9 max-xl:h-9 max-xl:px-0" :aria-label="$t('header.create')" data-testid="create"
    :to="localePath('/publish')"
  >
    <span class="hidden xl:inline">{{ $t('header.create') }}</span>
  </DsButton>
</template>

<script setup lang="ts">
const localePath = useLocalePath();
</script>
