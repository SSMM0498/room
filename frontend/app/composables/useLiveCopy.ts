import type { Workshop } from '#shared/types/school';

/** What a learner made on a copy during a live. */
export interface LiveCopy<T> { liveId: string; title: string; user: string; at: number; work: T }

/** Lives whose copy waits for its author at the same time. */
const MAX_COPIES = 5;

/**
 * Keeps the copy a learner works on during a live in this browser, so that
 * neither the end of the live nor a page reloaded takes it away. It is found
 * again in the same live, or offered (`left`) once the live is behind.
 */
export function useLiveCopy<T extends object>(workshop: Workshop, valid: (work: unknown) => boolean) {
  const key = `room_live_copies_${workshop}_v1`;
  const user = useAuthUser();
  /** A copy whose live is over or was left: the page asks what to do with it. */
  const left = shallowRef<LiveCopy<T> | null>(null);

  function all(): LiveCopy<T>[] {
    try {
      const list = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown;
      return Array.isArray(list) ? (list as LiveCopy<T>[]).filter(copy => typeof copy?.liveId === 'string') : [];
    } catch {
      return [];
    }
  }

  const madeBy = (id: string | undefined) => all().filter(copy => copy.user === id && valid(copy.work));

  function write(list: LiveCopy<T>[]) {
    try {
      localStorage.setItem(key, JSON.stringify(list.slice(0, MAX_COPIES)));
    } catch (error) {
      console.error('[Live] The copy could not be kept in this browser', error);
    }
  }

  function keep(liveId: string, title: string, work: T) {
    if (!user.value) return;
    write([{ liveId, title, user: user.value.id, at: Date.now(), work }, ...all().filter(copy => copy.liveId !== liveId)]);
  }

  /** The copy made in this live, before the page was reloaded. */
  const of = (liveId: string, author = user.value?.id): T | null => madeBy(author).find(copy => copy.liveId === liveId)?.work ?? null;

  /** Asks the page what to do with a copy that is in no live any more. */
  function offer() {
    asked = !user.value;
    left.value = madeBy(user.value?.id)[0] ?? null;
  }
  // The page may open before the account is known.
  let asked = false;
  watch(user, (now) => { if (now && asked) offer(); });

  /** It was saved elsewhere, or its author does not want it. */
  function forget(liveId: string) {
    write(all().filter(copy => copy.liveId !== liveId));
    if (left.value?.liveId === liveId) left.value = null;
  }

  return { left, keep, of, offer, forget };
}
