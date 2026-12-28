import type { LiveCard } from '#shared/types/live';
import type { Workshop } from '#shared/types/school';
import { getApiErrorMessage } from '~/utils/api-error';

/** A live prepared on the page "Create", for the panel of the workshop that opens next. */
export const useLiveDraft = () => useState<{ title: string; voice: boolean } | null>('live-draft', () => null);

/** The value of a date field: the time of this computer, without its zone. */
export const localTime = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

/** The lives the account has announced: listing, announcing, cancelling and sharing them. */
export function usePlannedLives() {
  const { t } = useI18n();
  const user = useAuthUser();
  const toast = useToast();
  const localePath = useLocalePath();
  const lives = ref<LiveCard[]>([]);

  async function refresh() {
    if (!user.value?.verified) return;
    lives.value = await $fetch<LiveCard[]>('/api/live', { query: { mine: 1 } }).catch(() => lives.value);
  }
  const failed = (error: unknown) => toast.add({ title: t('community.live.failed'), description: getApiErrorMessage(error, t('community.error')), color: 'error' });

  /** Whether it was announced; otherwise the reason has been shown. */
  async function announce(title: string, workshop: Workshop, at: string): Promise<boolean> {
    const date = new Date(at);
    if (!(date.getTime() > Date.now())) {
      toast.add({ title: t('community.live.past'), color: 'warning' });
      return false;
    }
    try {
      await $fetch('/api/live', { method: 'POST', body: { title, workshop, starts: date.toISOString() } });
      toast.add({ title: t('community.live.planned'), description: t('community.live.plannedText'), color: 'success' });
      await refresh();
      return true;
    } catch (error) {
      failed(error);
      return false;
    }
  }

  async function cancel(live: LiveCard) {
    if (!window.confirm(t('catalog.live.cancelConfirm', { title: live.title }))) return;
    try {
      await $fetch(`/api/live/${live.id}/end`, { method: 'POST' });
    } catch (error) {
      failed(error);
    }
    await refresh();
  }

  const pathOf = (live: LiveCard) => localePath({ path: workshopPath(live.workshop), query: { live: live.id } });

  async function copyLink(live: LiveCard) {
    const link = new URL(pathOf(live), window.location.origin).href;
    const copied = await navigator.clipboard.writeText(link).then(() => true, () => false);
    toast.add({ title: copied ? t('community.live.linkCopied') : link, color: 'success' });
  }

  return { lives, refresh, announce, cancel, copyLink, pathOf };
}
