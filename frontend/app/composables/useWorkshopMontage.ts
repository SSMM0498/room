import type { Ref } from 'vue';
import type { ArduinoMontage } from '~/types/arduino';
import type { MontageCard, MontageDetail, Workshop } from '#shared/types/school';

/**
 * The workshop's link to "My montages" on the account (spec, "Montages
 * enregistrés"): a signed-in user's montage is saved automatically; a visitor
 * keeps working in this browser only and loses the montage when leaving.
 *
 * - `open(id)` loads a montage of the account (`/arduino?montage=<id>`). One of
 *   the user's own is then saved automatically on each change; someone else's
 *   is opened as it is, and saving it makes a copy that names its author.
 * - `saveAs(title)` creates a montage in "My montages" from the current one.
 *
 * The 3D workshop uses it too: its models are montages whose `workshop` is `design`.
 */
export function useWorkshopMontage<T extends object = ArduinoMontage>(montage: Ref<T>, paused: () => boolean, workshop: Workshop = 'arduino') {
  const user = useAuthUser();
  const { t } = useI18n();
  const toast = useToast();
  /** The montage of the account being edited, saved automatically. */
  const current = ref<MontageDetail | null>(null);
  /** Someone else's montage, opened as it is: saving it copies it. */
  const foreign = ref<MontageDetail | null>(null);
  const mine = ref<MontageCard[]>([]);
  const saving = ref(false);
  const lastError = ref<string | null>(null);

  const signedIn = computed(() => !!user.value);

  async function refresh() {
    if (!user.value) {
      mine.value = [];
      return;
    }
    try {
      mine.value = await $fetch<MontageCard[]>('/api/montages', { query: { scope: 'mine', workshop } });
    } catch {
      mine.value = [];
    }
  }

  async function open(id: string): Promise<boolean> {
    try {
      const detail = await $fetch<MontageDetail>(`/api/montages/${encodeURIComponent(id)}`);
      // A montage of the other workshop is not one to open here.
      if (detail.workshop !== workshop) return false;
      skipNextSave = true;
      montage.value = JSON.parse(JSON.stringify(detail.circuit)) as T;
      if (detail.canEdit) {
        current.value = detail;
        foreign.value = null;
      } else {
        current.value = null;
        foreign.value = detail;
      }
      return true;
    } catch {
      return false;
    }
  }

  async function saveAs(title: string): Promise<MontageDetail | null> {
    if (!user.value) return null;
    saving.value = true;
    try {
      // Someone else's montage becomes a copy that cites the original author.
      const created = foreign.value
        ? await $fetch<MontageDetail>(`/api/montages/${encodeURIComponent(foreign.value.id)}/copy`, { method: 'POST' })
        : await $fetch<MontageDetail>('/api/montages', { method: 'POST', body: { title, circuit: montage.value, workshop } });
      const saved = foreign.value
        ? await $fetch<MontageDetail>(`/api/montages/${encodeURIComponent(created.id)}`, {
            method: 'PATCH',
            body: { title, circuit: montage.value },
          })
        : created;
      current.value = saved;
      foreign.value = null;
      lastError.value = null;
      await refresh();
      return saved;
    } catch (error) {
      lastError.value = getApiErrorMessage(error, 'save failed');
      return null;
    } finally {
      saving.value = false;
    }
  }

  /** Copies a montage (an attempt) straight into "My montages", without opening it. */
  async function keepCopy(title: string, circuit: T): Promise<boolean> {
    if (!user.value) return false;
    try {
      await $fetch<MontageDetail>('/api/montages', { method: 'POST', body: { title, circuit, workshop } });
      await refresh();
      return true;
    } catch {
      return false;
    }
  }

  /** Leaves the montage of the account: further changes stay in this browser. */
  function detach() {
    current.value = null;
    foreign.value = null;
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  let skipNextSave = false;
  watch(montage, () => {
    if (skipNextSave) {
      skipNextSave = false;
      return;
    }
    if (!current.value || !user.value || paused()) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), 1500);
  }, { deep: true });

  async function flush() {
    timer = null;
    const target = current.value;
    if (!target || !user.value || paused()) return;
    saving.value = true;
    try {
      const saved = await $fetch<MontageDetail>(`/api/montages/${encodeURIComponent(target.id)}`, { method: 'PATCH', body: { circuit: montage.value } });
      if (saved.status === 'review' && target.status !== 'review') {
        toast.add({ title: t('community.changeHeld.title'), description: t('community.changeHeld.text'), color: 'warning' });
      }
      target.status = saved.status;
      lastError.value = null;
    } catch (error) {
      const reasons = refusedReasons(error);
      // Once, not at each save: the program is still being typed.
      if (reasons && !lastError.value) {
        toast.add({ title: t('community.changeRefused'), description: reasons.map(reason => t(`community.reasons.${reason}`)).join(' '), color: 'error' });
      }
      lastError.value = getApiErrorMessage(error, 'save failed');
    } finally {
      saving.value = false;
    }
  }

  onBeforeUnmount(() => {
    if (timer) {
      clearTimeout(timer);
      void flush();
    }
  });

  return { current, foreign, mine, saving, lastError, signedIn, refresh, open, saveAs, keepCopy, detach };
}
