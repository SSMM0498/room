import type { NotificationList } from '#shared/types/notifications';

/** The notifications of the signed-in account. The bell asks to `watch`: they are looked up again every minute while the page is on screen. */
export function useNotifications({ watch = false } = {}) {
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

  /** The list was opened: all are read, and the new ones keep their dot until it is closed. */
  async function look(open: boolean) {
    if (!open) return list.value.items.forEach((item) => { item.read = true; });
    await refresh();
    await markRead();
  }

  if (!watch) return { list, look };

  let timer: ReturnType<typeof setInterval> | undefined;
  const poll = () => { if (!document.hidden) void refresh(); };
  onMounted(() => {
    list.value = { items: [], unread: 0 };
    poll();
    timer = setInterval(poll, 60_000);
    document.addEventListener('visibilitychange', poll);
  });
  onBeforeUnmount(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', poll);
  });

  return { list, look };
}
