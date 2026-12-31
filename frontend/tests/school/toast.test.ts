import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

vi.stubGlobal('ref', ref);
const { useToast } = await import('~/composables/useToast');
const { toasts, add, remove, hold, release, leavePage } = useToast();
const titles = () => toasts.value.map(toast => toast.title);

describe('the messages at the bottom of the page', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => {
    [...toasts.value].forEach(toast => remove(toast.id));
    vi.useRealTimers();
  });

  it.each([['success', 4000], ['info', 5000], [undefined, 5000], ['warning', 8000], ['error', 10_000]] as const)('%s stays %i ms', (color, duration) => {
    add({ title: 'a', color });
    vi.advanceTimersByTime(duration - 1);
    expect(titles()).toEqual(['a']);
    vi.advanceTimersByTime(1);
    expect(titles()).toEqual([]);
  });

  it('waits while it is read, then stays for what was left', () => {
    const id = add({ title: 'a', color: 'success' })!;
    vi.advanceTimersByTime(3000);
    hold(id);
    hold(id);
    vi.advanceTimersByTime(60_000);
    expect(titles()).toEqual(['a']);
    release(id);
    release(id);
    vi.advanceTimersByTime(999);
    expect(titles()).toEqual(['a']);
    vi.advanceTimersByTime(1);
    expect(titles()).toEqual([]);
  });

  it('stays with an action, until the page changes', () => {
    const id = add({ title: 'a', color: 'error', actions: [{ label: 'Retry', onClick: () => undefined }] })!;
    hold(id);
    release(id);
    vi.advanceTimersByTime(3_600_000);
    expect(titles()).toEqual(['a']);
    add({ title: 'b' });
    leavePage();
    expect(titles()).toEqual(['b']);
  });

  it('shows four at most, and keeps those with an action', () => {
    add({ title: 'a', actions: [{ label: 'Go', onClick: () => undefined }] });
    for (const title of ['b', 'c', 'd', 'e']) add({ title });
    expect(titles()).toEqual(['a', 'c', 'd', 'e']);
  });
});
