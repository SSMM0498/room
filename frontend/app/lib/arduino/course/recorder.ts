import type { ActionLogEntry, ArduinoMontage, CompileErrorItem, SimulationSnapshot } from '~/types/arduino';
import { diffDesk, SCROLL_KEYS } from './desk';
import type { Slide } from '~/lib/slides/format';
import type { CourseIntent } from './intents';
import { applyEvent, clone, diffCircuit, diffText, diffView, emptiesOutput, initialCourseState, montageGaps, viewOf } from './state';
import type {
  CourseChapter,
  CourseDesk,
  CourseDraft,
  CourseEvent,
  CoursePointer,
  CourseProgram,
  CourseRecording,
  CourseSnapshot,
  CourseState,
  CourseTab,
  CourseUiState,
  ViewRect,
} from './types';
import { COURSE_FORMAT, COURSE_KIND } from './types';

/** The complete state is kept this often, so playback can jump anywhere quickly. */
export const SNAPSHOT_INTERVAL_MS = 20_000;
/** How often the simulation reports where it is, while it runs. */
const SIM_CLOCK_INTERVAL_MS = 250;
const POINTER_INTERVAL_MS = 50;
const DRAFT_INTERVAL_MS = 50;
const VIEW_INTERVAL_MS = 100;
/** What the simulation shows is recorded at most this often: thirty times a second. */
export const SIM_VIEW_INTERVAL_MS = 33;

export interface RecorderOptions {
  montage: ArduinoMontage;
  ui?: Partial<CourseUiState>;
  /** The text already in the serial monitor when the recording starts. */
  out?: string;
  locale: 'fr' | 'en';
  /** A clock in milliseconds that never goes back, e.g. `performance.now`. */
  now: () => number;
  /** Told of each event as it is recorded: a live sends them as they come. */
  onEvent?: (event: CourseEvent) => void;
  /** Told of each program before the events that name it. */
  onProgram?: (id: string, program: CourseProgram) => void;
  /** Gives a slide by its id, when one is shown. */
  slide?: (id: string) => Slide | undefined;
  /** Told of each slide before the event that shows it, every time it is shown. */
  onSlide?: (slide: Slide) => void;
}

/** `Omit` applied to each member of a union, so every kind of event keeps its own fields. */
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
type NewEvent = DistributiveOmit<CourseEvent, 't'>;

/**
 * Records a course: turns what the instructor does in the workshop into a list
 * of dated events.
 *
 * It does not listen to anything by itself: the page tells it what happened
 * (`captureMontage`, `setTab`, `simStarted`, …). Its clock stops while the
 * recording is paused, so the voice and the actions stay together.
 *
 * Two ways of recording, on purpose. The montage and the program are compared
 * with the last ones seen, whatever changed them: nothing can be missed, and the
 * replay is exact. Gestures (pointer, clicks, what is being placed, the name of
 * an action) are reported one by one: they show how it was done and never change
 * the montage, so a missing one harms nothing.
 */
export class CourseRecorder {
  private readonly now: () => number;
  private readonly locale: 'fr' | 'en';
  private readonly onEvent: RecorderOptions['onEvent'];
  private readonly onProgram: RecorderOptions['onProgram'];
  private readonly findSlide: RecorderOptions['slide'];
  private readonly onSlide: RecorderOptions['onSlide'];
  private readonly initial: CourseState;
  private readonly state: CourseState;
  private readonly events: CourseEvent[] = [];
  private readonly snapshots: CourseSnapshot[] = [];
  private readonly chapters: CourseChapter[] = [];
  private readonly programs: Record<string, CourseProgram> = {};
  private readonly slides: Record<string, Slide> = {};

  private running = false;
  private finished = false;
  /** Time recorded before the current stretch. */
  private elapsed = 0;
  private resumedAt = 0;

