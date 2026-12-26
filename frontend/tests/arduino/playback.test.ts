import { describe, expect, it } from 'vitest';
import type { CoursePointer, CourseRecording } from '~/lib/arduino/course/types';
import { CoursePlayer, type PlayerHost } from '~/lib/arduino/course/player';
import { CourseRecorder } from '~/lib/arduino/course/recorder';
import { DesignPlayer, type DesignPlayerHost } from '~/lib/design/course/player';
import { DesignRecorder } from '~/lib/design/course/recorder';
import type { DesignPointer, DesignRecording } from '~/lib/design/course/types';
import { emptyModel } from '~/lib/design/model';

// What both workshops owe to whoever watches a course: the voice is never heard
// twice, one event that fails does not stop everything, and the pointer ends
// where the instructor left it.

/** A voice played by the browser: it goes on by itself while the page is blocked. */
class Voice {
  heard: Array<{ from: number; at: number }> = [];
  private started: { at: number; now: number; rate: number } | null = null;
  now = 0;
  arrivedUntil = Infinity;
  get position() { return this.started && this.started.at + (this.now - this.started.now) * this.started.rate; }
  play(at: number, rate: number) {
    const before = this.position;
    if (before !== null) this.heard.push({ from: before, at });
    this.started = { at, now: this.now, rate };
  }

  pause() { this.started = null; }
  /** How far back it was ever sent. */
  get rewound() { return Math.max(0, ...this.heard.map(({ from, at }) => from - at)); }
}

interface Player { play: (now: number) => void; tick: (now: number) => void; time: number; status: string; seek: (t: number) => void }
interface Stage { voice: Voice; player: Player; shown: number[]; states: number; failed: number }

const DURATION = 20_000;

function workshop(kind: 'arduino' | 'design', failsAt: number[] = []): Stage {
  const voice = new Voice();
  const stage: Stage = { voice, player: null as unknown as Player, shown: [], states: 0, failed: 0 };
  const host = {
    showState() { stage.states++; },
    showEvent(event: { t: number }) {
      if (failsAt.includes(event.t)) throw new Error('cannot be shown');
      stage.shown.push(event.t);
    },
    simStart() {}, simStop() {}, simTarget() {}, simPosition: () => null,
    audioPlay: (at: number, rate: number) => voice.play(at, rate),
    audioPause: () => voice.pause(),
    audioPosition: () => voice.position,
    audioReady: (at: number) => at < voice.arrivedUntil,
    failed() { stage.failed++; },
    changed() {},
  };
  let now = 0;
  if (kind === 'arduino') {
    const recorder = new CourseRecorder({ montage: { format: 1, parts: [], wires: [], code: { mode: 'text', text: '' } }, locale: 'en', now: () => now });
    recorder.start();
    for (now = 1000; now < DURATION; now += 1000) recorder.click({ x: now, y: 0 });
    stage.player = new CoursePlayer(recorder.finish(), host as unknown as PlayerHost);
  } else {
    const recorder = new DesignRecorder({ model: emptyModel(), locale: 'en', now: () => now });
    recorder.start();
    for (now = 1000; now < DURATION; now += 1000) recorder.click({ p: [now, 0, 0] });
    stage.player = new DesignPlayer(recorder.finish(), host as unknown as DesignPlayerHost);
  }
  return stage;
}

function watch({ player, voice }: Stage, ms: number, freeze: { at: number; ms: number } | null = null) {
  const end = voice.now + ms;
  while (voice.now < end) {
    const blocked = freeze && voice.now >= freeze.at;
    voice.now += blocked ? freeze.ms : 16;
    if (blocked) freeze = null;
    player.tick(voice.now);
  }
}

describe.each(['arduino', 'design'] as const)('a course being watched (%s)', (kind) => {
  it.each([300, 500, 800, 1500])('never sends the voice back after the page was blocked for %i ms', (ms) => {
    const stage = workshop(kind);
    stage.player.play(0);
    watch(stage, 6000, { at: 2000, ms });
    expect(stage.voice.rewound).toBe(0);
    expect(Math.abs(stage.voice.position! - stage.player.time)).toBeLessThan(60);
    // Nothing was jumped over to get there.
    expect(new Set(stage.shown)).toEqual(new Set(Array.from({ length: Math.floor(stage.player.time / 1000) }, (_, i) => (i + 1) * 1000)));
  });

  it('puts a voice that is not where it should be back in place', () => {
    const stage = workshop(kind);
    stage.player.play(0);
    watch(stage, 1000);
    stage.voice.play(9000, 1);
    watch(stage, 100);
    expect(stage.player.time).toBeLessThan(1300);
    expect(Math.abs(stage.voice.position! - stage.player.time)).toBeLessThan(60);
  });

  it('goes on after an event that cannot be shown, and shows the workshop again', () => {
    const stage = workshop(kind, [3000]);
    stage.player.play(0);
    const before = stage.states;
    watch(stage, 5500);
    expect(stage.failed).toBeGreaterThan(0);
    expect(stage.states).toBe(before + 1);
    expect(stage.player.time).toBeGreaterThan(5400);
    expect(stage.shown).toContain(5000);
  });

  it('waits for the voice that has not arrived, then goes on from there', () => {
    const stage = workshop(kind);
    stage.voice.arrivedUntil = 2000;
    stage.player.play(0);
    watch(stage, 4000);
    expect(stage.player.status).toBe('waiting');
    expect(stage.player.time).toBeLessThan(2100);
    expect(stage.voice.position).toBeNull();
    stage.voice.arrivedUntil = Infinity;
    watch(stage, 1000);
    expect(stage.player.status).toBe('playing');
    expect(stage.player.time).toBeLessThan(3100);
    expect(stage.voice.position).not.toBeNull();
  });
});

describe('where the pointer stops', () => {
  function studio(kind: 'arduino' | 'design') {
    let now = 0;
    const at = (x: number) => (kind === 'arduino' ? { x, y: 0 } : { p: [x, 0, 0] });
    const recorder = kind === 'arduino'
      ? new CourseRecorder({ montage: { format: 1, parts: [], wires: [], code: { mode: 'text', text: '' } }, locale: 'en', now: () => now })
      : new DesignRecorder({ model: emptyModel(), locale: 'en', now: () => now });
    recorder.start();
    // A mouse says where it is about every 10 ms, then nothing once it is still.
    const move = () => {
      for (let x = 0; x <= 180; x += 20) {
        recorder.setPointer(at(x) as CoursePointer & DesignPointer);
        now += 10;
      }
    };
    const last = () => (recorder.finish() as CourseRecording | DesignRecording).events.filter(event => event.a === 'ui:pointer').at(-1)!.p;
    return { recorder, move, last, at, wait: (ms: number) => { now += ms; } };
  }

  it.each(['arduino', 'design'] as const)('is recorded (%s)', (kind) => {
    const still = studio(kind);
    still.move();
    still.wait(200);
    still.recorder.tick();
    expect(still.last()).toEqual(still.at(180));
    const paused = studio(kind);
    paused.move();
    paused.recorder.pause();
    expect(paused.last()).toEqual(paused.at(180));
  });

  it.each(['arduino', 'design'] as const)('is forgotten when the pointer has left since (%s)', (kind) => {
    const { recorder, move, last, wait } = studio(kind);
    move();
    recorder.setPointer(null);
    wait(200);
    recorder.tick();
    expect(last()).toBeNull();
  });
});
