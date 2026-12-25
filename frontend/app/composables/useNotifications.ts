import type { NotificationList } from '#shared/types/notifications';

/** The notifications of the signed-in account, looked up again every minute while the page is on screen. */
export function useNotifications() {
  const list = useState<NotificationList>('notifications', () => ({ items: [], unread: 0 }));

  async function refresh() {
    try {
      list.value = await $fetch<NotificationList>('/api/notifications');
    } catch {
      // Not worth a message: the next look will tell.
    }
  }

  /** Tells the server they have been seen; the list keeps showing which ones were new. */
  async function markRead() {
    if (!list.value.unread) return;
    list.value.unread = 0;
    await $fetch('/api/notifications/read', { method: 'POST' }).catch(() => undefined);
  }

  let timer: ReturnType<typeof setInterval> | undefined;
  const look = () => { if (!document.hidden) void refresh(); };
  onMounted(() => {
    list.value = { items: [], unread: 0 };
    look();
    timer = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
  });
  onBeforeUnmount(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', look);
  });

  return { list, refresh, markRead };
}
