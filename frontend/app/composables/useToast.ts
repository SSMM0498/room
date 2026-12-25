import type { DsColor } from '~/utils/ds';

interface ToastContent {
  title: string;
  description?: string;
  color?: DsColor;
  actions?: { label: string; onClick: () => void }[];
}
export interface Toast extends ToastContent { id: number; color: DsColor }

const DURATION = 5000;
const MAX_VISIBLE = 4;

// Module-level on purpose: messages are only ever added in the browser, often
// after an `await`, where the Nuxt context is gone.
const toasts = ref<Toast[]>([]);
let nextId = 0;

/** Short messages at the bottom of the page, shown by DsToaster. */
export function useToast() {
  function remove(id: number) {
    toasts.value = toasts.value.filter(toast => toast.id !== id);
  }

  function add(toast: ToastContent) {
    if (import.meta.server) return;
    const id = nextId++;
    toasts.value = [...toasts.value, { ...toast, color: toast.color ?? 'primary', id }].slice(-MAX_VISIBLE);
    setTimeout(() => remove(id), DURATION);
  }

  return { toasts, add, remove };
}