  private lastSnapshotT = 0;
  private lastPointerT = -Infinity;
  private pendingPointer: CoursePointer | null = null;
  private lastViewT = -Infinity;
  private pendingView: ViewRect | null = null;
  private lastDeskT = -Infinity;
  private pendingDesk: CourseDesk | null = null;
  private lastDraftT = -Infinity;
  private pendingDraft: CourseDraft | null = null;
  private lastSimClockT = -Infinity;
  private lastSimViewT = -Infinity;
  /** Index of the first event after the serial monitor was last emptied. */
  private outFrom = 0;
  /** Text the program printed while the recording was paused: it joins the recording when it resumes. */
  private heldOut = '';
  /** A program run line by line: the cycle it is stopped at. */
  private heldAt: number | null = null;
  /** Resets since the simulation started; -1 when it is stopped. */
  private simEpoch = -1;
  private simStartEvent: Extract<CourseEvent, { a: 'sim:start' }> | null = null;

  constructor(options: RecorderOptions) {
    this.now = options.now;
    this.locale = options.locale;
    this.onEvent = options.onEvent;
    this.onProgram = options.onProgram;
    this.findSlide = options.slide;
    this.onSlide = options.onSlide;
    this.initial = initialCourseState(options.montage, options.out ?? '');
    Object.assign(this.initial.ui, clone(options.ui ?? {}));
    this.state = clone(this.initial);
    this.keepSlide(this.initial.ui.desk?.slide?.id);
  }

  // -------------------------------------------------------------------- Clock

  /** Time recorded so far, in milliseconds. */
  get time(): number {
    return Math.round(this.elapsed + (this.running ? this.now() - this.resumedAt : 0));
  }

  get isPaused(): boolean {
    return !this.running && !this.finished;
  }

  get chapterList(): readonly CourseChapter[] {
    return this.chapters;
  }

  /** Everything recorded so far, as it stands: what someone who joins a live needs. */
  get current(): { state: CourseState; programs: Record<string, CourseProgram>; slides: Record<string, Slide> } {
    return { state: clone(this.state), programs: { ...this.programs }, slides: { ...this.slides } };
  }

  /** Everything recorded so far, as a recording that would end now. The recording goes on. */
  get soFar(): CourseRecording {
    return {
      kind: COURSE_KIND,
      format: COURSE_FORMAT,
      duration: this.time,
      locale: this.locale,
      initial: this.initial,
      events: this.events,
      snapshots: this.snapshots,
      chapters: this.chapters,
      programs: this.programs,
      ...(Object.keys(this.slides).length > 0 ? { slides: this.slides } : {}),
    };
  }

  start(): void {
    if (this.running || this.finished) return;
    this.resumedAt = this.now();
    this.running = true;
    if (this.heldOut) {
      const held = this.heldOut;
      this.heldOut = '';
      this.emit({ a: 'sim:out', p: { s: held } });
    }
  }

  /** Suspends the recording: nothing is captured until `start` is called again. */
  pause(): void {
    if (!this.running) return;
    this.flushAll();
    this.elapsed += this.now() - this.resumedAt;
    this.running = false;
  }

  /** Ends the recording and returns it. */
  finish(): CourseRecording {
    this.flushAll();
    const duration = this.time;
    this.pause();
    this.finished = true;
    return {
      kind: COURSE_KIND,
      format: COURSE_FORMAT,
      duration,
      locale: this.locale,
      initial: clone(this.initial),
      events: this.events.slice(),
      snapshots: this.snapshots.slice(),
      chapters: this.chapters.map(chapter => ({ ...chapter })),
      programs: { ...this.programs },
      ...(Object.keys(this.slides).length > 0 ? { slides: { ...this.slides } } : {}),
    };
  }

  /** To call about once a second: takes the periodic snapshot. */
  tick(): void {
    if (!this.running) return;
    this.flushAll();
    if (this.time - this.lastSnapshotT >= SNAPSHOT_INTERVAL_MS) this.takeSnapshot();
  }

  // ------------------------------------------------------- Montage and code

  /** Compares the montage with the last one seen and records what changed. */
  captureMontage(montage: ArduinoMontage): void {
    if (!this.running) return;
    const patch = diffCircuit(this.state.montage, montage);
    if (patch) this.emit({ a: 'circuit', p: patch });
    const edit = diffText(this.state.montage.code.text, montage.code.text);
    if (edit) this.emit({ a: 'code', p: edit });
    // Blocks are small: the whole program is recorded at each change (the editor sends at most ~3 per second).
    const mode = montage.code.mode ?? 'text';
    const before = this.state.montage.code;
    if ((before.mode ?? 'text') !== mode || (mode === 'blocks' && JSON.stringify(before.blocks ?? null) !== JSON.stringify(montage.code.blocks ?? null))) {
      this.emit({ a: 'blocks', p: { mode, blocks: mode === 'blocks' ? JSON.parse(JSON.stringify(montage.code.blocks ?? null)) : null } });
    }
  }

