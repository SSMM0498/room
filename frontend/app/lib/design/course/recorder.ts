import type { DesignModel } from '../../../types/design';
import type { CourseChapter } from '../../arduino/course/types';
import { DESIGN_SCROLL_KEYS, type DesignDesk, diffDesignDesk } from './desk';
import { applyDesignEvent, clone, diffModel, initialDesignState, snapshotOf } from './state';
import type {
  DesignCamera, DesignCourseState, DesignDraft, DesignEvent, DesignIntent, DesignMeasure, DesignPointer, DesignRecording,
  DesignSnapshot, DesignTool, DesignUiState,
} from './types';
import { DESIGN_COURSE_FORMAT, DESIGN_COURSE_KIND } from './types';

/** The complete state is kept this often, so playback can jump anywhere quickly. */
export const SNAPSHOT_INTERVAL_MS = 20_000;
const POINTER_INTERVAL_MS = 50;
const DRAFT_INTERVAL_MS = 50;
const CAMERA_INTERVAL_MS = 66;

export interface DesignRecorderOptions {
  model: DesignModel;
  ui?: Partial<DesignUiState>;
  locale: 'fr' | 'en';
  /** A clock in milliseconds that never goes back, e.g. `performance.now`. */
  now: () => number;
  /** Told of each event as it is recorded: a live sends them as they come. */
  onEvent?: (event: DesignEvent) => void;
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
type NewEvent = DistributiveOmit<DesignEvent, 't'>;

const samePointer = (a: DesignPointer | null, b: DesignPointer | null) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Records a 3D course: turns what the instructor does into a list of dated
 * events.
 *
 * It listens to nothing by itself: the page tells it what happened. Its clock
 * stops while the recording is paused, so the voice and the actions stay
 * together.
 *
 * As in the Arduino workshop, the model is compared with the last one seen,
 * whatever changed it: nothing can be missed and the replay is exact. Gestures
 * (pointer, view, what is being brought) are reported one by one and never
 * change the model: a missing one harms nothing.
 */
export class DesignRecorder {
  private readonly now: () => number;
  private readonly locale: 'fr' | 'en';
  private readonly onEvent: DesignRecorderOptions['onEvent'];
  private readonly initial: DesignCourseState;
  private readonly state: DesignCourseState;
  private readonly events: DesignEvent[] = [];
  private readonly snapshots: DesignSnapshot[] = [];
  private readonly chapters: CourseChapter[] = [];

  private running = false;
  private finished = false;
  /** Time recorded before the current stretch. */
  private elapsed = 0;
  private resumedAt = 0;
  private lastSnapshotT = 0;
  private lastPointerT = -Infinity;
  private pendingPointer: DesignPointer | null = null;
  private lastCameraT = -Infinity;
  private lastDraftT = -Infinity;
  private pendingCamera: DesignCamera | null = null;
  private pendingDraft: DesignDraft | null = null;
  private lastDeskT = -Infinity;
  private pendingDesk: DesignDesk | null = null;

