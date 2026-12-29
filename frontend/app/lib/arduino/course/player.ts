import { applyEvent, eventIndexAfter, indexSimRuns, runAt, simTargetAt, stateAt } from './state';
import type { CourseEvent, CourseProgram, CourseRecording, CourseState, SimRun } from './types';

export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export const SKIP_MS = 10_000;

/** The course waits for the simulation when it is this far behind (simulated milliseconds)… */
const WAIT_ENTER_MS = 400;
/** …and goes on when it is this close again. */
const WAIT_EXIT_MS = 60;
/** The voice is put back in place when it drifts this far from the course's clock. */
const AUDIO_DRIFT_MS = 200;
/** One step of the clock never covers more than this, e.g. after the tab was hidden; the voice may take it further. */
const MAX_STEP_MS = 250;
/** Below this lead of the voice, the difference is only how precisely it is measured. */
const VOICE_LEAD_MS = 40;
/** The workshop is shown again at most this often when events keep failing. */
export const REPAIR_EVERY_MS = 1000;
const CYCLES_PER_MILLI = 16_000;
/** Two waits this close together at a fast speed mean the machine cannot keep up. */
const SLOW_WINDOW_MS = 10_000;

/**
 * - `paused`: stopped by the viewer.
 * - `playing`: time advances.
 * - `waiting`: playing, but held until the voice of this instant has arrived, or
 *   while the simulation is computed up to it. Only a recording in format 1
 *   waits for the simulation: from format 2 on, what it showed is in the recording.
 * - `ended`: the end was reached.
 */
export type PlayerStatus = 'paused' | 'playing' | 'waiting' | 'ended';

/**
 * What the player needs from the page: a workshop to show the course in, a
 * simulation and a voice.
 *
 * The simulation is computed alongside the course in both formats. In format 1
 * it is what the viewer sees. From format 2 on the viewer sees the recording,
 * and the simulation only follows, out of sight, so that it is ready the moment
 * the viewer takes control of it.
 */
export interface PlayerHost {
  /** Shows a complete state, after a jump. */
  showState(state: CourseState): void;
  /** One event was just played; `state` already includes it. */
  showEvent(event: CourseEvent, state: CourseState): void;
  /** Starts the replay of a run of the simulation, from its beginning. */
  simStart(run: SimRun, program: CourseProgram): void;
  simStop(): void;
  /** Where the simulation must be now: number of resets, then cycle; and how many gestures were made, when the program is stopped at a line. */
  simTarget(epoch: number, cycles: number, gestures?: number): void;
  /** Where the simulation is, as last reported; null when it is not running. */
  simPosition(): { epoch: number; cycles: number; gestures?: number } | null;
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
 * Where the course is after `real` ms. The voice plays on while the page is
 * blocked: the course catches up with it, so that nothing is heard twice. A
 * voice further away than the time that passed is not where it should be: it
 * is put back in place (`voiceStrayed`).
 */
export function nextTime(t: number, real: number, speed: number, voice: number | null): number {
  const next = t + Math.min(MAX_STEP_MS, real) * speed;
  return voice !== null && voice > next + VOICE_LEAD_MS && voice - t <= real * speed + AUDIO_DRIFT_MS ? voice : next;
}

export function voiceStrayed(t: number, voice: number | null): boolean {
  return voice !== null && Math.abs(voice - t) > AUDIO_DRIFT_MS;
}

/**
 * Plays a course: moves a clock along the recording, applies each event when
 * its time comes and keeps the voice and the simulation on that clock.
 *
 * The player owns no timer: the page calls `tick` on every frame. Every method
 * that depends on the time takes it as an argument, so the player can be tested
 * without a browser.
 */
export class CoursePlayer {
  readonly runs: SimRun[];
  /** The recording holds what the simulation showed: playback never waits for the simulation. */
  readonly tracked: boolean;
  private state: CourseState;
  /** Number of events already applied. */
  private index = 0;
  private t = 0;
  private wantPlay = false;
  private waiting = false;
  private ended = false;
  private speed = 1;
  private lastNow: number | null = null;
  private run: SimRun | null = null;
  private lastTarget: { epoch: number; cycles: number; gestures?: number } | null = null;
  /** The current wait comes from a jump, not from a machine that is too slow. */
  private waitAfterJump = false;
  private lastSlowWaitAt = -Infinity;
  /** An event failed: what is on screen may no longer be the state of the course. */
  private broken = false;
  private repairedAt = -Infinity;

