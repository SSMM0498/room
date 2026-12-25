<template>
  <!-- The bell of the header, with the number of unread notifications. Opening it marks
       them as read; the new ones keep their dot until it is closed. -->
  <span class="relative">
  <DsPopover @update:open="onOpen">
    <DsButton
      color="neutral" variant="ghost" icon="i-ri-notification-3-line" data-testid="bell"
      :aria-label="$t('notifications.button', list.unread)" />
    <template #content="{ close }">
      <div class="w-[min(24rem,calc(100vw-1rem))]" data-testid="notifications">
        <h2 class="px-5 pt-4 pb-2 text-lg font-extrabold">{{ $t('notifications.title') }}</h2>
        <p v-if="!list.items.length" class="px-5 pt-2 pb-6 text-sm text-muted">{{ $t('notifications.empty') }}</p>
        <ul v-else class="max-h-[min(28rem,70vh)] overflow-y-auto px-2 pb-2">
          <li v-for="item in list.items" :key="item.id">
            <NuxtLink :to="localePath(item.link || '/')" class="flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-elevated focus-visible:bg-elevated outline-none" @click="close">
              <DsAvatar v-if="item.actor" :face="item.actor.face" :alt="item.actor.username" size="sm" />
              <span v-else class="grid place-items-center size-8 rounded-full bg-elevated shrink-0"><Icon :name="ICONS[item.type]" class="size-4" /></span>
              <span class="grow min-w-0 text-sm">
                <i18n-t :keypath="`notifications.type.${item.type}`" tag="span" class="block break-words" scope="global">
                  <template #who><strong>{{ item.actor?.name || item.actor?.username }}</strong></template>
                  <template #title><strong>{{ item.title }}</strong></template>
                  <template #status>{{ item.detail ? $t(`shop.orders.status.${item.detail}`).toLowerCase() : '' }}</template>
                </i18n-t>
                <span class="text-xs text-muted">{{ timeAgo(item.created, locale) }}</span>
              </span>
              <span v-if="!item.read" class="mt-1.5 size-2 rounded-full bg-primary shrink-0"><span class="sr-only">{{ $t('notifications.new') }}</span></span>
            </NuxtLink>
          </li>
        </ul>
      </div>
    </template>
  </DsPopover>
  <LayoutCount v-if="list.unread" :count="list.unread" />
  </span>
</template>

<script setup lang="ts">
import type { NotificationType } from '#shared/types/notifications';

const { locale } = useI18n();
const localePath = useLocalePath();
const { list, refresh, markRead } = useNotifications();

/** For those that come from no one in particular. */
const ICONS: Record<NotificationType, string> = {
  comment: 'i-ri-chat-3-line', reply: 'i-ri-chat-3-line', course: 'i-ri-slideshow-line', follow: 'i-ri-user-add-line', live: 'i-ri-live-line',
  published: 'i-ri-check-line', refused: 'i-ri-edit-line', removed: 'i-ri-close-line',
  order: 'i-ri-truck-line', review: 'i-ri-eye-line', new_order: 'i-ri-shopping-bag-3-line', error: 'i-ri-bug-line',
};

async function onOpen(open: boolean) {
  // Closed: the dots go, everything has been seen.
  if (!open) return list.value.items.forEach((item) => { item.read = true; });
  await refresh();
  await markRead();
}
</script>
