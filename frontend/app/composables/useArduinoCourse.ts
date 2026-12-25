import type { ComputedRef, Ref } from 'vue';
import type {
  ActionLogEntry,
  ArduinoMontage,
  CompileErrorItem,
  CompileResponse,
  CompileSuccessResponse,
  ProblemItem,
  SimulationSnapshot,
} from '~/types/arduino';
import { translateCompileError } from '~/lib/arduino/errors';
import type { ArduinoRuntime } from '~/lib/arduino/runtime';
import { CoursePlayer, type PlayerHost, type PlayerStatus, SKIP_MS } from '~/lib/arduino/course/player';
import type { CourseIntent } from '~/lib/arduino/course/intents';
import { base64ToBytes, CourseRecorder, SNAPSHOT_INTERVAL_MS } from '~/lib/arduino/course/recorder';
import { appendOutput, applyCircuitPatch, clone, isCourseRecording, normalizeInitialState, stateAt } from '~/lib/arduino/course/state';
import {
  attemptId,
  courseFromFile,
  courseToFile,
  deleteAttempt,
  deleteCourse,
  getCourse,
  listAttempts,
  listCourses,
  newCourseId,
  putAttempt,
  putCourse,
  type StoredAttempt,
  type StoredCourse,
} from '~/lib/arduino/course/store';
import {
  newCheckpoint,
  sanitizeCheckpoints,
  verifyCheckpoint,
  type CheckpointResult,
  type CourseCheckpoint,
} from '~/lib/arduino/course/checkpoints';
import { chapterSpan, replaceChapter, voicePieces } from '~/lib/arduino/course/retake';
import { tidyVoice } from '~/lib/arduino/course/voice-trim';
import { uploadCourseFile } from '~/lib/arduino/course/upload';
import { CourseVoice } from '~/lib/arduino/course/voice';
import type { LiveOp } from '~/lib/arduino/live/protocol';
import { useArduinoLive } from './useArduinoLive';
import type { CourseProgress } from '#shared/types/school';
import type {
  CircuitPatch,
  CourseChapter,
  CourseCompileState,
  CourseDraft,
  CourseEvent,
  CoursePeer,
  CourseProgram,
  CourseRecording,
  CourseState,
  SimView,
  ViewRect,
  CoursePointer,
} from '~/lib/arduino/course/types';

/**
 * Replayable courses in the Arduino workshop: recording, playback, and taking
 * control.
 *
 * - `edit`: the workshop as usual.
 * - `recording`: an instructor is recording; everything they do is captured.
 * - `watch`: a course is replayed; the workshop shows it and cannot be changed.
 * - `try`: the viewer took control at a pause; they work on their own copy
 *   until they go back to the course.
 */
export type CourseMode = 'edit' | 'recording' | 'watch' | 'try';

export interface CourseEditorHandle {
  /** `undoable`: the person is typing in this editor too, and its undo list must stay right. */
  applyEdit: (offset: number, deleteCount: number, text: string, undoable?: boolean) => boolean;
  showSelection: (anchor: number | null, head: number | null, reveal?: boolean) => void;
  /** Draws the carets of the other people taking part in a live. */
  showPeers: (peers: CoursePeer[]) => void;
  setTopLine: (line: number) => void;
  getViewState: () => { anchor: number; head: number; top: number } | null;
}

export interface CourseWorkbenchHandle {
  getView: () => ViewRect | null;
  setView: (view: ViewRect) => void;
  fitToScreen: () => void;
}

/** What the composable needs from the page. */
export interface CourseWorkshop {
  montage: Ref<ArduinoMontage>;
  selectedPartIds: Ref<Set<string>>;
  selectedWireIds: Ref<Set<string>>;
  bottomTab: Ref<'problems' | 'serial'>;
  compilerProblems: Ref<ProblemItem[]>;
  compileResult: Ref<CompileSuccessResponse | null>;
  simSnap: Ref<SimulationSnapshot>;
  locale: ComputedRef<'fr' | 'en'>;
  getRuntime: () => ArduinoRuntime;
  stopSimulation: () => void;
  /** Empties the serial monitor, as a launch does. */
  clearSerial: () => void;
  /** The text in the serial monitor, replaced whole or continued. */
  serialText: () => string;
  setSerial: (text: string) => void;
  appendSerial: (chunk: string) => void;
  /** Forgets the undo history of the circuit. */
  resetHistory: () => void;
  /** Someone else changed the circuit: undoing one's own steps must not undo theirs. */
  patchHistory: (patch: CircuitPatch) => void;
  /** New components and wires are numbered from here, apart from those of the others. */
  reserveIds: (from: number) => void;
  /** Does what someone else asked for in a live, as if it were done here. */
  act: (op: Exclude<LiveOp, { k: 'step' }>) => void;
  editor: () => CourseEditorHandle | null;
  workbench: () => CourseWorkbenchHandle | null;
  notify: (title: string, description?: string, color?: 'success' | 'error' | 'warning') => void;
  /** The screen is too small for the workshop: a course can be watched, not taken over. */
  watchOnly: () => boolean;
}

/** A course being replayed, wherever it comes from. */
interface OpenCourse {
  /** Identifies the course for the attempts and the resume position. */
  key: string;
  title: string;
  recording: CourseRecording;
  audio: Blob | null;
  /** The copy in this browser, when there is one: its author may edit the chapters. */
  local: StoredCourse | null;
  /** Published courses ask for an account before taking control. */
  published: boolean;
  /** A course of the school, played from the server. */
  remote?: RemoteCourse | null;
  /** Instant to start from (a "resume" link), in milliseconds. */
  startAt?: number;
}

/** What the server says about a published course (GET /api/courses/:id/player). */
interface RemoteCourse {
  id: string;
  slug: string;
  title: string;
  workshop: 'arduino' | 'design';
  recording: string | null;
  audio: string | null;
  /** End of the free part of a premium course for this reader, or null. */
  previewUntil: number | null;
  canEdit: boolean;
  signedIn: boolean;
  progress: CourseProgress | null;
}

/** A chapter being recorded again, in a course of this browser. */
export interface ChapterRetake {
  courseId: string;
  index: number;
  title: string;
  /** Length of the chapter so far, and where it starts. */
  length: number;
  start: number;
  /** A simulation ran at the start of the chapter: the instructor launches it again if they need it. */
  hadSimulation: boolean;
}

const POSITIONS_KEY = 'room_arduino_course_positions_v1';
const ATTEMPT_SAVE_DELAY_MS = 600;
const MIN_RECORDING_MS = 1000;
const CYCLES_PER_MILLI = 16_000;

function pickAudioType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  // The formats the course storage accepts, best first.
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg']
    .find(type => MediaRecorder.isTypeSupported(type));
}

/** How long a click and the name of an action stay on screen. */
const CLICK_SHOWN_MS = 500;
const INTENT_SHOWN_MS = 1800;

