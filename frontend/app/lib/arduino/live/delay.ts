/** Those who follow a live are this far behind, which hides an uneven network and matches the voice. */
const DELAY_MS = 250;
/** Beyond this, the instructor's clock stood still (a pause): start again from it. */
const LATE_MS = 1500;

export interface LiveBatch<E> { due: number; events: E[]; ack?: string }

/** Events received from a live, waiting for the moment to show them. */
export class LiveDelay<E extends { t: number }> {
  private queue: LiveBatch<E>[] = [];
  private base: number | null = null;

  add(events: E[], ack: string | undefined, now: number): void {
    if (events.length === 0) return;
    const lag = now - events[0]!.t;
    if (this.base === null || lag < this.base || lag > this.base + LATE_MS) this.base = lag;
    this.queue.push({ due: events[0]!.t + this.base + DELAY_MS, events, ack });
  }

  /** The next events to show at this time, or null. */
  next(now: number): LiveBatch<E> | null {
    return this.queue.length > 0 && this.queue[0]!.due <= now ? this.queue.shift()! : null;
  }

  /** Everything that waits, to catch up at once. */
  takeAll(): LiveBatch<E>[] {
    const waiting = this.queue;
    this.queue = [];
    return waiting;
  }

  clear(): void {
    this.queue = [];
    this.base = null;
  }
}
