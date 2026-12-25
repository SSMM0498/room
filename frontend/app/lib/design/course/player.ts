import { applyDesignEvent, designStateAt, eventIndexAfter } from './state';
import type { DesignCourseState, DesignEvent, DesignRecording } from './types';

export { chapterIndexAt, PLAYBACK_RATES, SKIP_MS } from '../../arduino/course/player';

/** The voice is put back in place when it drifts this far from the course's clock. */
const AUDIO_DRIFT_MS = 200;
/** One step of the clock never covers more than this, e.g. after the tab was hidden. */
const MAX_STEP_MS = 250;

/** `paused`: stopped by the viewer. `playing`: time advances. `ended`: the end was reached. */
export type DesignPlayerStatus = 'paused' | 'playing' | 'ended';

/** What the player needs from the page: a workshop to show the course in, and a voice. */
export interface DesignPlayerHost {
  /** Shows a complete state, after a jump. */
  showState(state: DesignCourseState): void;
  /** One event was just played; `state` already includes it. */
  showEvent(event: DesignEvent, state: DesignCourseState): void;
  /** Plays the voice from this time (milliseconds) at this speed. */
  audioPlay(atMs: number, rate: number): void;
  audioPause(): void;
  /** Position of the voice in milliseconds, or null when there is none to follow. */
  audioPosition(): number | null;
  /** The time, the status or the speed changed. */
  changed(): void;
}

/**
 * Plays a 3D course: moves a clock along the recording and applies each event
 * when its time comes, with the voice on that clock.
 *
 * The player owns no timer: the page calls `tick` on every frame, with the time,
 * so it can be tested without a browser. Unlike a course of the Arduino
 * workshop there is no simulation to follow: it never waits.
 */
export class DesignPlayer {
  private state: DesignCourseState;
  /** Number of events already applied. */
  private index = 0;
  private t = 0;
  private wantPlay = false;
  private ended = false;
  private speed = 1;
  private lastNow: number | null = null;

  constructor(
    readonly recording: DesignRecording,
    private readonly host: DesignPlayerHost,
  ) {
    this.state = designStateAt(recording, 0).state;
    this.seek(0);
  }

  get time(): number {
    return this.t;
  }

  get duration(): number {
    return this.recording.duration;
  }

  get rate(): number {
    return this.speed;
  }

  get status(): DesignPlayerStatus {
    if (this.ended) return 'ended';
    return this.wantPlay ? 'playing' : 'paused';
  }

  /** The state of the course at the current time. Not to be modified. */
  get currentState(): DesignCourseState {
    return this.state;
  }

  play(now: number): void {
    if (this.ended) this.seek(0);
    if (this.wantPlay) return;
    this.wantPlay = true;
    this.lastNow = now;
    this.host.audioPlay(this.t, this.speed);
    this.host.changed();
  }

  pause(): void {
    if (!this.wantPlay) return;
    this.wantPlay = false;
    this.host.audioPause();
    this.host.changed();
  }

  /** Jumps to a time. The workshop shows the exact state of that instant. */
  seek(time: number): void {
    const t = Math.min(this.duration, Math.max(0, time));
    const { state, index } = designStateAt(this.recording, t);
    this.state = state;
    this.index = Math.max(index, eventIndexAfter(this.recording.events, t));
    this.t = t;
    this.ended = false;
    this.host.showState(state);
    if (this.wantPlay) this.host.audioPlay(this.t, this.speed);
    this.host.changed();
  }

  skip(deltaMs: number): void {
    this.seek(this.t + deltaMs);
  }

  setRate(rate: number): void {
    if (rate === this.speed) return;
    this.speed = rate;
    if (this.wantPlay) this.host.audioPlay(this.t, rate);
    this.host.changed();
  }

  /** To call on every frame, with a clock in milliseconds. */
  tick(now: number): void {
    if (!this.wantPlay) return;
    const elapsed = Math.min(MAX_STEP_MS, Math.max(0, now - (this.lastNow ?? now)));
    this.lastNow = now;
    this.advance(this.t + elapsed * this.speed);
    if (this.ended) return;
    const voice = this.host.audioPosition();
    if (voice !== null && Math.abs(voice - this.t) > AUDIO_DRIFT_MS) this.host.audioPlay(this.t, this.speed);
  }

  /** Stops the voice. The player must not be used afterwards. */
  dispose(): void {
    this.wantPlay = false;
    this.host.audioPause();
  }

  private advance(to: number): void {
    const target = Math.min(to, this.duration);
    const events = this.recording.events;
    while (this.index < events.length && events[this.index]!.t <= target) {
      const event = events[this.index++]!;
      applyDesignEvent(this.state, event);
      this.host.showEvent(event, this.state);
    }
    this.t = target;
    if (target >= this.duration) {
      this.ended = true;
      this.wantPlay = false;
      this.host.audioPause();
    }
    this.host.changed();
  }
}
