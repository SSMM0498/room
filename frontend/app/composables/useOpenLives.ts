import type { LiveCard } from '#shared/types/live';
import { getApiErrorMessage } from '~/utils/api-error';

const REFRESH_MS = 20_000;
/** The components on screen that show the lives: they share one list and one timer. */
let users = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/** The lives in progress, then those announced by oneself and by the authors one follows. */
export function useOpenLives() {
  const { t } = useI18n();
  const localePath = useLocalePath();
  const user = useAuthUser() as Ref<{ id: string; role?: string } | null>;
  const toast = useToast();
  const lives = useState<LiveCard[]>('open-lives', () => []);

  async function refresh() {
    // The pages do without the lives when they cannot be read.
    lives.value = await $fetch<LiveCard[]>('/api/live').catch(() => lives.value);
  }
  onMounted(() => {
    if (users++) return;
    void refresh();
    timer = setInterval(() => { if (!document.hidden) void refresh(); }, REFRESH_MS);
  });
  onBeforeUnmount(() => {
    if (--users || !timer) return;
    clearInterval(timer);
    timer = null;
  });

  const isMine = (live: LiveCard) => live.author.id === user.value?.id;
  /** An announced live opens for its author only, who starts it from the workshop. */
  const linkOf = (live: LiveCard) => (!live.starts || isMine(live) ? localePath({ path: workshopPath(live.workshop), query: { live: live.id } }) : null);
  const mayCancel = (live: LiveCard) => !!live.starts && (isMine(live) || user.value?.role === 'admin');

  async function cancel(live: LiveCard) {
    if (!window.confirm(t('catalog.live.cancelConfirm', { title: live.title }))) return;
    try {
      await $fetch(`/api/live/${live.id}/end`, { method: 'POST' });
    } catch (error) {
      toast.add({ title: getApiErrorMessage(error, t('community.error')), color: 'error' });
    }
    await refresh();
  }

  return { lives, isMine, linkOf, mayCancel, cancel };
}