  /** Where the montage differs from what the recording holds; empty when nothing was missed. */
  montageGaps(montage: ArduinoMontage): string[] {
    return montageGaps(montage, this.state.montage);
  }

  setCodeSelection(anchor: number, head: number): void {
    const current = this.state.ui.sel;
    if (current && current[0] === anchor && current[1] === head) return;
    this.emit({ a: 'code:sel', p: { a: anchor, h: head } });
  }

  setCodeTopLine(line: number): void {
    if (this.state.ui.top === line) return;
    this.emit({ a: 'code:top', p: { line } });
  }

  // ---------------------------------------------------------------- Display

  setTab(tab: CourseTab): void {
    if (this.state.ui.tab === tab) return;
    this.emit({ a: 'ui:tab', p: { tab } });
  }

  setSelection(parts: string[], wires: string[]): void {
    const ui = this.state.ui;
    if (sameList(ui.parts, parts) && sameList(ui.wires, wires)) return;
    this.emit({ a: 'ui:select', p: { parts: parts.slice(), wires: wires.slice() } });
  }

  /** The visible area of the workbench. Recorded at most ten times a second. */
  setView(view: ViewRect): void {
    if (!this.running) return;
    this.pendingView = roundView(view);
    if (this.time - this.lastViewT >= VIEW_INTERVAL_MS) this.flushView();
  }

  /** How the panels are set. A list that only scrolls is recorded at most ten times a second. */
  setDesk(desk: CourseDesk): void {
    if (!this.running) return;
    const changes = diffDesk(this.state.ui.desk ?? {}, desk);
    this.pendingDesk = changes && desk;
    if (!changes) return;
    const scrolls = Object.keys(changes).every(key => SCROLL_KEYS.has(key as keyof CourseDesk) && changes[key as keyof CourseDesk] !== null);
    if (!scrolls || this.time - this.lastDeskT >= VIEW_INTERVAL_MS) this.flushDesk();
  }

  /** The pointer, or null when it leaves what a course shows. Recorded at most 20 times a second, and at once when it changes place; where it stops is never lost. */
  setPointer(point: CoursePointer | null): void {
    if (!this.running) return;
    this.pendingPointer = null;
    if (point === null) {
      if (this.state.ui.pointer !== null) this.emit({ a: 'ui:pointer', p: null });
      return;
    }
    const t = this.time;
    const before = this.state.ui.pointer;
    const moved = !before || before.on !== point.on;
    if (!moved && t - this.lastPointerT < POINTER_INTERVAL_MS) {
      this.pendingPointer = { ...point };
      return;
    }
    this.lastPointerT = t;
    this.emit({ a: 'ui:pointer', p: { x: Math.round(point.x), y: Math.round(point.y), ...(point.on ? { on: point.on } : {}) } });
  }

  /** The mouse button was pressed at this point. */
  click(point: CoursePointer): void {
    if (!this.running) return;
    const x = Math.round(point.x);
    const y = Math.round(point.y);
    const before = this.state.ui.pointer;
    // The pointer is recorded 20 times a second: put it exactly where the click is.
    if (!before || before.on !== point.on || before.x !== x || before.y !== y) {
      this.lastPointerT = -Infinity;
      this.setPointer(point);
    }
    this.emit({ a: 'ui:click' });
  }

  /** What is being placed, or null once it is placed or given up. Recorded at most 20 times a second. */
  setDraft(draft: CourseDraft | null): void {
    if (!this.running) return;
    this.pendingDraft = draft;
    if (draft === null) {
      if (this.state.ui.draft) this.emit({ a: 'ui:draft', p: null });
    } else if (this.time - this.lastDraftT >= DRAFT_INTERVAL_MS) {
      this.flushDraft();
    }
  }

  /** Names what the instructor is doing. The change itself is recorded by `captureMontage`. */
  intent(k: CourseIntent): void {
    this.emit({ a: 'ui:intent', p: { k } });
  }