  constructor(
    readonly recording: CourseRecording,
    private readonly host: PlayerHost,
  ) {
    this.runs = indexSimRuns(recording);
    this.tracked = recording.format >= 2;
    this.state = stateAt(recording, 0).state;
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

  get status(): PlayerStatus {
    if (this.ended) return 'ended';
    if (!this.wantPlay) return 'paused';
    return this.waiting ? 'waiting' : 'playing';
  }

  /** The state of the course at the current time. Not to be modified. */
  get currentState(): CourseState {
    return this.state;
  }

  /** True while the simulation is still being computed up to the current instant. */
  get simulationBehind(): boolean {
    return this.simLagMs() > WAIT_EXIT_MS;
  }

  /** True when a simulation runs at the current instant and is computed exactly up to it. */
  get simulationReady(): boolean {
    return this.run !== null && this.simLagMs() === 0;
  }

  /** How much of the way to the current instant the simulation has been computed, from 0 to 1. */
  get simulationProgress(): number {
    if (!this.run) return 1;
    const target = simTargetAt(this.run, this.t);
    const position = this.host.simPosition();
    if (!position || position.epoch < target.epoch) return 0;
    if (position.epoch > target.epoch || target.cycles <= 0) return 1;
    return Math.min(1, position.cycles / target.cycles);
  }

  /** Where the simulation is at the current instant (resets, cycle), or null when none runs. */
  get simulationClock(): { epoch: number; cycles: number } | null {
    return this.run ? simTargetAt(this.run, this.t) : null;
  }

  play(now: number): void {
    if (this.ended) this.seek(0);
    if (this.wantPlay) return;
    this.wantPlay = true;
    this.lastNow = now;
    this.waiting = this.mustWait(WAIT_EXIT_MS);
    this.waitAfterJump = this.waiting;
    if (!this.waiting) this.host.audioPlay(this.t, this.speed);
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
    const forwardInSameRun = this.run !== null && t >= this.t && runAt(this.runs, t) === this.run;
    const { state, index } = stateAt(this.recording, t);
    this.state = state;
    this.index = Math.max(index, eventIndexAfter(this.recording.events, t));
    this.t = t;
    this.ended = false;
    this.broken = false;
    this.host.showState(state);

    const run = runAt(this.runs, t);
    if (run && !forwardInSameRun) {
      // The simulation is computed again from its launch, up to this instant.
      this.run = run;
      this.lastTarget = null;
      this.host.simStart(run, this.program(run));
    } else if (!run && this.run) {
      this.host.simStop();
      this.run = null;
    } else {
      this.run = run;
    }
    this.postTarget();

    if (this.wantPlay) {
      this.waiting = this.mustWait(WAIT_EXIT_MS);
      this.waitAfterJump = this.waiting;
      if (this.waiting) this.host.audioPause();
      else this.host.audioPlay(this.t, this.speed);
    }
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
    this.postTarget();
    if (!this.wantPlay) return;

    if (this.waiting) {
      if (this.mustWait(WAIT_EXIT_MS)) return;
      this.waiting = false;
      this.waitAfterJump = false;
      this.lastNow = now;
      this.host.audioPlay(this.t, this.speed);
      this.host.changed();
    } else if (this.mustWait(WAIT_ENTER_MS)) {
      this.waiting = true;
      this.host.audioPause();
      this.slowDownIfNeeded(now);
      this.host.changed();
      return;
    }

    const elapsed = Math.max(0, now - (this.lastNow ?? now));
    this.lastNow = now;
    const voice = this.host.audioPosition();
    this.advance(nextTime(this.t, elapsed, this.speed, voice));
    if (this.broken && now - this.repairedAt >= REPAIR_EVERY_MS) this.repair(now);
    if (!this.ended && voiceStrayed(this.t, voice)) this.host.audioPlay(this.t, this.speed);
  }

  /** Shows the whole state again, after an event that could not be shown. */
  private repair(now: number): void {
    this.broken = false;
    this.repairedAt = now;
    try {
      this.state = stateAt(this.recording, this.t).state;
      this.host.showState(this.state);
    } catch (error) {
      this.host.failed?.(error);
    }
  }

  /**
   * Gives the simulation up, when the viewer takes control of the workshop: the
   * next jump computes it again from its launch.
   */
  releaseSimulation(): void {
    if (this.run) this.host.simStop();
    this.run = null;
    this.lastTarget = null;
  }

  /**
   * Leaves the simulation to the viewer as it is, still running: the player
   * forgets it without stopping it. The next jump computes it again.
   */
  handOverSimulation(): void {
    this.run = null;
    this.lastTarget = null;
  }

  /** Stops the simulation and the voice. The player must not be used afterwards. */
  dispose(): void {
    this.wantPlay = false;
    this.host.audioPause();
    if (this.run) this.host.simStop();
    this.run = null;
  }

  private advance(to: number): void {
    const target = Math.min(to, this.duration);
    const events = this.recording.events;
    while (this.index < events.length && events[this.index]!.t <= target) {
      const event = events[this.index]!;
      const position = this.index++;
      // One event that fails must not stop the course, nor leave the voice alone.
      try {
        applyEvent(this.state, event);
        if (event.a === 'sim:start') {
          const run = this.runs.find(candidate => candidate.startIndex === position) ?? null;
          this.run = run;
          this.lastTarget = null;
          if (run) this.host.simStart(run, this.program(run));
        } else if (event.a === 'sim:stop') {
          if (this.run) this.host.simStop();
          this.run = null;
        }
        this.host.showEvent(event, this.state);
      } catch (error) {
        this.broken = true;
        this.host.failed?.(error);
      }
    }
    this.t = target;
    this.postTarget();
    if (target >= this.duration) {
      this.ended = true;
      this.wantPlay = false;
      this.waiting = false;
      this.host.audioPause();
    }
    this.host.changed();
  }

  private program(run: SimRun): CourseProgram {
    return this.recording.programs[run.program] ?? { hex: '', flash: { used: 0, max: 0 }, ram: { used: 0, max: 0 } };
  }

  private postTarget(): void {
    if (!this.run) return;
    const target = simTargetAt(this.run, this.t);
    if (this.lastTarget && this.lastTarget.epoch === target.epoch && this.lastTarget.cycles === target.cycles && this.lastTarget.gestures === target.gestures) return;
    this.lastTarget = target;
    this.host.simTarget(target.epoch, target.cycles, target.gestures);
  }

  /** Whether the course must hold: for the voice, or for the simulation when it is more than `limitMs` behind. */
  private mustWait(limitMs: number): boolean {
    return this.voiceMissing || (!this.tracked && this.simLagMs() > limitMs);
  }

  /** The voice of the current instant has not arrived yet. */
  get voiceMissing(): boolean {
    return this.host.audioReady?.(this.t) === false;
  }

  /** How far the simulation is behind the current instant, in simulated milliseconds. */
  private simLagMs(): number {
    if (!this.run) return 0;
    const target = simTargetAt(this.run, this.t);
    const position = this.host.simPosition();
    if (!position || position.epoch < target.epoch) return Number.MAX_SAFE_INTEGER;
    if (position.epoch > target.epoch) return 0;
    // Stopped at a line, but what was done there is still to come.
    if (position.cycles === target.cycles && target.gestures !== undefined && (position.gestures ?? 0) < target.gestures) return 1 / CYCLES_PER_MILLI;
    return Math.max(0, target.cycles - position.cycles) / CYCLES_PER_MILLI;
  }

  /** A machine that keeps falling behind at a fast speed is given a slower one. */
  private slowDownIfNeeded(now: number): void {
    if (this.waitAfterJump || this.voiceMissing || this.speed <= 1) return;
    if (now - this.lastSlowWaitAt <= SLOW_WINDOW_MS) {
      const slower = [...PLAYBACK_RATES].reverse().find(rate => rate < this.speed);
      if (slower) this.speed = slower;
      this.lastSlowWaitAt = -Infinity;
    } else {
      this.lastSlowWaitAt = now;
    }
  }
}

/** The chapter a time belongs to: index in the list, or -1 before the first one. */
export function chapterIndexAt(chapters: ReadonlyArray<{ t: number }>, t: number): number {
  let found = -1;
  chapters.forEach((chapter, index) => {
    if (chapter.t <= t) found = index;
  });
  return found;
}
