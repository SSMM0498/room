<template>
  <!-- The bell of the header, with the number of unread notifications. Opening it marks
       them as read; the new ones keep their dot until it is closed. -->
  <span class="relative">
  <DsPopover @update:open="look">
    <DsButton
      color="neutral" variant="ghost" icon="i-ri-notification-3-line" data-testid="bell"
      :aria-label="$t('notifications.button', list.unread)" />
    <template #content="{ close }">
      <div class="w-[min(24rem,calc(100vw-1rem))]" data-testid="notifications">
        <h2 class="px-5 pt-4 pb-2 text-lg font-extrabold">{{ $t('notifications.title') }}</h2>
        <LayoutNotificationList class="max-h-[min(28rem,70vh)]" @open="close" />
      </div>
    </template>
  </DsPopover>
  <LayoutCount v-if="list.unread" :count="list.unread" />
  </span>
</template>

<script setup lang="ts">
const { list, look } = useNotifications({ watch: true });
</script>