  serialCleared(): void {
    this.emit({ a: 'ui:serial-clear' });
  }

  // ------------------------------------------------------------- Simulation

  compileFailed(errors: CompileErrorItem[]): void {
    this.emit({ a: 'compile', p: { ok: false, errors: clone(errors) } });
  }

  /** A program compiled and its simulation started. Returns the program's id in the recording. */
  simStarted(program: CourseProgram, warnings: CompileErrorItem[] = []): string {
    const id = this.programId(program);
    if (!this.running) return id;
    this.emit({ a: 'compile', p: { ok: true, program: id, warnings: clone(warnings) } });
    this.emit({ a: 'sim:start', p: { program: id } });
    const last = this.events[this.events.length - 1];
    this.simStartEvent = last?.a === 'sim:start' ? last : null;
    this.simEpoch = 0;
    this.lastSimClockT = this.time;
    this.lastSimViewT = -Infinity;
    this.heldAt = null;
    return id;
  }

  /** The EEPROM content the run started with, once the simulation has reported it. */
  simEeprom(eeprom: Uint8Array | null): void {
    if (!this.simStartEvent || !eeprom) return;
    if (eeprom.every(byte => byte === 0xff)) return;
    this.simStartEvent.p.eeprom = bytesToBase64(eeprom);
  }

  simStopped(): void {
    if (this.simEpoch < 0) return;
    this.simEpoch = -1;
    this.simStartEvent = null;
    this.emit({ a: 'sim:stop' });
  }

  /** A gesture the simulation applied, with the cycle it applied it at. */
  simAction(entry: ActionLogEntry): void {
    if (this.simEpoch < 0 || entry.c === undefined) return;
    const c = entry.c;
    const p = entry.p as Record<string, unknown>;
    switch (entry.act) {
      case 'sim:press':
      case 'sim:release':
        this.emit({ a: entry.act, c, p: { id: String(p.id) } });
        break;
      case 'sim:sensor': {
        const { id, ...patch } = p;
        this.emit({ a: 'sim:sensor', c, p: { id: String(id), patch: patch as Record<string, number> } });
        break;
      }
      case 'sim:serial':
        this.emit({ a: 'sim:serial', c, p: { bytes: (p.bytes as number[]).slice() } });
        break;
      case 'sim:reset':
        this.emit({ a: 'sim:reset', c });
        this.heldAt = null;
        if (this.running) this.simEpoch++;
        break;
      default:
        break;
    }
  }

  /** What the simulation shows now. Only what changed since the last call is recorded. */
  simView(snapshot: SimulationSnapshot): void {
    const sim = this.state.sim;
    if (!this.running || !sim || this.simEpoch < 0 || snapshot.epoch !== this.simEpoch || !snapshot.running) return;
    const t = this.time;
    // Stopped at a line, the simulation says it once: nothing would come after to make up for it.
    if (t - this.lastSimViewT < SIM_VIEW_INTERVAL_MS && !snapshot.trace?.held && sim.view?.trace?.held === snapshot.trace?.held) return;
    const patch = diffView(sim.view, viewOf(snapshot));
    if (!patch) return;
    this.lastSimViewT = t;
    this.emit({ a: 'sim:view', p: patch });
  }

  /** Text the program printed on the serial link. */
  simOutput(text: string): void {
    if (!text || this.finished) return;
    if (!this.running) {
      this.heldOut += text;
      return;
    }
    this.emit({ a: 'sim:out', p: { s: text } });
  }

  /** Where the simulation is now. Recorded four times a second, and exactly where the program stops at a line and leaves it. */
  simClock(epoch: number, cycles: number, held = false): void {
    if (!this.running || this.simEpoch < 0 || epoch !== this.simEpoch) return;
    const t = this.time;
    if (held ? this.heldAt === cycles : this.heldAt === null && t - this.lastSimClockT < SIM_CLOCK_INTERVAL_MS) return;
    this.heldAt = held ? cycles : null;
    this.lastSimClockT = t;
    this.emit({ a: 'sim:clock', c: cycles, e: epoch, ...(held ? { h: 1 } : {}) });
  }

  // -------------------------------------------------------------------- Live