export function useArduinoCourse(w: CourseWorkshop) {
  const mode = ref<CourseMode>('edit');
  const authUser = useAuthUser();
  const router = useRouter();
  const localePath = useLocalePath();
  const fr = () => w.locale.value === 'fr';

  // ------------------------------------------------------------- Library

  const courses = shallowRef<StoredCourse[]>([]);

  async function refreshCourses() {
    try {
      courses.value = await listCourses();
    } catch (error) {
      console.error('[Arduino Course] Could not read the saved courses', error);
    }
  }

  // ----------------------------------------------------------- Recording

  let recorder: CourseRecorder | null = null;
  let media: MediaRecorder | null = null;
  let mediaStream: MediaStream | null = null;
  let mediaChunks: Blob[] = [];
  let recTimer: ReturnType<typeof setInterval> | null = null;
  let simPausedByRecording = false;

  const recTime = ref(0);
  const recPaused = ref(false);
  const recHasVoice = ref(false);
  const recChapters = ref<CourseChapter[]>([]);
  /** A finished recording waiting for its title: the page shows the save dialog. */
  const pending = shallowRef<{ recording: CourseRecording; audio: Blob | null; retake: ChapterRetake | null } | null>(null);
  /** The chapter being recorded again, or null when a whole course is recorded. */
  const retake = ref<ChapterRetake | null>(null);
  /** The workshop is ready for the new take, and the instructor has not started it yet. */
  const retakeReady = ref(false);
  /** The montage the author was working on before recording a chapter again. */
  let montageBeforeRetake: ArduinoMontage | null = null;

  /** In a live, a learner who shares their montage has it captured too. */
  let sharing = false;
  const capturing = () => (mode.value === 'recording' || sharing) && recorder !== null && !recPaused.value;

  /** Records what changed in the montage since the last call. Called before any other event, to keep the order. */
  function capture() {
    if (capturing()) recorder!.captureMontage(w.montage.value);
  }

  /** What is being placed on the workbench, recording or not: a recording may start or resume in the middle. */
  let draft: CourseDraft | null = null;
  let lastGapCheck = 0;
  let knownGaps = '';

  /**
   * In development only: warns when the montage holds something the recorder did
   * not see, for instance a new field `captureMontage` does not compare yet.
   */
  function checkForGaps() {
    if (!import.meta.dev || !capturing()) return;
    lastGapCheck = recorder!.time;
    const gaps = recorder!.montageGaps(w.montage.value).join(', ');
    if (gaps === knownGaps) return;
    knownGaps = gaps;
    if (!gaps) return;
    console.error('[Arduino Course] The recording misses part of the montage:', gaps);
    w.notify('Recorder: part of the montage is not recorded', gaps, 'error');
  }

  async function startRecording(withVoice: boolean) {
    if (mode.value !== 'edit' || (retake.value && recorder)) return;
    w.stopSimulation();

    let stream: MediaStream | null = null;
    if (withVoice) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch {
        w.notify(
          fr() ? 'Micro indisponible' : 'Microphone unavailable',
          fr()
            ? 'Autorisez le micro pour ce site, ou enregistrez sans la voix.'
            : 'Allow the microphone for this site, or record without the voice.',
          'error',
        );
        return;
      }
    }

    const view = w.workbench()?.getView() ?? null;
    const code = w.editor()?.getViewState() ?? null;
    recorder = new CourseRecorder({
      montage: w.montage.value,
      out: w.serialText(),
      locale: w.locale.value,
      now: () => performance.now(),
      ...live.recorderHooks,
      ui: {
        tab: w.bottomTab.value,
        parts: Array.from(w.selectedPartIds.value),
        wires: Array.from(w.selectedWireIds.value),
        view: view && { cx: Math.round(view.cx), cy: Math.round(view.cy), w: Math.round(view.w), h: Math.round(view.h) },
        sel: code ? [code.anchor, code.head] : null,
        top: code?.top ?? 1,
      },
    });

    mediaChunks = [];
    mediaStream = stream;
    if (stream) {
      media = new MediaRecorder(stream, { mimeType: pickAudioType() });
      media.ondataavailable = (event) => {
        if (event.data.size > 0) mediaChunks.push(event.data);
      };
      media.start(1000);
    }
    recorder.start();
    recorder.setDraft(draft);
    lastGapCheck = 0;
    knownGaps = '';

    recHasVoice.value = stream !== null;
    recPaused.value = false;
    recChapters.value = [];
    recTime.value = 0;
    simPausedByRecording = false;
    mode.value = 'recording';
    recTimer = setInterval(() => {
      if (!recorder) return;
      recTime.value = recorder.time;
      recorder.tick();
      if (recorder.time - lastGapCheck >= SNAPSHOT_INTERVAL_MS) checkForGaps();
    }, 200);
  }

  /**
   * Records one chapter of the open course again. The workshop takes the state
   * the course has at the chapter's mark and waits there, paused, until the
   * instructor is ready.
   */
  async function recordChapterAgain(index: number, withVoice: boolean) {
    const local = opened?.local;
    const chapter = chapters.value[index];
    if (!local || !chapter || !canEditChapters.value || !canRetake.value) return;
    const { start, end } = chapterSpan(local.recording, index);
    const { state } = stateAt(local.recording, start);
    closeCourse();
    montageBeforeRetake = clone(w.montage.value);
    retake.value = { courseId: local.id, index, title: chapter.title, length: end - start, start, hadSimulation: state.sim !== null };

    w.montage.value = clone(state.montage);
    w.bottomTab.value = state.ui.tab;
    w.setSerial(state.out ?? '');
    w.resetHistory();
    // The editor takes the program on the next render; the recording starts from what it shows.
    await nextTick();
    if (state.ui.view) w.workbench()?.setView(state.ui.view);
    else w.workbench()?.fitToScreen();
    w.editor()?.setTopLine(state.ui.top);
    await nextTick();
    await startRecording(withVoice);
    if ((mode.value as CourseMode) !== 'recording') {
      await leaveRetake();
      return;
    }
    pauseRecording();
    retakeReady.value = true;
  }

  /** The instructor changed their mind before starting: the course is as it was. */
  async function cancelRetake() {
    if (retakeReady.value && mode.value === 'recording') await finishRecording(true);
  }

  /** Gives the author's montage back and reopens the course where the chapter starts. */
  async function leaveRetake() {
    const current = retake.value;
    if (!current) return;
    if (montageBeforeRetake) w.montage.value = montageBeforeRetake;
    montageBeforeRetake = null;
    retake.value = null;
    w.clearSerial();
    w.selectedPartIds.value = new Set();
    w.selectedWireIds.value = new Set();
    w.resetHistory();
    await openLocalCourse(current.courseId, current.start);
  }

  /** Puts the new take in place of the chapter. The course is only changed once everything is ready to be kept. */
  async function saveRetake(): Promise<boolean> {
    const waiting = pending.value;
    if (!waiting?.retake) return false;
    try {
      const stored = await getCourse(waiting.retake.courseId);
      if (!stored) throw new Error('The course is gone');
      const result = replaceChapter(stored.recording, waiting.retake.index, waiting.recording, {
        course: stored.audio,
        take: waiting.audio,
      });
      const type = stored.audio?.type || waiting.audio?.type || 'audio/webm';
      const bytes = result.audio.map(({ source, o, l }) => (source === 'course' ? stored.audio! : waiting.audio!).slice(o, o + l));
      // Only what is still heard stays in the file: it can be downloaded with the course.
      const voice = bytes.length > 0 ? await tidyVoice(new Blob(bytes, { type }), result.recording.voice ?? []) : null;
      const recording = voice ? { ...result.recording, voice: voice.pieces } : result.recording;
      await putCourse({ ...stored, recording, audio: voice?.audio ?? null });
      pending.value = null;
      await refreshCourses();
      await openLocalCourse(stored.id, waiting.retake.start);
      const notes = [
        ...(result.sameEnd ? [] : [fr()
          ? 'Il ne finit pas comme l’ancien : les chapitres suivants sont marqués « à refaire ».'
          : 'It does not end like the old one: the next chapters are marked “to redo”.']),
        ...(result.movedCheckpoints === 0 ? [] : [fr()
          ? 'Des points de contrôle ont été déplacés avant sa nouvelle fin : vérifiez-les.'
          : 'Some checkpoints were moved before its new end: check them.']),
        ...(voice?.clean === false ? [fr()
          ? 'L’ancienne voix ne s’entend plus, mais elle n’a pas pu être retirée du fichier.'
          : 'The old voice is no longer heard, but it could not be taken out of the file.'] : []),
        ...(stored.remote ? [fr() ? 'Publiez à nouveau le cours pour le mettre en ligne.' : 'Publish the course again to put it online.'] : []),
      ];
      w.notify(fr() ? 'Chapitre remplacé' : 'Chapter replaced', notes.join(' ') || undefined, result.sameEnd ? 'success' : 'warning');
      return true;
    } catch (error) {
      console.error('[Arduino Course] Could not replace the chapter', error);
      w.notify(
        fr() ? 'Chapitre non remplacé' : 'Chapter not replaced',
        fr() ? 'Le cours n’a pas changé et la nouvelle prise reste ouverte : réessayez.' : 'The course did not change and the new take is still open: retry.',
        'error',
      );
      return false;
    }
  }

  /** Suspends the voice and the actions together. The workshop is locked meanwhile. */
  function pauseRecording() {
    if (!capturing()) return;
    capture();
    recorder!.pause();
    if (media?.state === 'recording') media.pause();
    if (w.simSnap.value.running && !w.simSnap.value.paused) {
      w.getRuntime().pause(null);
      simPausedByRecording = true;
    }
    recPaused.value = true;
  }

  function resumeRecording() {
    if (mode.value !== 'recording' || !recorder || !recPaused.value) return;
    if (media?.state === 'paused') media.resume();
    recorder.start();
    recorder.setDraft(draft);
    if (simPausedByRecording) w.getRuntime().resume();
    simPausedByRecording = false;
    recPaused.value = false;
    retakeReady.value = false;
  }

  function addRecordingChapter() {
    if (!capturing() || retake.value) return;
    capture();
    const number = recorder!.chapterList.length + 1;
    recorder!.addChapter(`${fr() ? 'Chapitre' : 'Chapter'} ${number}`);
    recChapters.value = recorder!.chapterList.map(chapter => ({ ...chapter }));
  }

  function stopMedia(): Promise<Blob | null> {
    const current = media;
    if (!current) return Promise.resolve(null);
    return new Promise((resolve) => {
      current.onstop = () => {
        resolve(mediaChunks.length > 0 ? new Blob(mediaChunks, { type: current.mimeType || 'audio/webm' }) : null);
      };
      try {
        current.stop();
      } catch {
        resolve(null);
      }
    });
  }

  /** Ends the recording. It then waits in `pending` for a title, or to be discarded. */
  async function finishRecording(cancelled = false) {
    if (mode.value !== 'recording' || !recorder) return;
    if (recPaused.value) resumeRecording();
    live.beforeFinish();
    checkForGaps();
    capture();
    w.stopSimulation();
    const recording = recorder.finish();
    if (recTimer) clearInterval(recTimer);
    recTimer = null;
    const audio = await stopMedia();
    mediaStream?.getTracks().forEach(track => track.stop());
    mediaStream = null;
    media = null;
    recorder = null;
    mode.value = 'edit';

    const redone = retake.value;
    const tooShort = recording.duration < MIN_RECORDING_MS;
    if (tooShort && !cancelled) w.notify(fr() ? 'Enregistrement trop court' : 'Recording too short', undefined, 'warning');
    // The course shows again behind the dialog, still unchanged.
    if (redone) await leaveRetake();
    if (!tooShort) pending.value = { recording, audio, retake: redone };
  }

  /** Keeps the finished recording in this browser and opens it, for the author to review. Returns its id, or null when it could not be kept. */
  async function savePending(title: string, chapterTitles: string[]): Promise<string | null> {
    const waiting = pending.value;
    if (!waiting) return null;
    waiting.recording.chapters.forEach((chapter, index) => {
      const wanted = chapterTitles[index]?.trim();
      if (wanted) chapter.title = wanted.slice(0, 80);
    });
    const course: StoredCourse = {
      id: newCourseId(),
      title: title.trim().slice(0, 80) || (fr() ? 'Cours sans titre' : 'Untitled course'),
      createdAt: Date.now(),
      recording: waiting.recording,
      audio: waiting.audio,
      ...(live.ended.value ? { live: true } : {}),
    };
    try {
      await putCourse(course);
    } catch (error) {
      console.error('[Arduino Course] Could not save the recording', error);
      w.notify(
        fr() ? 'Enregistrement non sauvegardé' : 'Recording not saved',
        fr() ? 'Le navigateur a refusé de le stocker. Il reste ouvert : réessayez.' : 'The browser refused to store it. It is still open: retry.',
        'error',
      );
      return null;
    }
    pending.value = null;
    live.ended.value = null;
    await refreshCourses();
    await openLocalCourse(course.id);
    return course.id;
  }

  function discardPending() {
    pending.value = null;
    live.ended.value = null;
  }

  // What the page reports while a recording is on.

  watch(w.montage, capture, { deep: true });
  watch([w.selectedPartIds, w.selectedWireIds], () => {
    if (!capturing()) return;
    capture();
    recorder!.setSelection(Array.from(w.selectedPartIds.value), Array.from(w.selectedWireIds.value));
  });
  watch(w.bottomTab, (tab) => {
    if (capturing()) recorder!.setTab(tab);
  });

  function onPointer(point: CoursePointer | null) {
    live.touched({ pointer: point });
    if (capturing()) recorder!.setPointer(point);
  }

  function onClick(point: CoursePointer) {
    if (!capturing()) return;
    capture();
    recorder!.click(point);
  }

  function onDraft(next: CourseDraft | null) {
    draft = next;
    if (!capturing()) return;
    capture();
    recorder!.setDraft(next);
  }

  /** To call where the action is done: the name comes with the change, at the same instant. */
  function onIntent(intent: CourseIntent) {
    if (capturing()) recorder!.intent(intent);
  }

  function onViewChange(view: ViewRect) {
    if (capturing()) recorder!.setView(view);
  }

  function onCodeSelection(anchor: number, head: number) {
    live.touched({ sel: [anchor, head] });
    if (!capturing()) return;
    capture();
    recorder!.setCodeSelection(anchor, head);
  }

  function onCodeTopLine(line: number) {
    if (capturing()) recorder!.setCodeTopLine(line);
  }

  function onSerialCleared() {
    if (capturing()) recorder!.serialCleared();
  }

  function onCompileFailed(errors: CompileErrorItem[]) {
    if (!capturing()) return;
    capture();
    recorder!.compileFailed(errors);
  }

  function onSimStarted(result: CompileSuccessResponse) {
    if (!capturing()) return;
    capture();
    recorder!.simStarted({ hex: result.hex, flash: result.flash, ram: result.ram }, result.warnings);
  }

  function onSimStopped() {
    if (!capturing()) return;
    capture();
    recorder!.simStopped();
  }

  function onSimAction(entry: ActionLogEntry) {
    if (capturing()) recorder!.simAction(entry);
  }

  // -------------------------------------------------------------- Playback

  let player: CoursePlayer | null = null;
  let opened: OpenCourse | null = null;
  let voice: CourseVoice | null = null;
  let frame = 0;
  /** The montage the visitor was working on, given back when the course is closed. */
  let workingMontage: ArduinoMontage | null = null;
  /** Where the replayed simulation is; null when it is stopped. */
  let simPosition: { epoch: number; cycles: number } | null = null;
  /** Launches asked for and not yet confirmed: snapshots received meanwhile belong to an older run. */
  let pendingStarts = 0;
  let lastPositionSave = 0;
  /** What the hidden simulation has printed so far: the serial monitor takes it when the viewer takes control. */
  let followerOut = '';
  /** The hidden simulation is not computed: on a small screen nobody will take it over. */
  let simSkipped = false;
  /** What of the recording is on screen, to redraw the simulation only when it changed. */
  let shownView: SimView | undefined;
  let shownSimMs = -1;

  const courseTitle = ref('');
  const time = ref(0);
  const duration = ref(0);
  const status = ref<PlayerStatus>('paused');
  const rate = ref(1);
  /** The simulation is still being computed up to the instant shown. */
  const simBehind = ref(false);
  const chapters = ref<CourseChapter[]>([]);
  const attempts = shallowRef<StoredAttempt[]>([]);
  const ghostPointer = ref<CoursePointer | null>(null);
  /** What the instructor is placing, not placed yet. */
  const ghostDraft = shallowRef<CourseDraft | null>(null);
  /** Changes at each click of the instructor's; 0 when none is to be shown. */
  const ghostClick = ref(0);
  /** The action to name on screen, for a moment. */
  const ghostIntent = ref<string | null>(null);
  let clicks = 0;
  let clickTimer: ReturnType<typeof setTimeout> | null = null;
  let intentTimer: ReturnType<typeof setTimeout> | null = null;

  function showClick() {
    ghostClick.value = ++clicks;
    if (clickTimer) clearTimeout(clickTimer);
    clickTimer = setTimeout(() => { ghostClick.value = 0; }, CLICK_SHOWN_MS);
  }

  function showIntent(intent: string) {
    ghostIntent.value = intent;
    if (intentTimer) clearTimeout(intentTimer);
    intentTimer = setTimeout(() => { ghostIntent.value = null; }, INTENT_SHOWN_MS);
  }

  /** In a live and in its replay: the pointers of those who take part with the instructor. */
  const peers = ref<Record<string, CoursePeer>>({});
  watch(peers, list => w.editor()?.showPeers(Object.values(list)));

  /** Takes the instructor's gestures off the screen, or puts those of a state. */
  function showGestures(ui: CourseState['ui'] | null) {
    ghostPointer.value = ui?.pointer ?? null;
    ghostDraft.value = ui?.draft ?? null;
    if (!live.role.value) peers.value = { ...ui?.peers };
    ghostClick.value = 0;
    ghostIntent.value = null;
  }

  const pressedParts = ref<Set<string>>(new Set());
  const canEditChapters = ref(false);
  /** A chapter can be recorded again: the course is the author's and holds what its simulation showed. */
  const canRetake = computed(() => canEditChapters.value && tracked.value);
  const hasVoice = ref(false);
  /** The instant the viewer took control at. */
  const tryAt = ref(0);

  /**
   * The open course holds what its simulation showed (format 2). The workshop
   * then shows the recording, and the simulation computed alongside stays out
   * of sight until the viewer takes control of it.
   */
  const tracked = ref(false);
  const simHidden = computed(() => mode.value === 'watch' && tracked.value);
  /** The viewer asked for control and the simulation is still being computed up to that instant. */
  const preparing = ref(false);
  const prepareProgress = ref(0);

  const isPublished = ref(false);
  /** Id of the open course on the server: its comments are read and written with it. */
  const publishedId = ref<string | null>(null);
  /** Id of the open course among those of this browser. */
  const localId = ref<string | null>(null);
  /** A visitor watches; an account is needed to take control of a published course. */
  const canTakeControl = computed(() => !isPublished.value || !!authUser.value);

  // ------------------------------------------------------------ Checkpoints

  const checkpoints = ref<CourseCheckpoint[]>([]);
  const passedCheckpoints = ref<Set<string>>(new Set());
  const skippedCheckpoints = ref<Set<string>>(new Set());
  /** The checkpoint playback stopped at, until the learner passes or skips it. */
  const activeCheckpoint = ref<CourseCheckpoint | null>(null);
  const checkpointResult = ref<CheckpointResult | null>(null);
  const verifying = ref(false);
  /** Hints of the active checkpoint shown so far, from the vaguest. */
  const hintsShown = ref(0);
  /** The checkpoint whose editor is open (author of a course in this browser). */
  const editingCheckpoint = ref<CourseCheckpoint | null>(null);
  /** End of the free part of a premium course, and whether playback reached it. */
  const previewUntil = ref<number | null>(null);
  const previewReached = ref(false);
  let lastLoopTime = 0;

  const checkpointMarkers = computed(() => checkpoints.value.map(cp => ({
    id: cp.id,
    t: cp.t,
    title: cp.title,
    state: passedCheckpoints.value.has(cp.id) ? 'passed' as const : skippedCheckpoints.value.has(cp.id) ? 'skipped' as const : 'open' as const,
  })));

  const remote = (): RemoteCourse | null => opened?.remote ?? null;
  const onAccount = (): boolean => !!opened?.remote?.signedIn && !!authUser.value;

  function attemptsKey(): string {
    return `${authUser.value?.id ?? 'local'}|${opened?.key ?? ''}`;
  }

  /** The programs of the live being followed, by id. */
  let livePrograms: Record<string, CourseProgram> = {};

  function showCompile(compile: CourseCompileState | null) {
    if (!compile) {
      w.compilerProblems.value = [];
      w.compileResult.value = null;
      return;
    }
    const items = compile.ok ? compile.warnings : compile.errors;
    w.compilerProblems.value = items.map((item, index) => ({
      id: `cmp:${compile.ok ? 'w' : ''}${index}:${item.line}`,
      severity: compile.ok ? 'warning' : 'error',
      source: 'compiler',
      line: item.line,
      column: item.column,
      message: compile.ok ? item.raw : translateCompileError(item, w.locale.value),
      rawMessage: compile.ok ? undefined : item.raw,
    }));
    const program = compile.ok ? (opened?.recording.programs ?? livePrograms)[compile.program] : undefined;
    w.compileResult.value = program
      ? { ok: true, hex: program.hex, flash: program.flash, ram: program.ram, warnings: [], cached: false }
      : null;
  }

  /** Draws what the recording says the simulation shows at the current instant. */
  function renderSim() {
    if (!player || !simHidden.value) return;
    drawSim(player.currentState.sim, player.simulationClock);
  }

  function drawSim(sim: CourseState['sim'], clock: { epoch: number; cycles: number } | null) {
    const runtime = w.getRuntime();
    if (!sim || !clock) {
      shownView = undefined;
      shownSimMs = -1;
      if (w.simSnap.value.running) {
        w.simSnap.value = {
          ...w.simSnap.value,
          running: false,
          paused: false,
          autoPauseReason: null,
          ledL: false,
          ledTX: false,
          ledRX: false,
          componentVisuals: {},
          pinOverload: {},
          problems: [],
        };
      }
      runtime.playSound(null);
      return;
    }
    const simTimeMs = Math.floor(clock.cycles / CYCLES_PER_MILLI);
    if (sim.view === shownView && simTimeMs === shownSimMs && w.simSnap.value.running) return;
    shownView = sim.view;
    shownSimMs = simTimeMs;
    const view = sim.view;
    const snapshot: SimulationSnapshot = {
      running: true,
      paused: false,
      autoPauseReason: null,
      simTimeMs,
      cycles: clock.cycles,
      epoch: clock.epoch,
      speedPercent: 100,
      slowSpeedWarning: false,
      ledL: view?.ledL ?? false,
      ledTX: view?.ledTX ?? false,
      ledRX: view?.ledRX ?? false,
      serialBaud: view?.baud ?? 0,
      pinVoltages: view?.volts ?? {},
      pinOverload: view?.overload ?? {},
      componentVisuals: view?.parts ?? {},
      problems: view?.problems ?? [],
    };
    w.simSnap.value = snapshot;
    runtime.playSound(snapshot);
  }

  const host: PlayerHost = {
    showState(state: CourseState) {
      w.montage.value = clone(state.montage);
      w.selectedPartIds.value = new Set(state.ui.parts);
      w.selectedWireIds.value = new Set(state.ui.wires);
      w.bottomTab.value = state.ui.tab;
      showCompile(state.compile);
      showGestures(state.ui);
      pressedParts.value = new Set(state.sim?.pressed ?? []);
      if (tracked.value) w.setSerial(state.out ?? '');
      const ui = clone(state.ui);
      // The editor takes its new text on the next render: place its view after it.
      void nextTick(() => {
        if (mode.value !== 'watch') return;
        if (ui.view) w.workbench()?.setView(ui.view);
        else w.workbench()?.fitToScreen();
        const editor = w.editor();
        editor?.setTopLine(ui.top);
        editor?.showSelection(ui.sel?.[0] ?? null, ui.sel?.[1] ?? null, false);
      });
    },

    showEvent(event: CourseEvent, state: CourseState) {
      switch (event.a) {
        case 'circuit':
          applyCircuitPatch(w.montage.value, event.p);
          break;
        case 'code': {
          const editor = w.editor();
          // Applied where it was typed, so the view does not jump as a full replacement would make it.
          editor?.applyEdit(event.p.o, event.p.d, event.p.s);
          if (w.montage.value.code.text !== state.montage.code.text) {
            w.montage.value.code.text = state.montage.code.text;
          }
          editor?.showSelection(state.ui.sel?.[0] ?? null, state.ui.sel?.[1] ?? null);
          break;
        }
        case 'blocks':
          w.montage.value.code = clone(state.montage.code);
          break;
        case 'code:sel':
          w.editor()?.showSelection(event.p.a, event.p.h);
          break;
        case 'code:top':
          w.editor()?.setTopLine(event.p.line);
          break;
        case 'ui:tab':
          w.bottomTab.value = event.p.tab;
          break;
        case 'ui:select':
          w.selectedPartIds.value = new Set(event.p.parts);
          w.selectedWireIds.value = new Set(event.p.wires);
          break;
        case 'ui:view':
          w.workbench()?.setView(event.p);
          break;
        case 'ui:pointer':
          ghostPointer.value = event.p;
          break;
        case 'ui:draft':
          ghostDraft.value = event.p;
          break;
        case 'ui:peer':
          // A live chooses whose pointers to show.
          if (!live.role.value) peers.value = { ...state.ui.peers };
          break;
        case 'ui:click':
          showClick();
          break;
        case 'ui:intent':
          showIntent(event.p.k);
          break;
        case 'ui:serial-clear':
          w.clearSerial();
          break;
        case 'compile':
          showCompile(state.compile);
          break;
        case 'sim:start':
        case 'sim:reset':
          if (tracked.value) w.clearSerial();
          pressedParts.value = new Set(state.sim?.pressed ?? []);
          break;
        case 'sim:stop':
        case 'sim:press':
        case 'sim:release':
          pressedParts.value = new Set(state.sim?.pressed ?? []);
          break;
        case 'sim:out':
          w.appendSerial(event.p.s);
          break;
        default:
          break;
      }
    },

    simStart(run, program) {
      // With a recording that holds the display, the monitor shows the recording's text, not this run's.
      if (!tracked.value) w.clearSerial();
      followerOut = '';
      if (simSkipped) return;
      pendingStarts++;
      simPosition = { epoch: 0, cycles: 0 };
      w.getRuntime().startScripted(run.montage, program.hex, w.locale.value, {
        items: run.items,
        eeprom: run.eeprom ? base64ToBytes(run.eeprom) : null,
      });
    },

    simStop() {
      simPosition = null;
      if (!simSkipped) w.stopSimulation();
    },

    simTarget(epoch, cycles) {
      if (simSkipped) return;
      w.getRuntime().setTarget(epoch, cycles);
    },

    simPosition() {
      return simPosition;
    },

    audioPlay(atMs, speed) {
      voice?.play(atMs, speed);
    },

    audioPause() {
      voice?.pause();
    },

    audioPosition() {
      return voice?.position() ?? null;
    },

    changed() {
      if (!player) return;
      time.value = player.time;
      status.value = player.status;
      rate.value = player.rate;
      // A recording that holds the display never makes the viewer wait for the simulation.
      simBehind.value = !player.tracked && player.simulationBehind;
      // A buzzer must not go on while the course is held.
      w.getRuntime().setMuted(player.status !== 'playing');
      renderSim();
    },
  };

  /** A launch was confirmed by the simulation, with this EEPROM content. */
  function onSimEeprom(eeprom: Uint8Array | null) {
    if (capturing()) recorder!.simEeprom(eeprom);
    if (pendingStarts > 0) pendingStarts--;
  }

  function onSimSnapshot(snapshot: SimulationSnapshot) {
    if (capturing()) {
      if (snapshot.running && !snapshot.paused) recorder!.simClock(snapshot.epoch, snapshot.cycles);
      recorder!.simView(snapshot);
      return;
    }
    if (mode.value === 'watch' && simPosition && pendingStarts === 0 && snapshot.running) {
      simPosition = { epoch: snapshot.epoch, cycles: snapshot.cycles };
    }
  }

  /**
   * Text the simulation printed. Returns true when the serial monitor must not
   * show it: it comes from the simulation computed out of sight.
   */
  function onSimOutput(text: string): boolean {
    if (mode.value === 'recording' || sharing) {
      // Kept even during a pause: the recorder holds it until the recording resumes.
      recorder?.simOutput(text);
      return false;
    }
    if (!simHidden.value) return false;
    followerOut = appendOutput(followerOut, text);
    return true;
  }

  /** The board was reset. Returns true when the serial monitor must be left as it is. */
  function onSimBoardReset(): boolean {
    if (!simHidden.value) return false;
    followerOut = '';
    return true;
  }

  function loop() {
    if (!player) return;
    const now = performance.now();
    player.tick(now);
    if (preparing.value) {
      prepareProgress.value = player.simulationProgress;
      if (player.simulationReady) handOverSimulation();
    }
    if (mode.value === 'watch') {
      simBehind.value = !player.tracked && player.simulationBehind;
      if (player.status === 'playing') {
        voice?.follow(player.time, player.rate);
        stopAtCheckpointOrPreview(lastLoopTime, player.time);
        if (now - lastPositionSave > 5000) savePosition();
      }
    }
    lastLoopTime = player?.time ?? 0;
    frame = requestAnimationFrame(loop);
  }

  /**
   * Playback that crosses an open checkpoint stops on it (spec: the course
   * goes on only after an attempt); playback that reaches the end of a premium
   * preview stops there.
   */
  function stopAtCheckpointOrPreview(from: number, to: number) {
    if (!player || to <= from) return;
    const limit = previewUntil.value;
    const crossed = checkpoints.value.find(cp =>
      cp.t > from && cp.t <= to
      && !passedCheckpoints.value.has(cp.id) && !skippedCheckpoints.value.has(cp.id)
      && (limit === null || cp.t < limit));
    if (crossed) {
      player.pause();
      player.seek(crossed.t);
      lastLoopTime = crossed.t;
      openCheckpoint(crossed);
      return;
    }
    if (limit !== null && to >= limit) {
      player.pause();
      player.seek(limit);
      lastLoopTime = limit;
      previewReached.value = true;
    }
  }

  function openCheckpoint(cp: CourseCheckpoint) {
    activeCheckpoint.value = cp;
    checkpointResult.value = null;
    hintsShown.value = 0;
    savePosition();
  }

  function readPositions(): Record<string, number> {
    try {
      return JSON.parse(localStorage.getItem(POSITIONS_KEY) ?? '{}') as Record<string, number>;
    } catch {
      return {};
    }
  }

  /** Remembers where the viewer is, to resume there next time. */
  function savePosition() {
    if (!player || !opened) return;
    lastPositionSave = performance.now();
    try {
      const key = opened.key;
      // At the end there is nothing to resume: next time starts from the beginning.
      const atEnd = player.time >= player.duration - 1000;
      const positions = Object.fromEntries(Object.entries(readPositions()).filter(([k]) => k !== key));
      if (!atEnd) positions[key] = Math.round(player.time);
      localStorage.setItem(POSITIONS_KEY, JSON.stringify(positions));
    } catch {
      // Storage unavailable: the course simply starts from the beginning next time.
    }
    // A signed-in learner finds the course where they left it, on any device (spec, "Reprise").
    const course = remote();
    if (course && onAccount()) {
      void $fetch<CourseProgress>(`/api/progress/${encodeURIComponent(course.id)}`, {
        method: 'PUT',
        body: { position: Math.round(player.time) },
      }).catch(error => console.error('[Arduino Course] Could not save the progress', error));
    }
  }

  async function openCourse(course: OpenCourse) {
    if (mode.value === 'recording') return;
    if (mode.value !== 'edit') closeCourse();
    workingMontage = clone(w.montage.value);
    w.stopSimulation();
    w.clearSerial();
    w.resetHistory();

    opened = course;
    courseTitle.value = course.title;
    duration.value = course.recording.duration;
    chapters.value = course.recording.chapters.map(chapter => ({ ...chapter }));
    canEditChapters.value = course.local !== null && !course.published;
    isPublished.value = course.published;
    publishedId.value = course.remote?.id ?? null;
    localId.value = course.local?.id ?? null;
    hasVoice.value = course.audio !== null;
    tracked.value = course.recording.format >= 2;
    simSkipped = tracked.value && w.watchOnly();
    preparing.value = false;
    showGestures(null);
    pressedParts.value = new Set();
    simPosition = null;
    pendingStarts = 0;
    followerOut = '';
    shownView = undefined;
    shownSimMs = -1;
    // The buzzers then sound from the recording, not from the simulation computed out of sight.
    w.getRuntime().setSoundSource(tracked.value ? 'course' : 'simulation');

    if (course.audio) {
      voice = new CourseVoice(course.audio, voicePieces(course.recording, course.audio.size));
    }

    course.recording.initial = normalizeInitialState(course.recording.initial);
    checkpoints.value = sanitizeCheckpoints(course.recording.checkpoints, course.recording.duration);
    course.recording.checkpoints = checkpoints.value;
    const progress = course.remote?.progress;
    passedCheckpoints.value = new Set(progress?.passed ?? []);
    skippedCheckpoints.value = new Set(progress?.skipped ?? []);
    activeCheckpoint.value = null;
    checkpointResult.value = null;
    previewUntil.value = course.remote?.previewUntil ?? null;
    previewReached.value = false;

    mode.value = 'watch';
    player = new CoursePlayer(course.recording, host);
    const resumeAt = course.startAt ?? progress?.position ?? readPositions()[course.key];
    if (typeof resumeAt === 'number' && resumeAt > 0 && resumeAt < course.recording.duration - 2000) {
      player.seek(previewUntil.value !== null ? Math.min(resumeAt, previewUntil.value) : resumeAt);
    }
    lastLoopTime = player.time;
    host.changed();
    try {
      attempts.value = await loadAttempts();
    } catch {
      attempts.value = [];
    }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(loop);
  }

  async function openLocalCourse(id: string, startAt?: number) {
    const stored = await getCourse(id);
    if (!stored) {
      w.notify(fr() ? 'Cours introuvable' : 'Course not found', undefined, 'error');
      return;
    }
    await openCourse({
      key: `local:${stored.id}`,
      title: stored.title,
      recording: stored.recording,
      audio: stored.audio,
      local: stored,
      published: false,
      startAt,
    });
  }

  /** Opens a course of the school, by its id, at an instant when given (a resume link). */
  async function openPublishedCourse(courseId: string, startAt?: number): Promise<boolean> {
    try {
      const info = await $fetch<RemoteCourse>(`/api/courses/${encodeURIComponent(courseId)}/player`);
      if (info.workshop === 'design') {
        await router.replace(localePath({ path: '/design', query: { course: courseId, ...(startAt ? { t: startAt } : {}) } }));
        return true;
      }
      if (!info.recording) throw new Error('This course has no recording yet');
      const recording = await $fetch<unknown>(info.recording, { responseType: 'json' });
      if (!isCourseRecording(recording)) throw new Error('Not an Arduino course');
      const audio = info.audio ? await $fetch<Blob>(info.audio, { responseType: 'blob' }) : null;
      await openCourse({
        key: `course:${courseId}`,
        title: info.title,
        recording,
        audio,
        local: null,
        published: true,
        remote: info,
        startAt,
      });
      return true;
    } catch (error) {
      console.error('[Arduino Course] Could not open the published course', error);
      w.notify(
        fr() ? 'Cours indisponible' : 'Course unavailable',
        fr() ? 'Ce cours n’a pas pu être chargé.' : 'This course could not be loaded.',
        'error',
      );
      return false;
    }
  }

  function closeCourse() {
    if (mode.value !== 'watch' && mode.value !== 'try') return;
    flushAttempt();
    if (mode.value === 'watch') savePosition();
    cancelAnimationFrame(frame);
    player?.dispose();
    player = null;
    preparing.value = false;
    w.stopSimulation();
    w.getRuntime().setSoundSource('simulation');
    w.getRuntime().setMuted(false);
    voice?.dispose();
    voice = null;
    opened = null;
    publishedId.value = null;
    localId.value = null;
    simPosition = null;
    showGestures(null);
    pressedParts.value = new Set();
    attempts.value = [];
    chapters.value = [];
    checkpoints.value = [];
    activeCheckpoint.value = null;
    checkpointResult.value = null;
    editingCheckpoint.value = null;
    previewUntil.value = null;
    previewReached.value = false;
    w.editor()?.showSelection(null, null);
    showCompile(null);
    w.clearSerial();
    mode.value = 'edit';
    if (workingMontage) w.montage.value = workingMontage;
    workingMontage = null;
    w.selectedPartIds.value = new Set();
    w.selectedWireIds.value = new Set();
    w.resetHistory();
    void nextTick(() => w.workbench()?.fitToScreen());
  }

  function togglePlay() {
    if (!player || mode.value !== 'watch') return;
    // At a checkpoint the course waits for an attempt (or a skip); past the preview it stays put.
    if (player.status === 'paused' && activeCheckpoint.value && isOpen(activeCheckpoint.value)) return;
    if (previewReached.value && previewUntil.value !== null && player.time >= previewUntil.value - 50) return;
    preparing.value = false;
    if (player.status === 'paused' || player.status === 'ended') player.play(performance.now());
    else player.pause();
    savePosition();
  }

  function seek(t: number) {
    preparing.value = false;
    if (mode.value === 'try') leaveTry();
    const target = previewUntil.value !== null ? Math.min(t, previewUntil.value) : t;
    player?.seek(target);
    lastLoopTime = player?.time ?? target;
    afterJump();
  }

  function skip(direction: 1 | -1) {
    preparing.value = false;
    if (mode.value === 'try') leaveTry();
    player?.skip(direction * SKIP_MS);
    if (player && previewUntil.value !== null && player.time > previewUntil.value) player.seek(previewUntil.value);
    lastLoopTime = player?.time ?? 0;
    afterJump();
  }

  /** A jump leaves the checkpoint: jumping onto it (a click on its mark) opens it again. */
  function afterJump() {
    if (!player) return;
    const at = player.time;
    previewReached.value = previewUntil.value !== null && at >= previewUntil.value;
    const here = checkpoints.value.find(cp => Math.abs(cp.t - at) < 30);
    if (here) openCheckpoint(here);
    else activeCheckpoint.value = null;
  }

  function setRate(value: number) {
    player?.setRate(value);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }

  // --------------------------------------------------------------- Chapters

  async function persistChapters() {
    if (!opened?.local) return;
    opened.recording.chapters = chapters.value
      .map(chapter => ({ t: chapter.t, title: chapter.title, ...(chapter.stale ? { stale: true } : {}) }))
      .sort((a, b) => a.t - b.t);
    chapters.value = opened.recording.chapters.map(chapter => ({ ...chapter }));
    try {
      await putCourse(opened.local);
      await refreshCourses();
    } catch (error) {
      console.error('[Arduino Course] Could not save the chapters', error);
    }
  }

  /** Starts a chapter at the instant shown. The complete state of that instant is kept with it. */
  async function addChapterHere() {
    if (!player || !opened?.local || !canEditChapters.value) return;
    const t = Math.round(player.time);
    if (chapters.value.some(chapter => Math.abs(chapter.t - t) < 500)) return;
    const recording = opened.recording;
    const { state, index } = stateAt(recording, t);
    recording.snapshots.push({ t, i: index, state });
    recording.snapshots.sort((a, b) => a.t - b.t || a.i - b.i);
    chapters.value.push({ t, title: `${fr() ? 'Chapitre' : 'Chapter'} ${chapters.value.length + 1}` });
    await persistChapters();
  }

  async function renameChapter(index: number, title: string) {
    const chapter = chapters.value[index];
    const clean = title.trim().slice(0, 80);
    if (!chapter || !clean || !canEditChapters.value) return;
    chapter.title = clean;
    await persistChapters();
  }

  /** The author looked at a chapter marked "to redo" and keeps it as it is. */
  async function keepChapter(index: number) {
    const chapter = chapters.value[index];
    if (!chapter?.stale || !canEditChapters.value) return;
    delete chapter.stale;
    await persistChapters();
  }

  async function removeChapter(index: number) {
    if (!canEditChapters.value) return;
    chapters.value.splice(index, 1);
    await persistChapters();
  }

  // --------------------------------------------------------- Taking control

  let attemptTimer: ReturnType<typeof setTimeout> | null = null;
  /** The montage as it was handed over: an attempt is kept only once it differs. */
  let attemptBase = '';
  /** The saves on the account, one after the other. */
  let attemptSaves: Promise<void> = Promise.resolve();

  /** Hands the workshop to the viewer, on a copy of the course's state at this instant. */
  function takeControl() {
    if (!player || mode.value !== 'watch') return;
    if (!canTakeControl.value) {
      w.notify(
        fr() ? 'Connectez-vous pour reprendre la main' : 'Sign in to take control',
        fr() ? 'Sans compte, le cours se regarde seulement.' : 'Without an account a course can only be watched.',
        'warning',
      );
      return;
    }
    player.pause();
    savePosition();
    if (!player.currentState.sim || !player.simulationClock || simSkipped) {
      enterTry(player.time, null);
      return;
    }
    // A simulation runs at this instant: the viewer gets it as it is, once it is computed up to here.
    if (player.simulationReady) {
      handOverSimulation();
    } else {
      prepareProgress.value = player.simulationProgress;
      preparing.value = true;
    }
  }

  /** Gives the viewer the course's simulation, still running, in the state of the current instant. */
  function handOverSimulation() {
    if (!player || mode.value !== 'watch') return;
    preparing.value = false;
    const held = player.currentState.sim?.pressed ?? [];
    const hidden = simHidden.value;
    const at = player.time;
    player.handOverSimulation();
    simPosition = null;
    enterTry(at, null, true);
    // What the program has really printed up to this instant, to the last character.
    if (hidden) w.setSerial(followerOut);
    const runtime = w.getRuntime();
    runtime.goLive();
    // The instructor's finger is not the viewer's: the buttons that were held are released.
    for (const id of held) runtime.setButtonPressed(id, false);
  }

  /** The viewer does not wait for the simulation: they get the montage and the program, and launch it themselves. */
  function takeControlNow() {
    if (!player || !preparing.value || mode.value !== 'watch') return;
    preparing.value = false;
    enterTry(player.time, null);
  }

  function cancelTakeControl() {
    preparing.value = false;
  }

  function enterTry(at: number, montage: ArduinoMontage | null, keepSimulation = false) {
    if (!player) return;
    // The copy is the viewer's from here on. Unless they take the course's simulation over, it stops with the course.
    if (!keepSimulation) player.releaseSimulation();
    w.getRuntime().setSoundSource('simulation');
    w.getRuntime().setMuted(false);
    tryAt.value = Math.round(at);
    if (montage) w.montage.value = clone(montage);
    attemptBase = JSON.stringify(montage ?? w.montage.value);
    showGestures(null);
    pressedParts.value = new Set();
    w.editor()?.showSelection(null, null);
    w.selectedPartIds.value = new Set();
    w.selectedWireIds.value = new Set();
    w.resetHistory();
    mode.value = 'try';
  }

  function flushAttempt() {
    if (attemptTimer) clearTimeout(attemptTimer);
    attemptTimer = null;
    if (mode.value !== 'try' || !opened) return;
    const montage = JSON.stringify(w.montage.value);
    if (montage === attemptBase) return;
    attemptBase = montage;
    const key = attemptsKey();
    const attempt: StoredAttempt = {
      id: attemptId(key, tryAt.value),
      courseKey: key,
      t: tryAt.value,
      savedAt: Date.now(),
      montage: JSON.parse(montage) as ArduinoMontage,
    };
    // One attempt per instant. Its id is not enough to find it: the server replaces it by its own.
    attempts.value = [...attempts.value.filter(other => other.t !== attempt.t), attempt].sort((a, b) => a.t - b.t);
    const course = remote();
    if (course && onAccount()) {
      // On the account: rattached to the course, the account and the instant (spec, "Essais").
      // One at a time: two saves of the same instant sent together would create two attempts.
      attemptSaves = attemptSaves.then(() => $fetch<{ id: string }>(`/api/courses/${encodeURIComponent(course.id)}/attempts`, {
        method: 'POST',
        body: { at: attempt.t, montage: attempt.montage },
      })).then((saved) => {
        attempts.value = attempts.value.map(other => (other.courseKey === key && other.t === attempt.t ? { ...other, id: saved.id } : other));
      }).catch(error => console.error('[Arduino Course] Could not save the attempt', error));
      return;
    }
    void putAttempt(attempt).catch(error => console.error('[Arduino Course] Could not save the attempt', error));
  }

  /** The attempts of the open course: from the account for a course of the school, else from this browser. */
  async function loadAttempts(): Promise<StoredAttempt[]> {
    const course = remote();
    if (course && onAccount()) {
      const list = await $fetch<Array<{ id: string; at: number; montage: ArduinoMontage; updated: string }>>(
        `/api/courses/${encodeURIComponent(course.id)}/attempts`,
      );
      return list.map(item => ({
        id: item.id,
        courseKey: attemptsKey(),
        t: item.at,
        savedAt: Date.parse(item.updated) || Date.now(),
        montage: item.montage,
      }));
    }
    return listAttempts(attemptsKey());
  }

  watch(w.montage, () => {
    if (mode.value !== 'try') return;
    if (attemptTimer) clearTimeout(attemptTimer);
    attemptTimer = setTimeout(flushAttempt, ATTEMPT_SAVE_DELAY_MS);
  }, { deep: true });

  /** Leaves the viewer's copy (it is kept) and puts the workshop back on the course. */
  function leaveTry() {
    if (mode.value !== 'try') return;
    flushAttempt();
    w.stopSimulation();
    w.clearSerial();
    w.getRuntime().setSoundSource(tracked.value ? 'course' : 'simulation');
    mode.value = 'watch';
  }

  /** Back to the course: the workshop takes the course's state again and playback goes on. */
  function returnToCourse() {
    if (mode.value !== 'try' || !player) return;
    leaveTry();
    player.seek(tryAt.value);
    player.play(performance.now());
  }

  /** Reopens an attempt: the course goes to its instant and the viewer's copy comes back. */
  function openAttempt(id: string) {
    const attempt = attempts.value.find(candidate => candidate.id === id);
    if (!attempt || !player) return;
    if (!canTakeControl.value) return;
    if (mode.value === 'try') leaveTry();
    player.pause();
    player.seek(attempt.t);
    enterTry(attempt.t, attempt.montage);
  }

  async function removeAttempt(id: string) {
    attempts.value = attempts.value.filter(attempt => attempt.id !== id);
    try {
      if (remote() && onAccount()) await $fetch(`/api/attempts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      else await deleteAttempt(id);
    } catch (error) {
      console.error('[Arduino Course] Could not delete the attempt', error);
    }
  }

  // ------------------------------------------------- Checkpoints: learner

  function isOpen(cp: CourseCheckpoint): boolean {
    return !passedCheckpoints.value.has(cp.id) && !skippedCheckpoints.value.has(cp.id);
  }

  async function compileForCheck(code: string) {
    try {
      const res = await $fetch<CompileResponse>('/api/arduino/compile', { method: 'POST', body: { board: 'uno', code } });
      if (res.ok) return { ok: true as const, hex: res.hex };
      const first = res.errors[0];
      return { ok: false as const, firstError: first ? `${fr() ? 'ligne' : 'line'} ${first.line} · ${translateCompileError(first, w.locale.value)}` : '' };
    } catch {
      return { ok: false as const, firstError: fr() ? 'le service de compilation ne répond pas' : 'the compilation service does not answer' };
    }
  }

  /**
   * Checks the learner's work against the active checkpoint: their copy when
   * they took control, otherwise what the workshop shows.
   */
  async function verifyActiveCheckpoint(answers: number[] = []) {
    const cp = activeCheckpoint.value;
    if (!cp || verifying.value) return;
    verifying.value = true;
    try {
      const result = await verifyCheckpoint(cp, clone(w.montage.value), { locale: w.locale.value, compile: compileForCheck, answers });
      checkpointResult.value = result;
      if (result.ok) await recordCheckpoint(cp, 'passed');
    } catch (error) {
      console.error('[Arduino Course] Could not check the checkpoint', error);
      w.notify(fr() ? 'Vérification impossible' : 'Could not check', undefined, 'error');
    } finally {
      verifying.value = false;
    }
  }

  async function recordCheckpoint(cp: CourseCheckpoint, result: 'passed' | 'skipped') {
    if (result === 'passed') {
      passedCheckpoints.value = new Set([...passedCheckpoints.value, cp.id]);
      const skipped = new Set(skippedCheckpoints.value);
      skipped.delete(cp.id);
      skippedCheckpoints.value = skipped;
    } else if (!passedCheckpoints.value.has(cp.id)) {
      skippedCheckpoints.value = new Set([...skippedCheckpoints.value, cp.id]);
    }
    const course = remote();
    if (course && onAccount()) {
      try {
        await $fetch(`/api/progress/${encodeURIComponent(course.id)}/checkpoint`, { method: 'POST', body: { id: cp.id, result } });
      } catch (error) {
        console.error('[Arduino Course] Could not save the checkpoint', error);
      }
    }
  }

  function showNextHint() {
    const cp = activeCheckpoint.value;
    if (cp && hintsShown.value < cp.hints.length) hintsShown.value++;
  }

  /** Skipping is always allowed: the rest of the course shows the solution, and the checkpoint does not count. */
  async function skipActiveCheckpoint() {
    const cp = activeCheckpoint.value;
    if (!cp) return;
    await recordCheckpoint(cp, 'skipped');
    continueAfterCheckpoint();
  }

  /** Back to the course after a checkpoint: from the learner's copy when they took control. */
  function continueAfterCheckpoint() {
    const cp = activeCheckpoint.value;
    if (cp && isOpen(cp)) return;
    activeCheckpoint.value = null;
    checkpointResult.value = null;
    if (mode.value === 'try') {
      returnToCourse();
      return;
    }
    if (player && mode.value === 'watch') {
      player.play(performance.now());
      savePosition();
    }
  }

  // ------------------------------------------------- Checkpoints: author

  async function persistCheckpoints() {
    if (!opened?.local) return;
    opened.recording.checkpoints = [...checkpoints.value].sort((a, b) => a.t - b.t);
    checkpoints.value = opened.recording.checkpoints;
    try {
      await putCourse(opened.local);
      await refreshCourses();
    } catch (error) {
      console.error('[Arduino Course] Could not save the checkpoints', error);
    }
  }

  /** Pins a new checkpoint at the instant shown and opens its editor. */
  async function addCheckpointHere() {
    if (!player || !opened?.local || !canEditChapters.value) return;
    const t = Math.round(player.time);
    if (checkpoints.value.some(cp => Math.abs(cp.t - t) < 500)) return;
    // The complete state of that instant is kept, as for a chapter, so that a jump there is immediate.
    const recording = opened.recording;
    if (!recording.snapshots.some(snapshot => snapshot.t === t)) {
      const { state, index } = stateAt(recording, t);
      recording.snapshots.push({ t, i: index, state });
      recording.snapshots.sort((a, b) => a.t - b.t || a.i - b.i);
    }
    const cp = newCheckpoint(t, `${fr() ? 'Point de contrôle' : 'Checkpoint'} ${checkpoints.value.length + 1}`);
    checkpoints.value = [...checkpoints.value, cp];
    await persistCheckpoints();
    editingCheckpoint.value = cp;
  }

  function editCheckpoint(id: string) {
    editingCheckpoint.value = checkpoints.value.find(cp => cp.id === id) ?? null;
  }

  async function saveCheckpoint(updated: CourseCheckpoint) {
    if (!canEditChapters.value) return;
    checkpoints.value = checkpoints.value.map(cp => (cp.id === updated.id ? clone(updated) : cp));
    editingCheckpoint.value = null;
    await persistCheckpoints();
  }

  async function removeCheckpoint(id: string) {
    if (!canEditChapters.value) return;
    checkpoints.value = checkpoints.value.filter(cp => cp.id !== id);
    if (activeCheckpoint.value?.id === id) activeCheckpoint.value = null;
    editingCheckpoint.value = null;
    await persistCheckpoints();
  }

  // -------------------------------------------------- Managing saved courses

  async function renameCourse(id: string, title: string) {
    const stored = await getCourse(id);
    const clean = title.trim().slice(0, 80);
    if (!stored || !clean) return;
    stored.title = clean;
    await putCourse(stored);
    await refreshCourses();
  }

  async function removeCourse(id: string) {
    if (opened?.local?.id === id) closeCourse();
    await deleteCourse(id);
    await refreshCourses();
  }

  async function exportCourse(id: string) {
    const stored = await getCourse(id);
    if (!stored) return;
    const blob = await courseToFile(stored);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${stored.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'cours'}.room-course.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importCourse(file: File) {
    try {
      const course = await courseFromFile(file, file.name.replace(/\.room-course\.json$|\.json$/i, ''));
      await putCourse(course);
      await refreshCourses();
      await openLocalCourse(course.id);
    } catch (error) {
      console.error('[Arduino Course] Could not import the file', error);
      w.notify(
        fr() ? 'Fichier illisible' : 'Unreadable file',
        fr() ? 'Ce fichier n’est pas un cours rOOm pour l’atelier Arduino.' : 'This file is not a rOOm course for the Arduino workshop.',
        'error',
      );
    }
  }

  /** Progress of the upload in progress, 0 to 1, or null. */
  const uploadProgress = ref<number | null>(null);

  /**
   * Sends a course of this browser to a course of the school: the recording,
   * then the voice, in pieces with resume. The copy in this browser is kept
   * whatever happens (spec: it stays on the computer until the server confirmed).
   */
  async function publishCourse(id: string, courseId: string): Promise<boolean> {
    const stored = await getCourse(id);
    if (!stored) return false;
    if (stored.audio && stored.recording.voice) {
      // A chapter recorded again before the workshop took the old voice out of the file.
      const voice = await tidyVoice(stored.audio, stored.recording.voice);
      stored.audio = voice.audio;
      stored.recording = { ...stored.recording, voice: voice.pieces };
    }
    const recordingBlob = new Blob([JSON.stringify(stored.recording)], { type: 'application/json' });
    const total = recordingBlob.size + (stored.audio?.size ?? 0);
    uploadProgress.value = 0;
    try {
      await uploadCourseFile(courseId, 'recording', recordingBlob, 'course.json', (p) => {
        uploadProgress.value = total > 0 ? p.sent / total : 1;
      });
      if (stored.audio) {
        const type = (stored.audio.type || 'audio/webm').split(';')[0]!;
        await uploadCourseFile(courseId, 'audio', stored.audio, `voice.${type.includes('ogg') ? 'ogg' : 'webm'}`, (p) => {
          uploadProgress.value = total > 0 ? (recordingBlob.size + p.sent) / total : 1;
        });
      }
      stored.remote = { courseId, contentId: courseId, publishedAt: Date.now() };
      await putCourse(stored);
      await refreshCourses();
      return true;
    } catch (error) {
      console.error('[Arduino Course] Could not publish the course', error);
      return false;
    } finally {
      uploadProgress.value = null;
    }
  }

  // ------------------------------------------------------------------- Live

  const live = useArduinoLive(w, {
    mode,
    recPaused,
    peers,
    recorder: () => recorder,
    attachRecorder: (next) => {
      recorder = next;
      sharing = next !== null;
    },
    stream: () => mediaStream,
    capture,
    startRecording,
    finishRecording: () => finishRecording(),
    setPrograms: (programs) => { livePrograms = programs; },
    showState: state => host.showState(state),
    showEvent: (event, state) => host.showEvent(event, state),
    showGestures,
    drawSim,
    openView: () => {
      if (mode.value !== 'edit') closeCourse();
      workingMontage = clone(w.montage.value);
      w.stopSimulation();
      w.clearSerial();
      w.resetHistory();
      tracked.value = false;
      shownView = undefined;
      shownSimMs = -1;
      mode.value = 'watch';
    },
    closeView: () => {
      // From a copy or from the live itself, the way out is the same as from a course.
      if (mode.value === 'edit') mode.value = 'watch';
      closeCourse();
    },
  });
  /** The montage the visitor had before the live: the one they may share when asked. */
  const ownMontage = () => (live.stance.value === 'try' ? w.montage.value : live.copy.value ?? workingMontage ?? w.montage.value);
  /** Someone else's gestures are on screen. */
  const withOthers = computed(() => mode.value === 'watch' || (live.role.value === 'guest' && live.stance.value !== 'try'));

  // ---------------------------------------------------------------- Lifecycle

  function onVisibilityChange() {
    // A hidden tab stops drawing: the course waits rather than play out of sight.
    if (document.hidden && player && mode.value === 'watch' && player.status !== 'paused') {
      player.pause();
      savePosition();
    }
  }

  /** The window changed size, or the phone was turned: the area the course shows is fitted again. */
  function onResize() {
    requestAnimationFrame(() => {
      const view = mode.value === 'watch' ? player?.currentState.ui.view : null;
      if (view) w.workbench()?.setView(view);
    });
  }

  onMounted(() => {
    void refreshCourses();
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibilityChange);
  });

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('resize', onResize);
    live.dispose();
    if (mode.value === 'watch' || mode.value === 'try') closeCourse();
    if (recTimer) clearInterval(recTimer);
    mediaStream?.getTracks().forEach(track => track.stop());
    cancelAnimationFrame(frame);
  });

  return {
    mode,
    // Saved courses
    courses,
    refreshCourses,
    openLocalCourse,
    openPublishedCourse,
    renameCourse,
    removeCourse,
    exportCourse,
    importCourse,
    publishCourse,
    // Recording
    recTime,
    recPaused,
    recHasVoice,
    recChapters,
    pending,
    retake,
    retakeReady,
    recordChapterAgain,
    cancelRetake,
    saveRetake,
    startRecording,
    pauseRecording,
    resumeRecording,
    addRecordingChapter,
    finishRecording,
    savePending,
    discardPending,
    onPointer,
    onClick,
    onDraft,
    onIntent,
    onViewChange,
    onCodeSelection,
    onCodeTopLine,
    onSerialCleared,
    onCompileFailed,
    onSimStarted,
    onSimStopped,
    onSimAction,
    onSimEeprom,
    onSimSnapshot,
    onSimOutput,
    onSimBoardReset,
    // Playback
    courseTitle,
    publishedId,
    localId,
    time,
    duration,
    status,
    rate,
    simBehind,
    simHidden,
    chapters,
    canEditChapters,
    canRetake,
    hasVoice,
    ghostPointer,
    ghostDraft,
    ghostClick,
    ghostIntent,
    pressedParts,
    togglePlay,
    seek,
    skip,
    setRate,
    toggleFullscreen,
    closeCourse,
    addChapterHere,
    renameChapter,
    removeChapter,
    keepChapter,
    // Taking control
    tryAt,
    attempts,
    canTakeControl,
    preparing,
    prepareProgress,
    takeControl,
    takeControlNow,
    cancelTakeControl,
    returnToCourse,
    openAttempt,
    removeAttempt,
    // Checkpoints
    checkpoints,
    checkpointMarkers,
    activeCheckpoint,
    checkpointResult,
    verifying,
    hintsShown,
    editingCheckpoint,
    verifyActiveCheckpoint,
    showNextHint,
    skipActiveCheckpoint,
    continueAfterCheckpoint,
    addCheckpointHere,
    editCheckpoint,
    saveCheckpoint,
    removeCheckpoint,
    // Premium preview and upload
    previewUntil,
    previewReached,
    uploadProgress,
    // Live
    live,
    peers,
    withOthers,
    ownMontage,
  };
}
