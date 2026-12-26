import { applyDesignEvent, designStateAt, eventIndexAfter } from './state';
import type { DesignCourseState, DesignEvent, DesignRecording } from './types';
import { nextTime, REPAIR_EVERY_MS, voiceStrayed } from '../../arduino/course/player';

export { chapterIndexAt, PLAYBACK_RATES, SKIP_MS } from '../../arduino/course/player';

/** `paused`: stopped by the viewer. `playing`: time advances. `waiting`: held until the voice arrives. `ended`: the end was reached. */
export type DesignPlayerStatus = 'paused' | 'playing' | 'waiting' | 'ended';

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
  /** False while the voice of this instant is still on its way: the course waits for it. */
  audioReady?(atMs: number): boolean;
  /** An event could not be shown. The course goes on, and the workshop is shown again as it should be. */
  failed?(error: unknown): void;
  /** The time, the status or the speed changed. */
  changed(): void;
}

/**
 * Plays a 3D course: moves a clock along the recording and applies each event
 * when its time comes, with the voice on that clock.
 *
 * The player owns no timer: the page calls `tick` on every frame, with the time,
 * so it can be tested without a browser. Unlike a course of the Arduino
 * workshop there is no simulation to follow: it only ever waits for the voice.
 */
export class DesignPlayer {
  private state: DesignCourseState;
  /** Number of events already applied. */
  private index = 0;
  private t = 0;
  private wantPlay = false;
  private waiting = false;
  private ended = false;
  private speed = 1;
  private lastNow: number | null = null;
  /** An event failed: what is on screen may no longer be the state of the course. */
  private broken = false;
  private repairedAt = -Infinity;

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
    if (!this.wantPlay) return 'paused';
    return this.waiting ? 'waiting' : 'playing';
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
    this.startVoice();
    this.host.changed();
  }

  pause(): void {
    if (!this.wantPlay) return;
    this.wantPlay = false;
    this.waiting = false;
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
    this.broken = false;
    this.host.showState(state);
    if (this.wantPlay) this.startVoice();
    this.host.changed();
  }

  skip(deltaMs: number): void {
    this.seek(this.t + deltaMs);
  }

  setRate(rate: number): void {
    if (rate === this.speed) return;
    this.speed = rate;
    if (this.wantPlay && !this.waiting) this.host.audioPlay(this.t, rate);
    this.host.changed();
  }

  /** To call on every frame, with a clock in milliseconds. */
  tick(now: number): void {
    if (!this.wantPlay) return;
    if (this.waiting || this.voiceMissing) {
      this.lastNow = now;
      const waited = this.waiting;
      if (waited && this.voiceMissing) return;
      this.startVoice();
      this.host.changed();
      if (!waited) return;
    }
    const elapsed = Math.max(0, now - (this.lastNow ?? now));
    this.lastNow = now;
    const voice = this.host.audioPosition();
    this.advance(nextTime(this.t, elapsed, this.speed, voice));
    if (this.broken && now - this.repairedAt >= REPAIR_EVERY_MS) this.repair(now);
    if (!this.ended && voiceStrayed(this.t, voice)) this.host.audioPlay(this.t, this.speed);
  }

  /** The voice of the current instant has not arrived yet. */
  get voiceMissing(): boolean {
    return this.host.audioReady?.(this.t) === false;
  }

  /** Plays the voice, or holds the course until it has arrived. */
  private startVoice(): void {
    this.waiting = this.voiceMissing;
    if (this.waiting) this.host.audioPause();
    else this.host.audioPlay(this.t, this.speed);
  }

  /** Shows the whole state again, after an event that could not be shown. */
  private repair(now: number): void {
    this.broken = false;
    this.repairedAt = now;
    try {
      this.state = designStateAt(this.recording, this.t).state;
      this.host.showState(this.state);
    } catch (error) {
      this.host.failed?.(error);
    }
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
      // One event that fails must not stop the course, nor leave the voice alone.
      try {
        applyDesignEvent(this.state, event);
        this.host.showEvent(event, this.state);
      } catch (error) {
        this.broken = true;
        this.host.failed?.(error);
      }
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