  /** The other people taking part in the live, as recorded. */
  get peers(): NonNullable<CourseUiState['peers']> {
    return this.state.ui.peers ?? {};
  }

  /** Records what someone else did, at the current time. */
  relay(event: CourseEvent): void {
    const { t: _t, ...rest } = event;
    this.emit(rest as NewEvent);
  }

  /** Keeps a program compiled by someone else. Returns its id in this recording. */
  addProgram(program: CourseProgram): string {
    return this.programId(program);
  }

  // ---------------------------------------------------------------- Chapters

  /** Starts a chapter at the current time. */
  addChapter(title: string): CourseChapter | null {
    if (!this.running) return null;
    const chapter = { t: this.time, title };
    this.chapters.push(chapter);
    this.takeSnapshot();
    return chapter;
  }

  // ---------------------------------------------------------------- Internal

  private emit(event: NewEvent): void {
    if (!this.running) return;
    if (event.a === 'ui:desk' && event.p.slide && event.p.slide.id !== this.state.ui.desk?.slide?.id) this.keepSlide(event.p.slide.id);
    const dated = { ...event, t: this.time } as CourseEvent;
    this.events.push(dated);
    applyEvent(this.state, dated);
    this.onEvent?.(dated);
    if (emptiesOutput(dated)) this.outFrom = this.events.length;
    if (dated.t - this.lastSnapshotT >= SNAPSHOT_INTERVAL_MS) this.takeSnapshot();
  }

  /** Records what was held back. */
  private flushAll(): void {
    this.flushPointer();
    this.flushView();
    this.flushDesk();
    this.flushDraft();
  }

  private flushPointer(): void {
    const point = this.pendingPointer;
    if (!point) return;
    const at = this.state.ui.pointer;
    this.lastPointerT = -Infinity;
    if (at && at.on === point.on && at.x === Math.round(point.x) && at.y === Math.round(point.y)) this.pendingPointer = null;
    else this.setPointer(point);
  }

  private flushView(): void {
    const view = this.pendingView;
    if (!view) return;
    this.pendingView = null;
    const current = this.state.ui.view;
    if (current && current.cx === view.cx && current.cy === view.cy && current.w === view.w && current.h === view.h) return;
    this.lastViewT = this.time;
    this.emit({ a: 'ui:view', p: view });
  }

  private flushDesk(): void {
    const changes = this.pendingDesk && diffDesk(this.state.ui.desk ?? {}, this.pendingDesk);
    this.pendingDesk = null;
    if (!changes) return;
    this.lastDeskT = this.time;
    this.emit({ a: 'ui:desk', p: changes });
  }

  private flushDraft(): void {
    const draft = this.pendingDraft;
    if (!draft) return;
    this.pendingDraft = null;
    if (JSON.stringify(draft) === JSON.stringify(this.state.ui.draft)) return;
    this.lastDraftT = this.time;
    this.emit({ a: 'ui:draft', p: clone(draft) });
  }

  private takeSnapshot(): void {
    const t = this.time;
    this.lastSnapshotT = t;
    const last = this.snapshots[this.snapshots.length - 1];
    if (last && last.i === this.events.length) {
      // Nothing happened since the previous snapshot: it is still exact.
      return;
    }
    // The serial monitor's text would weigh on every snapshot: it is read again from the events.
    const { out: _out, ...state } = this.state;
    this.snapshots.push({ t, i: this.events.length, state: clone(state), outFrom: this.outFrom });
  }

  /** A slide goes with the recording from the moment it is shown. */
  private keepSlide(id: string | undefined): void {
    if (!id) return;
    const slide = this.slides[id] ?? this.findSlide?.(id);
    if (!slide) return;
    this.slides[id] ??= clone(slide);
    this.onSlide?.(this.slides[id]);
  }

  private programId(program: CourseProgram): string {
    for (const [id, known] of Object.entries(this.programs)) {
      if (known.hex === program.hex) return id;
    }
    const id = `p${Object.keys(this.programs).length + 1}`;
    this.programs[id] = clone(program);
    this.onProgram?.(id, program);
    return id;
  }
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function roundView(view: ViewRect): ViewRect {
  return {
    cx: Math.round(view.cx),
    cy: Math.round(view.cy),
    w: Math.round(view.w),
    h: Math.round(view.h),
  };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
