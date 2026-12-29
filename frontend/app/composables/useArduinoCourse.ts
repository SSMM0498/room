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
import type { Slide } from '~/lib/slides/format';
import type { SlideDeck } from './useSlideDeck';
import { CoursePlayer, type PlayerHost, type PlayerStatus, SKIP_MS } from '~/lib/arduino/course/player';
import { cleanDesk, DEFAULT_DESK, DESK_AT_REST } from '~/lib/arduino/course/desk';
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
  labelCourse,
  updateCourse,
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
import { VoiceDownload } from '~/lib/arduino/course/voice-download';
import { tidyVoice } from '~/lib/arduino/course/voice-trim';
import { uploadCourseFile } from '~/lib/arduino/course/upload';
import { CourseVoice } from '~/lib/arduino/course/voice';
import { CourseChangedError } from '~/lib/arduino/course/changes';
import { voiceUntil, type DraftRecording } from '~/lib/arduino/course/drafts';
import { voiceFormat, voiceRecorder, watchSilence } from '~/lib/arduino/course/microphone';
import { matchesPattern } from '~/lib/arduino/course/pattern';
import { leaveCourse, takeLeftCourse } from '~/lib/arduino/course/reopen';
import { isRefused, keepResult, resultSent, unsentResults } from '~/lib/arduino/course/unsent';
import type { LiveOp } from '~/lib/arduino/live/protocol';
import { useArduinoLive } from './useArduinoLive';
import { useRecordingDraft } from './useRecordingDraft';
import { useUnsentWork } from './useUnsentWork';
import type { NextCourse, CourseProgress, CourseSuggestion } from '#shared/types/school';
import type {
  CircuitPatch,
  CourseChapter,
  CourseCompileState,
  CourseDesk,
  CourseDraft,
  CourseEvent,
  CoursePeer,
  CourseProgram,
  CourseRecording,
  CourseState,
  CourseTab,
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
  /** How the panels are set: the page and its panels follow it, and change it. */
  desk: CourseDesk;
  /** The slides of the author. */
  deck: SlideDeck;
  selectedPartIds: Ref<Set<string>>;
  selectedWireIds: Ref<Set<string>>;
  bottomTab: Ref<CourseTab>;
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
  audio: Blob | VoiceDownload | null;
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
  /** A learning path that holds the course: its end leads back there. */
  path: { slug: string; title: string } | null;
  /** The course is shown in this path only. */
  exclusive: boolean;
  /** The course that follows in the path; without a path, others of the same theme. */
  next?: NextCourse | null;
  suggestions?: CourseSuggestion[];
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
/** Two chapters closer than this are a double click. */
const MIN_CHAPTER_MS = 500;
const CYCLES_PER_MILLI = 16_000;

/** How long a click and the name of an action stay on screen. */
const CLICK_SHOWN_MS = 500;
const INTENT_SHOWN_MS = 1800;

export function useArduinoCourse(w: CourseWorkshop) {
  const mode = ref<CourseMode>('edit');
  const authUser = useAuthUser();
  const router = useRouter();
  const localePath = useLocalePath();
  const { launched } = useCourseLaunch();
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

  /** The slides of the course or of the live on screen, by id. */
  const slides = shallowRef<Record<string, Slide>>({});
  const slideOf = (id: string) => slides.value[id] ?? w.deck.slides.value.find(slide => slide.id === id);

  // ----------------------------------------------------------- Recording

  let recorder: CourseRecorder | null = null;
  let media: MediaRecorder | null = null;
  let mediaStream: MediaStream | null = null;
  let mediaChunks: Blob[] = [];
  /** Resolved once the voice recorder has stopped, on its own or not, with all its sound. */
  let mediaStopped: Promise<void> = Promise.resolve();
  /** Instant of the recording the microphone went away at, or null. */
  let voiceLostAt: number | null = null;
  /** The last request to record: an earlier one, still waiting for the microphone, is given up. */
  let startRequest = 0;
  let askingMicrophone = false;
  let finishing = false;
  /** The finished recording is being written: a second click must not write it twice. */
  let keeping = false;
  let recTimer: ReturnType<typeof setInterval> | null = null;
  let simPausedByRecording = false;

  const recTime = ref(0);
  const recPaused = ref(false);
  const recHasVoice = ref(false);
  const recChapters = ref<CourseChapter[]>([]);
  /** A finished recording waiting for its title: the page shows the save dialog. */
  const pending = shallowRef<{ recording: CourseRecording; audio: Blob | null; retake: ChapterRetake | null; live?: boolean } | null>(null);
  /** The chapter being recorded again, or null when a whole course is recorded. */
  const retake = ref<ChapterRetake | null>(null);
  /** The workshop is ready for the new take, and the instructor has not started it yet. */
  const retakeReady = ref(false);
  /** The montage the author was working on before recording a chapter again. */
  let montageBeforeRetake: ArduinoMontage | null = null;
  let deskBeforeRetake: CourseDesk | null = null;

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
    w.notify('Recorder: part of the circuit is not recorded', gaps, 'error');
  }

  /** Asked before the microphone: a voice in another format could not be published. */
  function canRecordVoice(): boolean {
    if (voiceFormat()) return true;
    w.notify(
      fr() ? 'Voix impossible avec ce navigateur' : 'No voice with this browser',
      fr()
        ? 'Il ne sait pas l’enregistrer dans un format accepté par le site. Mettez-le à jour, essayez Chrome ou Firefox, ou enregistrez sans la voix.'
        : 'It cannot record it in a format the site accepts. Update it, try Chrome or Firefox, or record without the voice.',
      'error',
    );
    return false;
  }

  async function startRecording(withVoice: boolean) {
    if (mode.value !== 'edit' || pending.value || (retake.value && (recorder || askingMicrophone))) return;
    if (withVoice && !canRecordVoice()) return;
    const request = ++startRequest;
    askingMicrophone = withVoice;
    w.stopSimulation();

    let stream: MediaStream | null = null;
    if (withVoice) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch {
        if (request !== startRequest) return;
        w.notify(
          fr() ? 'Micro indisponible' : 'Microphone unavailable',
          fr()
            ? 'Autorisez le micro pour ce site, ou enregistrez sans la voix.'
            : 'Allow the microphone for this site, or record without the voice.',
          'error',
        );
        return;
      } finally {
        if (request === startRequest) askingMicrophone = false;
      }
      // The permission can take long: meanwhile a course was opened, or another recording started.
      if (request !== startRequest || mode.value !== 'edit' || pending.value) {
        stream.getTracks().forEach(track => track.stop());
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
      slide: slideOf,
      ui: {
        tab: w.bottomTab.value,
        parts: Array.from(w.selectedPartIds.value),
        wires: Array.from(w.selectedWireIds.value),
        view: view && { cx: Math.round(view.cx), cy: Math.round(view.cy), w: Math.round(view.w), h: Math.round(view.h) },
        sel: code ? [code.anchor, code.head] : null,
        top: code?.top ?? 1,
        desk: clone(w.desk),
      },
    });

    mediaChunks = [];
    mediaStream = stream;
    if (stream) {
      media = voiceRecorder(stream);
      const current = media;
      current.ondataavailable = (event) => {
        if (event.data.size === 0) return;
        mediaChunks.push(event.data);
        draftCopy.sound(event.data, voiceLostAt ?? recorder?.time ?? 0);
      };
      mediaStopped = new Promise((resolve) => {
        current.onstop = () => {
          if (current === media) loseVoice();
          resolve();
        };
      });
      // Unplugged, or taken back by the system or the browser.
      for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => { if (current === media) loseVoice(); });
      current.start(1000);
      watchSilence(stream, () => recPaused.value, () => {
        if (mode.value !== 'recording' || current !== media || voiceLostAt !== null) return;
        w.notify(
          fr() ? 'On ne vous entend pas' : 'You cannot be heard',
          fr()
            ? 'Rien n’arrive du micro : vérifiez qu’il n’est pas coupé. L’enregistrement continue.'
            : 'Nothing comes from the microphone: check that it is not muted. The recording goes on.',
          'warning',
        );
      });
    }
    recorder.start();
    const recorderNow = recorder;
    draftCopy.begin(() => recorderNow.soFar as unknown as DraftRecording, {
      soundType: stream ? media?.mimeType || 'audio/webm' : '',
      retake: retake.value,
      live: () => live.role.value === 'host',
    });
    recorder.setDraft(draft);
    lastGapCheck = 0;
    knownGaps = '';

    voiceLostAt = null;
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
      draftCopy.tick();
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
    // Those of the course are at hand, to show them again.
    await w.deck.bring(Object.values(local.recording.slides ?? {}));
    closeCourse();
    montageBeforeRetake = clone(w.montage.value);
    deskBeforeRetake = clone(w.desk);
    retake.value = { courseId: local.id, index, title: chapter.title, length: end - start, start, hadSimulation: state.sim !== null };

    w.montage.value = clone(state.montage);
    w.bottomTab.value = state.ui.tab;
    w.setSerial(state.out ?? '');
    showDesk(state.ui.desk);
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
    if (deskBeforeRetake) Object.assign(w.desk, deskBeforeRetake);
    deskBeforeRetake = null;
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
    if (!waiting?.retake || keeping) return false;
    keeping = true;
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
      await updateCourse({ ...stored, recording, audio: voice?.audio ?? null });
      pending.value = null;
      draftCopy.drop();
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
    } finally {
      keeping = false;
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
    recorder.setDesk(w.desk);
    if (simPausedByRecording) w.getRuntime().resume();
    simPausedByRecording = false;
    recPaused.value = false;
    retakeReady.value = false;
  }

  function addRecordingChapter() {
    if (!capturing() || retake.value) return;
    const previous = recorder!.chapterList.at(-1);
    if (previous && recorder!.time - previous.t < MIN_CHAPTER_MS) return;
    capture();
    const number = recorder!.chapterList.length + 1;
    recorder!.addChapter(`${fr() ? 'Chapitre' : 'Chapter'} ${number}`);
    recChapters.value = recorder!.chapterList.map(chapter => ({ ...chapter }));
  }

  /** The microphone is gone in the middle of the recording: what was said is kept, and the author decides what follows. */
  function loseVoice() {
    if (mode.value !== 'recording' || !recorder || voiceLostAt !== null) return;
    voiceLostAt = recorder.time;
    recHasVoice.value = false;
    // A live goes on: people are watching.
    const paused = live.role.value === null;
    if (paused) pauseRecording();
    w.notify(
      fr() ? 'Le micro ne répond plus' : 'The microphone is gone',
      paused
        ? (fr()
            ? 'L’enregistrement est en pause et votre voix est gardée jusqu’ici. Terminez, ou reprenez sans la voix.'
            : 'The recording is paused and your voice is kept up to here. Finish, or resume without the voice.')
        : (fr() ? 'La suite est enregistrée sans votre voix.' : 'The rest is recorded without your voice.'),
      'error',
    );
  }

  async function stopMedia(): Promise<Blob | null> {
    const current = media;
    if (!current) return null;
    // From here on its end is expected.
    media = null;
    // It may have stopped by itself (microphone unplugged): asking again would never answer.
    if (current.state !== 'inactive') current.stop();
    await mediaStopped;
    return mediaChunks.length > 0 ? new Blob(mediaChunks, { type: current.mimeType || 'audio/webm' }) : null;
  }

  /** Ends the recording. It then waits in `pending` for a title, or to be discarded. */
  async function finishRecording(cancelled = false) {
    // Twice in a row (a double click): the second would find the voice already taken.
    if (mode.value !== 'recording' || !recorder || finishing) return;
    finishing = true;
    if (recPaused.value) resumeRecording();
    live.beforeFinish();
    checkForGaps();
    capture();
    w.stopSimulation();
    const recording = recorder.finish();
    if (recTimer) clearInterval(recTimer);
    recTimer = null;
    const audio = await stopMedia();
    if (audio && voiceLostAt !== null) recording.voice = voiceUntil(audio, voiceLostAt);
    await draftCopy.finish();
    mediaStream?.getTracks().forEach(track => track.stop());
    mediaStream = null;
    recorder = null;
    finishing = false;
    mode.value = 'edit';

    const redone = retake.value;
    const tooShort = recording.duration < MIN_RECORDING_MS;
    if (tooShort && !cancelled) w.notify(fr() ? 'Enregistrement trop court' : 'Recording too short', undefined, 'warning');
    if (tooShort || cancelled) draftCopy.drop();
    // The course shows again behind the dialog, still unchanged.
    if (redone) await leaveRetake();
    if (!tooShort && !cancelled) pending.value = { recording, audio, retake: redone };
  }

  /** Keeps the finished recording in this browser and opens it, for the author to review. Returns its id, or null when it could not be kept. */
  async function savePending(title: string, chapterTitles: string[]): Promise<string | null> {
    const waiting = pending.value;
    if (!waiting || keeping) return null;
    keeping = true;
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
      ...(live.ended.value || waiting.live ? { live: true } : {}),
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
    } finally {
      keeping = false;
    }
    pending.value = null;
    draftCopy.drop();
    live.ended.value = null;
    await refreshCourses();
    await openLocalCourse(course.id);
    return course.id;
  }

  /** The recording, written in this browser as it is made and offered again if the page goes away. */
  const draftCopy = useRecordingDraft({
    workshop: 'arduino',
    atRisk: () => mode.value === 'recording' || pending.value !== null,
    free: () => mode.value === 'edit' && !pending.value && !askingMicrophone,
    offer: (draft) => {
      pending.value = {
        recording: draft.recording as unknown as CourseRecording,
        audio: draft.audio,
        retake: draft.retake as ChapterRetake | null,
        live: draft.live,
      };
    },
    wrapUp: async () => {
      capture();
      recorder?.pause();
      await stopMedia();
    },
    fr,
    notify: w.notify,
  });

  function discardPending() {
    pending.value = null;
    draftCopy.drop();
    live.ended.value = null;
  }

  // What the page reports while a recording is on.

  watch(w.montage, capture, { deep: true });
  watch([w.selectedPartIds, w.selectedWireIds], () => {
    if (!capturing()) return;
    capture();
    recorder!.setSelection(Array.from(w.selectedPartIds.value), Array.from(w.selectedWireIds.value));
  });
  watch(w.desk, () => {
    if (capturing()) recorder!.setDesk(w.desk);
  }, { deep: true });
  // The viewer takes over: not in the middle of a gesture of the instructor's.
  watch(mode, (now) => { if (now === 'try') Object.assign(w.desk, DESK_AT_REST); }, { flush: 'sync' });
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
    recorder!.simStarted({ hex: result.hex, flash: result.flash, ram: result.ram, ...(result.debug ? { debug: result.debug } : {}) }, result.warnings);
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
  /** Their panels and the place they were at in the program, given back with it. */
  let ownDesk: { desk: CourseDesk; top: number } | null = null;

  function putOwnDeskAside() {
    ownDesk = { desk: clone({ ...w.desk, ...DESK_AT_REST, tray: false, slide: null, slideVars: {} }), top: w.editor()?.getViewState()?.top ?? 1 };
  }

  /** The panels as the instructor had them; what the recording does not say is as in a new workshop. */
  function showDesk(desk: CourseState['ui']['desk']) {
    // An older recording says nothing of the letters: the viewer's own size is as good.
    Object.assign(w.desk, { ...clone(DEFAULT_DESK), font: ownDesk?.desk.font ?? w.desk.font, ...cleanDesk(desk) });
  }
  /** Where the replayed simulation is; null when it is stopped. */
  let simPosition: { epoch: number; cycles: number; gestures?: number } | null = null;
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
  /** The course is held until the voice of this instant arrives. */
  const voiceLoading = ref(false);
  let failureTold = false;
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
  /** Its panel is put away in a small island. It comes back each time the course waits for the exercise. */
  const checkpointFolded = ref(false);
  const checkpointResult = ref<CheckpointResult | null>(null);
  const verifying = ref(false);
  let checkRun = 0;
  /** Hints of the active checkpoint shown so far, from the vaguest. */
  const hintsShown = ref(0);
  /** The checkpoint whose editor is open (author of a course in this browser). */
  const editingCheckpoint = ref<CourseCheckpoint | null>(null);
  /** End of the free part of a premium course, and whether playback reached it. */
  const previewUntil = ref<number | null>(null);
  const previewReached = ref(false);
  /** The path the open course is kept for: it is named before the course, at the top. */
  const onlyPath = ref<{ slug: string; title: string } | null>(null);
  let lastLoopTime = 0;

  const checkpointMarkers = computed(() => checkpoints.value.map(cp => ({
    id: cp.id,
    t: cp.t,
    title: cp.title,
    state: passedCheckpoints.value.has(cp.id) ? 'passed' as const : skippedCheckpoints.value.has(cp.id) ? 'skipped' as const : 'open' as const,
  })));

  const remote = (): RemoteCourse | null => opened?.remote ?? null;
  const onAccount = (): boolean => !!opened?.remote?.signedIn && !!authUser.value;

  // ------------------------------------------------------------ End of course

  /** What the end of a published course says: completed, or the exercises left. Null anywhere else. */
  const courseEnd = computed(() => {
    if (mode.value !== 'watch' || !publishedId.value || activeCheckpoint.value || previewUntil.value !== null) return null;
    if (duration.value <= 0 || time.value < duration.value - 50 || status.value === 'playing') return null;
    const left = checkpointMarkers.value.filter(marker => marker.state !== 'passed');
    return { left: remote()?.progress?.completed ? [] : left, path: remote()?.path ?? null, next: remote()?.next ?? null, suggestions: remote()?.suggestions ?? [], signedIn: onAccount() };
  });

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
          trace: undefined,
          vars: undefined,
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
      ...(view?.trace ? { trace: view.trace, vars: view.vars ?? {} } : {}),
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
      showDesk(state.ui.desk);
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
        case 'ui:desk':
          Object.assign(w.desk, cleanDesk(event.p));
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
          showIntent('serial-cleared');
          break;
        case 'compile':
          showCompile(state.compile);
          if (event.p?.ok === false) showIntent('compile-failed');
          break;
        case 'sim:start':
        case 'sim:reset':
          showIntent(event.a === 'sim:start' ? 'started' : 'board-reset');
          if (tracked.value) w.clearSerial();
          pressedParts.value = new Set(state.sim?.pressed ?? []);
          break;
        case 'sim:serial':
          showIntent('serial-sent');
          break;
        case 'sim:stop':
          showIntent('stopped');
          pressedParts.value = new Set();
          break;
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
      }, program.debug);
    },

    simStop() {
      simPosition = null;
      if (!simSkipped) w.stopSimulation();
    },

    simTarget(epoch, cycles, gestures) {
      if (simSkipped) return;
      w.getRuntime().setTarget(epoch, cycles, gestures);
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
    audioReady(atMs) {
      return voice?.ready(atMs) ?? true;
    },

    failed(error) {
      console.error('[Arduino Course] An event could not be shown', error);
      // Told once per course: the same event fails for everyone who watches it.
      if (!failureTold) reportError(error);
      failureTold = true;
    },

    changed() {
      if (!player) return;
      time.value = player.time;
      status.value = player.status;
      voiceLoading.value = player.status === 'waiting' && player.voiceMissing;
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
      if (snapshot.running && !snapshot.paused) recorder!.simClock(snapshot.epoch, snapshot.cycles, snapshot.trace?.held);
      recorder!.simView(snapshot);
      return;
    }
    if (mode.value === 'watch' && simPosition && pendingStarts === 0 && snapshot.running) {
      simPosition = { epoch: snapshot.epoch, cycles: snapshot.cycles, gestures: snapshot.gestures };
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
    // First: whatever happens below, the course goes on.
    frame = requestAnimationFrame(loop);
    const now = performance.now();
    const wasPlaying = player.status === 'playing';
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
      } else if (wasPlaying && player.status === 'ended') {
        // An exercise can be the last thing of a course.
        stopAtCheckpointOrPreview(lastLoopTime, player.time);
        // The end counts at once: the learner may leave from here.
        savePosition();
      }
    }
    lastLoopTime = player?.time ?? 0;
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

  /** The checkpoint of the instant shown, when the learner has neither passed nor skipped it. */
  function checkpointHere(): CourseCheckpoint | null {
    if (!player) return null;
    const at = player.time;
    const limit = previewUntil.value;
    return checkpoints.value.find(cp => Math.abs(cp.t - at) < 30 && isOpen(cp) && (limit === null || cp.t < limit)) ?? null;
  }

  /** Stops at the open checkpoint of this instant, if any. Playback only sees those it crosses: starting on one would miss it. */
  function holdAtCheckpoint(): boolean {
    const here = checkpointHere();
    if (!here || !player) return false;
    player.pause();
    player.seek(here.t);
    lastLoopTime = here.t;
    if (activeCheckpoint.value?.id !== here.id) openCheckpoint(here);
    checkpointFolded.value = false;
    return true;
  }

  /** Playback goes on, unless an exercise waits here. At the end it only starts again when asked to. */
  function playOn(again = false) {
    if (!player || holdAtCheckpoint()) return;
    if (player.time >= player.duration) {
      if (!again) return;
      player.seek(0);
      lastLoopTime = 0;
      if (holdAtCheckpoint()) return;
    }
    player.play(performance.now());
  }

  function openCheckpoint(cp: CourseCheckpoint) {
    activeCheckpoint.value = cp;
    checkpointFolded.value = false;
    checkpointResult.value = null;
    hintsShown.value = 0;
    // A check still running is for another exercise, or an earlier visit of this one.
    checkRun++;
    verifying.value = false;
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
    putOwnDeskAside();
    w.stopSimulation();
    w.clearSerial();
    w.resetHistory();

    opened = course;
    slides.value = course.recording.slides ?? {};
    courseTitle.value = course.title;
    duration.value = course.recording.duration;
    chapters.value = course.recording.chapters.map(chapter => ({ ...chapter }));
    canEditChapters.value = course.local !== null && !course.published;
    isPublished.value = course.published;
    publishedId.value = course.remote?.id ?? null;
    onlyPath.value = course.remote?.exclusive ? course.remote.path : null;
    localId.value = course.local?.id ?? null;
    hasVoice.value = course.audio !== null;
    failureTold = false;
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
      voice = new CourseVoice(course.audio, voicePieces(course.recording, course.audio instanceof Blob ? course.audio.size : Number.MAX_SAFE_INTEGER));
    }

    course.recording.initial = normalizeInitialState(course.recording.initial);
    checkpoints.value = sanitizeCheckpoints(course.recording.checkpoints, course.recording.duration);
    course.recording.checkpoints = checkpoints.value;
    const progress = course.remote?.progress;
    passedCheckpoints.value = new Set(progress?.passed ?? []);
    skippedCheckpoints.value = new Set(progress?.skipped ?? []);
    if (onAccount()) {
      // What the server has not received yet counts all the same.
      for (const [id, result] of unsentResults(attemptsKey())) {
        if (result === 'passed') {
          passedCheckpoints.value.add(id);
          skippedCheckpoints.value.delete(id);
        } else if (!passedCheckpoints.value.has(id)) skippedCheckpoints.value.add(id);
      }
    }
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
    // Left in front of an exercise: it is still there.
    holdAtCheckpoint();
    try {
      attempts.value = await loadAttempts();
    } catch {
      attempts.value = [];
    }
    if (onAccount()) void unsent.retry();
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

  function voiceLost(error: unknown) {
    console.error('[Arduino Course] The voice could not be loaded', error);
    w.notify(
      fr() ? 'Voix incomplète' : 'Voice incomplete',
      fr() ? 'La connexion a coupé. Le cours continue ; rouvrez-le pour entendre la suite.' : 'The connection was cut. The course goes on; open it again to hear the rest.',
      'warning',
    );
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
      // Played as it arrives: a long course does not wait for its whole voice.
      const audio = info.audio ? new VoiceDownload(info.audio, voiceLost) : null;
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
      if (launched(courseId)) togglePlay();
      return true;
    } catch (error) {
      console.error('[Arduino Course] Could not open the published course', error);
      launched(courseId); // no longer expected
      const before = lockedBy(error);
      if (before !== null) w.notify(fr() ? 'Cours verrouillé' : 'Course locked', fr() ? `Terminez d’abord « ${before} ».` : `Complete “${before}” first.`, 'warning');
      else w.notify(
        fr() ? 'Cours indisponible' : 'Course unavailable',
        fr() ? 'Ce cours n’a pas pu être chargé.' : 'This course could not be loaded.',
        'error',
      );
      return false;
    }
  }

  const baseName = useRouteBaseName();
  onBeforeRouteLeave((to, from) => {
    if (!player || !opened || (mode.value !== 'watch' && mode.value !== 'try')) return;
    // Same page, other language: the workshop is made again, and the course must still be there.
    if (baseName(to) !== baseName(from)) return;
    const id = opened.remote?.id ?? opened.local?.id;
    if (!id) return;
    const trying = mode.value === 'try';
    flushAttempt();
    leaveCourse({
      workshop: 'arduino', id, published: !!opened.remote,
      t: trying ? attemptAt ?? tryAt.value : player.time, playing: player.status === 'playing', trying,
    });
  });

  /** Puts back the course that was on screen before the language changed. Returns false when there was none. */
  async function reopenCourse(): Promise<boolean> {
    const left = takeLeftCourse('arduino');
    if (!left) return false;
    if (left.published) await openPublishedCourse(left.id, left.t);
    else await openLocalCourse(left.id, left.t);
    if (!player || !opened) return true;
    // A course left at its very end is not resumed there by itself.
    if (Math.abs(player.time - left.t) > 1) seek(left.t);
    if (left.trying) {
      const attempt = attempts.value.find(one => one.t === left.t);
      if (attempt) openAttempt(attempt.id);
      else takeControl();
    } else if (left.playing) playOn();
    return true;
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
    slides.value = {};
    publishedId.value = null;
    onlyPath.value = null;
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
    if (ownDesk) {
      const { desk, top } = ownDesk;
      Object.assign(w.desk, desk);
      // Once the editor has its text back.
      void nextTick(() => { if (mode.value === 'edit') w.editor()?.setTopLine(top); });
    }
    ownDesk = null;
    workingMontage = null;
    w.selectedPartIds.value = new Set();
    w.selectedWireIds.value = new Set();
    w.resetHistory();
    void nextTick(() => w.workbench()?.fitToScreen());
  }

  function togglePlay() {
    if (!player || mode.value !== 'watch') return;
    // At a checkpoint the course waits for an attempt (or a skip); past the preview it stays put.
    if (player.status === 'paused' && activeCheckpoint.value && isOpen(activeCheckpoint.value)) {
      checkpointFolded.value = false;
      return;
    }
    if (previewReached.value && previewUntil.value !== null && player.time >= previewUntil.value - 50) return;
    preparing.value = false;
    if (player.status === 'paused' || player.status === 'ended') playOn(true);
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
    if (here) {
      // Coming back to a skipped exercise is asking to do it: it can be passed now, or skipped again.
      const skipped = new Set(skippedCheckpoints.value);
      if (skipped.delete(here.id)) skippedCheckpoints.value = skipped;
      openCheckpoint(here);
    } else activeCheckpoint.value = null;
  }

  function setRate(value: number) {
    player?.setRate(value);
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }

  // --------------------------------------------------------------- Chapters

  /** Another tab changed the course on screen: its version is shown, and the change made here is to be made again. */
  async function showOtherVersion(change: CourseChangedError) {
    const id = opened?.local?.id;
    const at = player?.time ?? 0;
    if (change.gone || !id) {
      w.notify(fr() ? 'Cours supprimé dans un autre onglet' : 'Course deleted in another tab', undefined, 'warning');
      closeCourse();
    } else {
      w.notify(
        fr() ? 'Cours modifié dans un autre onglet' : 'Course changed in another tab',
        fr() ? 'Voici sa dernière version. Votre dernier changement n’est pas dedans : refaites-le.' : 'Here is its latest version. Your last change is not in it: make it again.',
        'warning',
      );
      await openLocalCourse(id, at);
    }
    await refreshCourses();
  }

  /** A change of the author's own course could not be written: it would be gone at the next visit. */
  function storageRefused(what: string, error: unknown) {
    console.error(`[Arduino Course] Could not save the ${what}`, error);
    w.notify(
      fr() ? 'Modification non enregistrée' : 'Change not saved',
      fr() ? 'Le navigateur a refusé de la garder : exportez le cours avant de fermer la page.' : 'The browser refused to keep it: export the course before closing the page.',
      'error',
    );
  }

  async function persistChapters() {
    if (!opened?.local) return;
    opened.recording.chapters = chapters.value
      .map(chapter => ({ t: chapter.t, title: chapter.title, ...(chapter.stale ? { stale: true } : {}) }))
      .sort((a, b) => a.t - b.t);
    chapters.value = opened.recording.chapters.map(chapter => ({ ...chapter }));
    try {
      await updateCourse(opened.local);
      await refreshCourses();
    } catch (error) {
      if (error instanceof CourseChangedError) await showOtherVersion(error);
      else storageRefused('chapters', error);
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
  /** The instant this attempt is kept at, once it exists: `tryAt`, or just after when another attempt is already there. */
  let attemptAt: number | null = null;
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
    const trace = player.currentState.sim?.view?.trace;
    const hidden = simHidden.value;
    const at = player.time;
    player.handOverSimulation();
    simPosition = null;
    enterTry(at, null, true);
    // What the program has really printed up to this instant, to the last character.
    if (hidden) w.setSerial(followerOut);
    const runtime = w.getRuntime();
    runtime.goLive(trace);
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
    attemptAt = null;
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
    if (attemptAt === null) {
      // The server and this browser hold one attempt per instant: another try starts a millisecond later.
      attemptAt = tryAt.value;
      while (attempts.value.some(other => other.t === attemptAt)) attemptAt++;
    }
    const key = attemptsKey();
    const attempt: StoredAttempt = {
      id: attemptId(key, attemptAt),
      courseKey: key,
      t: attemptAt,
      savedAt: Date.now(),
      montage: JSON.parse(montage) as ArduinoMontage,
    };
    // One attempt per instant. Its id is not enough to find it: the server replaces it by its own.
    attempts.value = [...attempts.value.filter(other => other.t !== attempt.t), attempt].sort((a, b) => a.t - b.t);
    const course = remote();
    if (course && onAccount()) {
      // On the account: attached to the course, the account and the instant (spec, "Essais"). A copy
      // stays in this browser until the server has it.
      // One at a time: two saves of the same instant sent together would create two attempts.
      const kept = putAttempt(attempt).then(() => true, (error) => {
        console.error('[Arduino Course] Could not keep the attempt', error);
        return false;
      });
      attemptSaves = attemptSaves.then(async () => {
        // Sent at once: the page may be closing.
        await sendAttempt(course.id, attempt).catch(async error => unsent.failed(error, await kept));
      });
      return;
    }
    void putAttempt(attempt).catch(error => console.error('[Arduino Course] Could not save the attempt', error));
  }

  /** Sends an attempt to the account, then drops the copy of this browser unless a newer one took its place. */
  async function sendAttempt(courseId: string, attempt: StoredAttempt) {
    const saved = await $fetch<{ id: string }>(`/api/courses/${encodeURIComponent(courseId)}/attempts`, {
      method: 'POST',
      body: { at: attempt.t, montage: attempt.montage },
    });
    attempts.value = attempts.value.map(other => (other.courseKey === attempt.courseKey && other.t === attempt.t ? { ...other, id: saved.id } : other));
    const copy = (await listAttempts(attempt.courseKey)).find(other => other.t === attempt.t);
    if (copy && copy.savedAt <= attempt.savedAt) await deleteAttempt(copy.id);
  }

  /** The attempts of the open course: from the account for a course of the school, else from this browser. */
  async function loadAttempts(): Promise<StoredAttempt[]> {
    const course = remote();
    if (course && onAccount()) {
      const key = attemptsKey();
      const waiting = await listAttempts(key).catch(() => []);
      const list = await $fetch<Array<{ id: string; at: number; montage: ArduinoMontage; updated: string }>>(
        `/api/courses/${encodeURIComponent(course.id)}/attempts`,
      ).catch((error) => {
        console.error('[Arduino Course] Could not read the attempts of the account', error);
        return [];
      });
      // Those the server has not received stand in for its own.
      return [
        ...list
          .filter(item => !waiting.some(attempt => attempt.t === item.at))
          .map(item => ({
            id: item.id,
            courseKey: key,
            t: item.at,
            savedAt: Date.parse(item.updated) || Date.now(),
            montage: item.montage,
          })),
        ...waiting,
      ].sort((a, b) => a.t - b.t);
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
    playOn();
  }

  /** Reopens an attempt: the course goes to its instant and the viewer's copy comes back. */
  function openAttempt(id: string) {
    const attempt = attempts.value.find(candidate => candidate.id === id);
    if (!attempt || !player) return;
    if (!canTakeControl.value) return;
    if (mode.value === 'try') leaveTry();
    player.pause();
    player.seek(attempt.t);
    // Made at an exercise: its panel comes with it, to check the attempt.
    afterJump();
    enterTry(attempt.t, attempt.montage);
    // It goes on: what follows is the same attempt.
    attemptAt = attempt.t;
  }

  async function removeAttempt(id: string) {
    const removed = attempts.value.find(attempt => attempt.id === id);
    attempts.value = attempts.value.filter(attempt => attempt.id !== id);
    try {
      if (remote() && onAccount()) {
        // A copy not sent yet has an id of its own, unknown to the server.
        const copyId = removed ? `${removed.courseKey}@${removed.t}` : id;
        await deleteAttempt(copyId);
        if (id !== copyId) await $fetch(`/api/attempts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } else await deleteAttempt(id);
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
    const run = ++checkRun;
    const left = () => run !== checkRun || activeCheckpoint.value?.id !== cp.id;
    try {
      const result = await verifyCheckpoint(cp, clone(w.montage.value), {
        locale: w.locale.value, compile: compileForCheck, answers, match: matchesPattern,
      });
      if (left()) return;
      checkpointResult.value = result;
      if (result.ok) await recordCheckpoint(cp, 'passed');
    } catch (error) {
      console.error('[Arduino Course] Could not check the checkpoint', error);
      if (left()) return;
      w.notify(fr() ? 'Vérification impossible' : 'Could not check', undefined, 'error');
    } finally {
      if (run === checkRun) verifying.value = false;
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
    if (!course || !onAccount()) return;
    const key = attemptsKey();
    // Written here first, so that nothing is lost if the server does not take it.
    const kept = keepResult(key, cp.id, result);
    try {
      await sendResult(course.id, key, cp.id, result);
    } catch (error) {
      unsent.failed(error, kept);
    }
  }

  async function sendResult(courseId: string, key: string, id: string, result: 'passed' | 'skipped') {
    try {
      await $fetch(`/api/progress/${encodeURIComponent(courseId)}/checkpoint`, { method: 'POST', body: { id, result } });
    } catch (error) {
      if (!isRefused(error)) throw error;
      console.error('[Arduino Course] The server refused a checkpoint', error);
    }
    resultSent(key, id, result);
  }

  /** Sends to the account what it has not received for the open course. */
  async function sendUnsent(): Promise<'sent' | 'none' | 'refused'> {
    const course = remote();
    if (!course || !onAccount()) return 'none';
    const key = attemptsKey();
    let sent = false;
    let refused = false;
    for (const [id, result] of unsentResults(key)) {
      await sendResult(course.id, key, id, result);
      sent = true;
    }
    for (const attempt of await listAttempts(key)) {
      const sending = attemptSaves.then(() => sendAttempt(course.id, attempt));
      attemptSaves = sending.catch(() => {});
      try {
        await sending;
        sent = true;
      } catch (error) {
        // Refused for good: it stays in this browser and does not hold up the others.
        if (!isRefused(error)) throw error;
        refused = true;
      }
    }
    if (refused) return 'refused';
    return sent ? 'sent' : 'none';
  }

  const unsent = useUnsentWork({ send: sendUnsent, fr, notify: w.notify });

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
      playOn();
      savePosition();
    }
  }

  // ------------------------------------------------- Checkpoints: author

  async function persistCheckpoints() {
    if (!opened?.local) return;
    opened.recording.checkpoints = [...checkpoints.value].sort((a, b) => a.t - b.t);
    checkpoints.value = opened.recording.checkpoints;
    try {
      await updateCourse(opened.local);
      await refreshCourses();
    } catch (error) {
      if (error instanceof CourseChangedError) await showOtherVersion(error);
      else storageRefused('checkpoints', error);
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
    await labelCourse(id, { title: clean });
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
    const recordingBlob = new Blob([JSON.stringify({ ...stored.recording, live: stored.live })], { type: 'application/json' });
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
      // Only this: the author may have changed the course while it was being sent.
      await labelCourse(id, { remote: { courseId, contentId: courseId, publishedAt: Date.now() } });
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
    small: w.watchOnly,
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
    addSlide: (slide) => { slides.value = { ...slides.value, [slide.id]: slide }; },
    showState: state => host.showState(state),
    showEvent: (event, state) => host.showEvent(event, state),
    showGestures,
    drawSim,
    openView: () => {
      if (mode.value !== 'edit') closeCourse();
      workingMontage = clone(w.montage.value);
      putOwnDeskAside();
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
    window.addEventListener('beforeunload', flushAttempt);
    window.addEventListener('pagehide', flushAttempt);
  });

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('beforeunload', flushAttempt);
    window.removeEventListener('pagehide', flushAttempt);
    window.removeEventListener('resize', onResize);
    live.dispose();
    if (mode.value === 'watch' || mode.value === 'try') closeCourse();
    if (recTimer) clearInterval(recTimer);
    mediaStream?.getTracks().forEach(track => track.stop());
    cancelAnimationFrame(frame);
  });

  return {
    mode,
    slides,
    // Saved courses
    courses,
    refreshCourses,
    openLocalCourse,
    openPublishedCourse,
    reopenCourse,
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
    voiceLoading,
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
    courseEnd,
    onlyPath,
    checkpointFolded,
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
