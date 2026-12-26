import { cutSound } from '#shared/utils/sound-cut';

/** Enough sound to start with; what follows arrives faster than it is heard. */
const START_WITH_MS = 3000;
/** Less than this left and the course waits, rather than being cut in the middle of a word. */
const KEEP_MS = 400;
const TRIES = 4;
const RETRY_MS = 1000;

/**
 * The voice of a published course while it is being downloaded: what has
 * arrived can already be played. Bytes are those of the whole file.
 */
export class VoiceDownload {
  type = 'audio/webm';
  /** Everything that will come has come, whether that is the whole file or not. */
  over = false;
  private bytes = new Uint8Array(0);
  private received = 0;
  private readonly stopped = new AbortController();
  /** By start of a recording in the file: up to where its sound is known to have arrived, and with how many bytes that was last measured. */
  private readonly reach = new Map<number, { until: number; measured: number }>();

  /** `lost` is called when the voice cannot be had whole: the course goes on without the rest. */
  constructor(private readonly url: string, private readonly lost: (error: unknown) => void, private readonly retryMs = RETRY_MS) {
    void this.download();
  }

  /** How many bytes of this stretch of the file have arrived. */
  arrived(from: number, length: number): number {
    return Math.max(0, Math.min(length, this.received - from));
  }

  /** What has arrived of a stretch of the file. */
  slice(from: number, length: number): Blob {
    return new Blob([this.bytes.slice(from, from + this.arrived(from, length))], { type: this.type });
  }

  /** Whether a recording of the file can be heard at this instant of its own time, whose last instant heard is `end`. */
  ready(from: number, length: number, at: number, end: number): boolean {
    const here = this.arrived(from, length);
    if (this.over || here === length) return true;
    const known = this.reach.get(from) ?? { until: 0, measured: 0 };
    this.reach.set(from, known);
    if (known.until >= Math.min(end, at + KEEP_MS)) return true;
    if (here === known.measured) return false;
    known.measured = here;
    const wanted = Math.min(end, at + START_WITH_MS);
    const cut = cutSound(this.bytes.subarray(from, from + here), wanted);
    if (cut === null || cut >= here) return false;
    known.until = wanted;
    return true;
  }

  stop(): void {
    this.over = true;
    this.stopped.abort();
  }

  private async download(): Promise<void> {
    for (let tries = 1; !this.over; tries++) {
      try {
        await this.read();
        this.over = true;
      } catch (error) {
        if (this.over) return;
        if (tries < TRIES) {
          await new Promise(resolve => setTimeout(resolve, this.retryMs * tries));
          continue;
        }
        this.over = true;
        this.lost(error);
      }
    }
  }

  private async read(): Promise<void> {
    const response = await fetch(this.url, {
      signal: this.stopped.signal,
      ...(this.received > 0 ? { headers: { Range: `bytes=${this.received}-` } } : {}),
    });
    if (!response.ok || !response.body) throw new Error(`The voice answered ${response.status}`);
    // A server that ignores the range sends the file again from its start.
    if (response.status !== 206) this.received = 0;
    this.type = response.headers.get('content-type') ?? this.type;
    const total = this.received + Number(response.headers.get('content-length') ?? 0);
    this.makeRoom(total);
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      this.makeRoom(this.received + part.value.length);
      this.bytes.set(part.value, this.received);
      this.received += part.value.length;
    }
  }

  private makeRoom(size: number): void {
    if (size <= this.bytes.length) return;
    const larger = new Uint8Array(Math.max(size, this.bytes.length * 2));
    larger.set(this.bytes.subarray(0, this.received));
    this.bytes = larger;
  }
}
