import type { DsColor } from '~/utils/ds';

interface ToastContent {
  title: string;
  description?: string;
  color?: DsColor;
  /** With an action, the message stays until it is used, closed, or the page changes. */
  actions?: { label: string; onClick: () => void }[];
}
export interface Toast extends ToastContent { id: number; color: DsColor }

/** How long a message stays, in milliseconds: the more it matters, the longer. */
const DURATION: Record<DsColor, number> = {
  success: 4000, primary: 5000, neutral: 5000, info: 5000, warning: 8000, error: 10_000,
};
const MAX_VISIBLE = 4;

// Module-level on purpose: messages are only ever added in the browser, often
// after an `await`, where the Nuxt context is gone.
const toasts = ref<Toast[]>([]);
/** The time each message has left; `timer` is missing while it is held. */
const clocks = new Map<number, { left: number; since: number; timer?: ReturnType<typeof setTimeout> }>();
let nextId = 0;

const stays = (toast: Toast) => !!toast.actions?.length;

/** Short messages at the bottom of the page, shown by DsToaster. */
export function useToast() {
  function remove(id: number) {
    clearTimeout(clocks.get(id)?.timer);
    clocks.delete(id);
    toasts.value = toasts.value.filter(toast => toast.id !== id);
  }

  /** The message is being read: its time stops. */
  function hold(id: number) {
    const clock = clocks.get(id);
    if (!clock?.timer) return;
    clearTimeout(clock.timer);
    clock.timer = undefined;
    clock.left -= Date.now() - clock.since;
  }

  function release(id: number) {
    const clock = clocks.get(id);
    if (!clock || clock.timer) return;
    clock.since = Date.now();
    clock.timer = setTimeout(() => remove(id), clock.left);
  }

  /** Gives the id of the message, to `remove` it once it is out of date. */
  function add(content: ToastContent): number | undefined {
    if (import.meta.server) return;
    const toast: Toast = { ...content, color: content.color ?? 'primary', id: nextId++ };
    // Too many: the oldest leaves, those that wait for an answer last.
    if (toasts.value.length >= MAX_VISIBLE) remove((toasts.value.find(old => !stays(old)) ?? toasts.value[0]!).id);
    toasts.value = [...toasts.value, toast];
    if (!stays(toast)) {
      clocks.set(toast.id, { left: DURATION[toast.color], since: 0 });
      release(toast.id);
    }
    return toast.id;
  }

  /** The page changed: what the messages offered to do belonged to the one before. */
  function leavePage() {
    toasts.value.filter(stays).forEach(toast => remove(toast.id));
  }

  return { toasts, add, remove, hold, release, leavePage };
}