  constructor(options: DesignRecorderOptions) {
    this.now = options.now;
    this.locale = options.locale;
    this.onEvent = options.onEvent;
    this.initial = initialDesignState(options.model);
    Object.assign(this.initial.ui, clone(options.ui ?? {}));
    this.state = clone(this.initial);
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
  get current(): DesignCourseState {
    return clone(this.state);
  }

  /** Everything recorded so far, as a recording that would end now. The recording goes on. */
  get soFar(): DesignRecording {
    return {
      kind: DESIGN_COURSE_KIND,
      format: DESIGN_COURSE_FORMAT,
      duration: this.time,
      locale: this.locale,
      initial: this.initial,
      events: this.events,
      snapshots: this.snapshots,
      chapters: this.chapters,
    };
  }

  start(): void {
    if (this.running || this.finished) return;
    this.resumedAt = this.now();
    this.running = true;
  }

  /** Suspends the recording: nothing is captured until `start` is called again. */
  pause(): void {
    if (!this.running) return;
    this.flushAll();
    this.elapsed += this.now() - this.resumedAt;
    this.running = false;
  }

  /** Ends the recording and returns it. */
  finish(): DesignRecording {
    this.flushAll();
    const duration = this.time;
    this.pause();
    this.finished = true;
    return {
      kind: DESIGN_COURSE_KIND,
      format: DESIGN_COURSE_FORMAT,
      duration,
      locale: this.locale,
      initial: clone(this.initial),
      events: this.events.slice(),
      snapshots: this.snapshots.slice(),
      chapters: this.chapters.map(chapter => ({ ...chapter })),
    };
  }

  /** To call a few times a second: records what was held back, and takes the periodic snapshot. */
  tick(): void {
    if (!this.running) return;
    this.flushAll();
    if (this.time - this.lastSnapshotT >= SNAPSHOT_INTERVAL_MS) this.takeSnapshot();
  }

  // -------------------------------------------------------------------- Model

  /** Compares the model with the last one seen and records what changed. */
  captureModel(model: DesignModel): void {
    if (!this.running) return;
    const patch = diffModel(this.state.model, model);
    if (patch) this.emit({ a: 'model', p: patch });
  }

  /** Whether the recording holds this model exactly: false means something was missed. */
  holds(model: DesignModel): boolean {
    return diffModel(this.state.model, model) === null;
  }

  // ---------------------------------------------------------------- Gestures

  setSelection(ids: string[]): void {
    if (!this.running) return;
    const before = this.state.ui.selection;
    if (before.length === ids.length && before.every((id, index) => id === ids[index])) return;
    this.emit({ a: 'ui:select', p: { ids: ids.slice() } });
  }

  setTool(tool: DesignTool): void {
    if (!this.running || this.state.ui.tool === tool) return;
    this.emit({ a: 'ui:tool', p: { tool } });
  }

  setMeasure(measure: DesignMeasure | null): void {
    if (!this.running || JSON.stringify(measure ?? null) === JSON.stringify(this.state.ui.measure ?? null)) return;
    this.emit({ a: 'ui:measure', p: measure ? clone(measure) : null });
  }

  /** How the panels are set. What scrolls or is dragged is recorded at most 15 times a second; the last one is never lost. */
  setDesk(desk: DesignDesk): void {
    if (!this.running) return;
    const changes = diffDesignDesk(this.state.ui.desk ?? {}, desk);
    this.pendingDesk = changes && desk;
    if (!changes) return;
    const often = Object.entries(changes).every(([key, value]) => DESIGN_SCROLL_KEYS.has(key as keyof DesignDesk) && value !== null);
    if (!often || this.time - this.lastDeskT >= CAMERA_INTERVAL_MS) this.flushDesk();
  }

  /** The view, recorded at most 15 times a second; the last one is never lost. */
  setCamera(camera: DesignCamera): void {
    if (!this.running) return;
    this.pendingCamera = clone(camera);
    if (this.time - this.lastCameraT >= CAMERA_INTERVAL_MS) this.flushCamera();
  }

  /** The pointer, or null when it leaves what a course shows. Recorded at most 20 times a second, and at once when it changes place; where it stops is never lost. */
  setPointer(point: DesignPointer | null): void {
    if (!this.running) return;
    this.pendingPointer = null;
    const before = this.state.ui.pointer;
    if (point === null) {
      if (before !== null) this.emit({ a: 'ui:pointer', p: null });
      return;
    }
    const t = this.time;
    const moved = !before || ('on' in before ? before.on : '') !== ('on' in point ? point.on : '');
    if (!moved && t - this.lastPointerT < POINTER_INTERVAL_MS) {
      this.pendingPointer = clone(point);
      return;
    }
    if (samePointer(before, point)) return;
    this.lastPointerT = t;
    this.emit({ a: 'ui:pointer', p: clone(point) });
  }

  /** The mouse button was pressed at this point. */
  click(point: DesignPointer): void {
    if (!this.running) return;
    // The pointer is recorded 20 times a second: put it exactly where the click is.
    if (!samePointer(this.state.ui.pointer, point)) {
      this.lastPointerT = -Infinity;
      this.setPointer(point);
    }
    this.emit({ a: 'ui:click' });
  }

  /** What is being brought from the list, or null once it is placed or given up. */
  setDraft(draft: DesignDraft | null): void {
    if (!this.running) return;
    this.pendingDraft = draft;
    if (draft === null) {
      if (this.state.ui.draft) this.emit({ a: 'ui:draft', p: null });
    } else if (this.time - this.lastDraftT >= DRAFT_INTERVAL_MS) {
      this.flushDraft();
    }
  }

  /** Names what the instructor is doing. The change itself is recorded by `captureModel`. */
  intent(k: DesignIntent): void {
    this.emit({ a: 'ui:intent', p: { k } });
  }

  /** The other people taking part in the live, as recorded. */
  get peers(): NonNullable<DesignUiState['peers']> {
    return this.state.ui.peers ?? {};
  }

  /** Records what someone else did, at the current time. */
  relay(event: DesignEvent): void {
    const { t: _t, ...rest } = event;
    this.emit(rest as NewEvent);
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
    const dated = { ...event, t: this.time } as DesignEvent;
    this.events.push(dated);
    applyDesignEvent(this.state, dated);
    this.onEvent?.(dated);
    if (dated.t - this.lastSnapshotT >= SNAPSHOT_INTERVAL_MS) this.takeSnapshot();
  }

  /** Records what was held back. */
  private flushAll(): void {
    if (this.pendingPointer) {
      this.lastPointerT = -Infinity;
      this.setPointer(this.pendingPointer);
    }
    this.flushCamera();
    this.flushDraft();
    this.flushDesk();
  }

  private flushCamera(): void {
    const camera = this.pendingCamera;
    if (!camera || !this.running) return;
    this.pendingCamera = null;
    if (JSON.stringify(camera) === JSON.stringify(this.state.ui.camera)) return;
    this.lastCameraT = this.time;
    this.emit({ a: 'ui:camera', p: camera });
  }

  private flushDesk(): void {
    const changes = this.pendingDesk && diffDesignDesk(this.state.ui.desk ?? {}, this.pendingDesk);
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
    // Nothing happened since the previous snapshot: it is still exact.
    if (last && last.i === this.events.length) return;
    this.snapshots.push({ t, i: this.events.length, state: snapshotOf(this.state) });
  }
}
