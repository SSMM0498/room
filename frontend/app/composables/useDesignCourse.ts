import type { ComputedRef, Ref } from 'vue';
import type { DesignModel, Vec3 } from '~/types/design';
import type { DesignKernel } from '~/lib/design/kernel';
import { checkModel } from '~/lib/design/model';
import { TEMPLATE_REFS } from '~/lib/design/templates';
import { uploadCourseFile } from '~/lib/arduino/course/upload';
import { CourseVoice } from '~/lib/arduino/course/voice';
import { CourseChangedError } from '~/lib/arduino/course/changes';
import { voiceUntil, type DraftRecording } from '~/lib/arduino/course/drafts';
import { voiceFormat, voiceRecorder, watchSilence } from '~/lib/arduino/course/microphone';
import { leaveCourse, takeLeftCourse } from '~/lib/arduino/course/reopen';
import { isRefused, keepResult, resultSent, unsentResults } from '~/lib/arduino/course/unsent';
import { voicePieces } from '~/lib/arduino/course/retake';
import { VoiceDownload } from '~/lib/arduino/course/voice-download';
import { tidyVoice } from '~/lib/arduino/course/voice-trim';
import type { CourseChapter } from '~/lib/arduino/course/types';
import {
  newDesignCheckpoint, sanitizeDesignCheckpoints, verifyDesignCheckpoint, type DesignCheckpoint, type DesignCheckpointResult,
} from '~/lib/design/course/checkpoints';
import { cleanDesignDesk, DEFAULT_DESIGN_DESK, type DesignDesk } from '~/lib/design/course/desk';
import { DesignPlayer, SKIP_MS, type DesignPlayerHost, type DesignPlayerStatus } from '~/lib/design/course/player';
import { DesignRecorder } from '~/lib/design/course/recorder';
import { designChapterSpan, replaceDesignChapter } from '~/lib/design/course/retake';
import { applyModelPatch, clone, designStateAt, isDesignRecording, normalizeDesignState, snapshotOf } from '~/lib/design/course/state';
import {
  deleteDesignAttempt, deleteDesignCourse, getDesignCourse, listDesignAttempts, listDesignCourses, newDesignCourseId, putDesignAttempt,
  designCourseFromFile, designCourseToFile,
  labelDesignCourse, putDesignCourse, updateDesignCourse, type StoredDesignAttempt, type StoredDesignCourse,
} from '~/lib/design/course/store';
import type {
  DesignCamera, DesignCourseState, DesignDraft, DesignEvent, DesignIntent, DesignMeasure, DesignPeer, DesignPointer, DesignRecording, DesignTool, ModelPatch,
} from '~/lib/design/course/types';
import type { NextCourse, CourseProgress, CourseSuggestion } from '#shared/types/school';

/**
 * Replayable courses in the 3D workshop: recording, playback, taking control,
 * checkpoints. It follows `useArduinoCourse.ts` and is much shorter: nothing
 * runs in a model, so an instant of a course is shown at once.
 *
 * - `edit`: the workshop as usual.
 * - `recording`: an instructor is recording; everything they do is captured.
 * - `watch`: a course is replayed; the workshop shows it and cannot be changed.
 * - `try`: the viewer took control at a pause; they work on their own copy
 *   until they go back to the course.
 */
export type DesignCourseMode = 'edit' | 'recording' | 'watch' | 'try';

/** What the course needs from the page. */
export interface DesignCourseWorkshop {
  model: Ref<DesignModel>;
  selection: Ref<string[]>;
  /** Replaces the whole model and forgets its history. */
  open: (model: DesignModel) => void;
  /** Shows a change made by someone else, keeping the history and the drag in progress. */
  merge: (model: DesignModel, patch?: ModelPatch) => void;
  patchHistory: (patch: ModelPatch) => void;
  tool: Ref<DesignTool>;
  ruler: Ref<DesignMeasure | null>;
  draft: Ref<DesignDraft | null>;
  /** How the panels are set. */
  desk: DesignDesk;
  camera: () => DesignCamera | null;
  setCamera: (camera: DesignCamera) => void;
  fit: () => void;
  kernel: () => DesignKernel | null;
  locale: ComputedRef<'fr' | 'en'>;
  notify: (title: string, description?: string, color?: 'success' | 'error' | 'warning') => void;
  /** The screen is too small for the workshop: a course can be watched, not taken over. */
  watchOnly: () => boolean;
}

/** A course being replayed, wherever it comes from. */
interface OpenCourse {
  /** Identifies the course for the attempts and the resume position. */
  key: string;
  title: string;
  recording: DesignRecording;
  audio: Blob | VoiceDownload | null;
  /** The copy in this browser, when there is one: its author may edit the chapters. */
  local: StoredDesignCourse | null;
  published: boolean;
  remote?: RemoteCourse | null;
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

export interface DesignChapterRetake {
  courseId: string;
  index: number;
  title: string;
  length: number;
  start: number;
}

const POSITIONS_KEY = 'room_design_course_positions_v1';
const ATTEMPT_SAVE_DELAY_MS = 600;
const MIN_RECORDING_MS = 1000;
/** Two chapters closer than this are a double click. */
const MIN_CHAPTER_MS = 500;

export function useDesignCourse(w: DesignCourseWorkshop) {
  const mode = ref<DesignCourseMode>('edit');
  const authUser = useAuthUser();
  const router = useRouter();
  const localePath = useLocalePath();
  const { launched } = useCourseLaunch();
  const fr = () => w.locale.value === 'fr';

  // ------------------------------------------------------------- Library

  const courses = shallowRef<StoredDesignCourse[]>([]);

  async function refreshCourses() {
    try {
      courses.value = await listDesignCourses();
    } catch (error) {
      console.error('[Design Course] Could not read the saved courses', error);
    }
  }

  // ----------------------------------------------------------- Recording

  let recorder: DesignRecorder | null = null;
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

  const recTime = ref(0);
  const recPaused = ref(false);
  const recHasVoice = ref(false);
  const recChapters = ref<CourseChapter[]>([]);
  /** A finished recording waiting for its title: the page shows the save dialog. */
  const pending = shallowRef<{ recording: DesignRecording; audio: Blob | null; retake: DesignChapterRetake | null; live?: boolean } | null>(null);
  /** The chapter being recorded again, or null when a whole course is recorded. */
  const retake = ref<DesignChapterRetake | null>(null);
  /** The workshop is ready for the new take, and the instructor has not started it yet. */
  const retakeReady = ref(false);
  let modelBeforeRetake: DesignModel | null = null;
  let deskBeforeRetake: DesignDesk | null = null;

  /** In a live, a learner who shares their model has it captured too. */
  let sharing = false;

  const capturing = () => (mode.value === 'recording' || sharing) && recorder !== null && !recPaused.value;

  /** Records what changed in the model since the last call. Called before any other event, to keep the order. */
  function capture() {
    if (capturing()) recorder!.captureModel(w.model.value);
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
    if (mode.value !== 'edit' || pending.value || (retake.value && askingMicrophone)) return;
    if (withVoice && !canRecordVoice()) return;
    const request = ++startRequest;
    askingMicrophone = withVoice;
    let stream: MediaStream | null = null;
    if (withVoice) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch {
        if (request !== startRequest) return;
        w.notify(
          fr() ? 'Micro indisponible' : 'Microphone unavailable',
          fr() ? 'Autorisez le micro pour ce site, ou enregistrez sans la voix.' : 'Allow the microphone for this site, or record without the voice.',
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

    recorder = new DesignRecorder({
      model: w.model.value,
      locale: w.locale.value,
      now: () => performance.now(),
      ui: { selection: w.selection.value.slice(), camera: w.camera(), tool: w.tool.value, measure: w.ruler.value, desk: clone(w.desk) },
      onEvent: live.onEvent,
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

    voiceLostAt = null;
    recHasVoice.value = stream !== null;
    recPaused.value = false;
    recChapters.value = [];
    recTime.value = 0;
    mode.value = 'recording';
    recTimer = setInterval(() => {
      if (!recorder) return;
      recTime.value = recorder.time;
      recorder.tick();
      draftCopy.tick();
      // The comparison of models misses nothing; this only tells a developer if it ever did.
      if (import.meta.dev && capturing() && !recorder.holds(w.model.value)) {
        console.error('[Design Course] The recording missed a change of the model');
        w.notify('Recorder: a change of the model was not recorded', undefined, 'error');
        recorder.captureModel(w.model.value);
      }
    }, 200);
  }

  /** Suspends the voice and the actions together. The workshop is locked meanwhile. */
  function pauseRecording() {
    if (!capturing()) return;
    capture();
    recorder!.pause();
    if (media?.state === 'recording') media.pause();
    recPaused.value = true;
  }

  function resumeRecording() {
    if (mode.value !== 'recording' || !recorder || !recPaused.value) return;
    if (media?.state === 'paused') media.resume();
    recorder.start();
    recorder.setDesk(w.desk);
    recPaused.value = false;
    retakeReady.value = false;
  }

  function addRecordingChapter() {
    if (!capturing() || retake.value) return;
    const previous = recorder!.chapterList.at(-1);
    if (previous && recorder!.time - previous.t < MIN_CHAPTER_MS) return;
    capture();
    recorder!.addChapter(`${fr() ? 'Chapitre' : 'Chapter'} ${recorder!.chapterList.length + 1}`);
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
    capture();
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

  /** Keeps the finished recording in this browser and opens it, for the author to review. */
  async function savePending(title: string, chapterTitles: string[] = []): Promise<string | null> {
    const waiting = pending.value;
    if (!waiting || keeping) return null;
    keeping = true;
    waiting.recording.chapters.forEach((chapter, index) => {
      const wanted = chapterTitles[index]?.trim();
      if (wanted) chapter.title = wanted.slice(0, 80);
    });
    const course: StoredDesignCourse = {
      id: newDesignCourseId(),
      title: title.trim().slice(0, 80) || (fr() ? 'Cours sans titre' : 'Untitled course'),
      createdAt: Date.now(),
      recording: waiting.recording,
      audio: waiting.audio,
      ...(live.ended.value || waiting.live ? { live: true } : {}),
    };
    try {
      await putDesignCourse(course);
    } catch (error) {
      console.error('[Design Course] Could not save the recording', error);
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
    workshop: 'design',
    atRisk: () => mode.value === 'recording' || pending.value !== null,
    free: () => mode.value === 'edit' && !pending.value && !askingMicrophone,
    offer: (draft) => {
      pending.value = {
        recording: draft.recording as unknown as DesignRecording,
        audio: draft.audio,
        retake: draft.retake as DesignChapterRetake | null,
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

  // Recording one chapter again.

  /**
   * Records one chapter of the open course again. The workshop takes the state
   * the course has at the chapter's mark and waits there, paused, until the
   * instructor is ready.
   */
  async function recordChapterAgain(index: number, withVoice: boolean) {
    const local = opened?.local;
    const chapter = chapters.value[index];
    if (!local || !chapter || !canEditChapters.value) return;
    const { start, end } = designChapterSpan(local.recording, index);
    const { state } = designStateAt(local.recording, start);
    closeCourse();
    modelBeforeRetake = clone(w.model.value);
    deskBeforeRetake = clone(w.desk);
    retake.value = { courseId: local.id, index, title: chapter.title, length: end - start, start };
    w.open(state.model);
    w.selection.value = state.ui.selection.slice();
    w.tool.value = state.ui.tool;
    showDesk(state.ui.desk);
    await nextTick();
    if (state.ui.camera) w.setCamera(state.ui.camera);
    await startRecording(withVoice);
    if ((mode.value as DesignCourseMode) !== 'recording') {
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

  /** Gives the author's model back and reopens the course where the chapter starts. */
  async function leaveRetake() {
    const current = retake.value;
    if (!current) return;
    if (modelBeforeRetake) w.open(modelBeforeRetake);
    modelBeforeRetake = null;
    if (deskBeforeRetake) Object.assign(w.desk, deskBeforeRetake);
    deskBeforeRetake = null;
    retake.value = null;
    retakeReady.value = false;
    await openLocalCourse(current.courseId, current.start);
  }

  /** Puts the new take in place of the chapter. The course is only changed once everything is ready to be kept. */
  async function saveRetake(): Promise<boolean> {
    const waiting = pending.value;
    if (!waiting?.retake || keeping) return false;
    keeping = true;
    try {
      const stored = await getDesignCourse(waiting.retake.courseId);
      if (!stored) throw new Error('The course is gone');
      const result = replaceDesignChapter(stored.recording, waiting.retake.index, waiting.recording, { course: stored.audio, take: waiting.audio });
      const type = stored.audio?.type || waiting.audio?.type || 'audio/webm';
      const bytes = result.audio.map(({ source, o, l }) => (source === 'course' ? stored.audio! : waiting.audio!).slice(o, o + l));
      // Only what is still heard stays in the file: it can be downloaded with the course.
      const voice = bytes.length > 0 ? await tidyVoice(new Blob(bytes, { type }), result.recording.voice ?? []) : null;
      const recording = voice ? { ...result.recording, voice: voice.pieces } : result.recording;
      await updateDesignCourse({ ...stored, recording, audio: voice?.audio ?? null });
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
      console.error('[Design Course] Could not replace the chapter', error);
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

  // What the page reports while a recording is on.

  watch(w.model, () => {
    capture();
    if (mode.value === 'try') {
      if (attemptTimer) clearTimeout(attemptTimer);
      attemptTimer = setTimeout(flushAttempt, ATTEMPT_SAVE_DELAY_MS);
    }
  }, { deep: true });
  watch(w.selection, (ids) => {
    if (!capturing()) return;
    capture();
    recorder!.setSelection(ids);
  }, { deep: true });
  watch(w.tool, (tool) => {
    if (capturing()) recorder!.setTool(tool);
  });
  watch(w.ruler, (measure) => {
    if (capturing()) recorder!.setMeasure(measure);
  }, { deep: true });
  watch(w.draft, (draft) => {
    if (capturing()) recorder!.setDraft(draft);
  }, { deep: true });

  watch(() => w.desk, (desk) => {
    if (capturing()) recorder!.setDesk(desk);
  }, { deep: true });
  // The viewer takes over: not in the middle of a gesture of the instructor's.
  watch(mode, (now) => { if (now === 'try') Object.assign(w.desk, AT_REST); }, { flush: 'sync' });

  function onCamera(camera: DesignCamera) {
    if (capturing()) recorder!.setCamera(camera);
  }

  /** The pointer in the scene, on a named element of the page, or gone. */
  function onPointer(point: DesignPointer | null) {
    live.touched(point);
    if (capturing()) recorder!.setPointer(point);
  }

  function onPress(point: DesignPointer) {
    if (!capturing()) return;
    capture();
    recorder!.click(point);
  }

  /** Names what was just done (group, align…): the replay shows it. */
  function onIntent(intent: DesignIntent) {
    if (!capturing()) return;
    capture();
    recorder!.intent(intent);
  }

  // -------------------------------------------------------------- Playback

  let player: DesignPlayer | null = null;
  let opened: OpenCourse | null = null;
  let voice: CourseVoice | null = null;
  let frame = 0;
  /** The model the visitor was working on, given back when the course is closed. */
  let workingModel: DesignModel | null = null;
  /** Their panels, given back with it. */
  let ownDesk: DesignDesk | null = null;
  let lastPositionSave = 0;
  let lastLoopTime = 0;

  const courseTitle = ref('');
  const time = ref(0);
  const duration = ref(0);
  const status = ref<DesignPlayerStatus>('paused');
  const rate = ref(1);
  const chapters = ref<CourseChapter[]>([]);
  const attempts = shallowRef<StoredDesignAttempt[]>([]);
  /** The instructor's pointer, and what they are doing, while a course is replayed. */
  const ghostPointer = ref<DesignPointer | null>(null);
  const ghostClick = ref(0);
  /** In a live and in its replay: the pointers of those who take part with the instructor. */
  const peers = ref<Record<string, DesignPeer>>({});
  const ghostIntent = ref<DesignIntent | null>(null);
  let intentTimer: ReturnType<typeof setTimeout> | null = null;
  const canEditChapters = ref(false);
  const hasVoice = ref(false);
  /** The course is held until the voice of this instant arrives. */
  const voiceLoading = ref(false);
  let failureTold = false;
  /** Instant of the course the viewer took control at. */
  const tryAt = ref(0);
  const isPublished = ref(false);
  const publishedId = ref<string | null>(null);
  const localId = ref<string | null>(null);
  /** A published course is taken over with an account; a recording of this browser by anyone. */
  const canTakeControl = computed(() => !isPublished.value || !!authUser.value);

  const checkpoints = ref<DesignCheckpoint[]>([]);
  const passedCheckpoints = ref<Set<string>>(new Set());
  const skippedCheckpoints = ref<Set<string>>(new Set());
  const activeCheckpoint = ref<DesignCheckpoint | null>(null);
  /** Its panel is put away in a small island. It comes back each time the course waits for the exercise. */
  const checkpointFolded = ref(false);
  const checkpointResult = ref<DesignCheckpointResult | null>(null);
  const verifying = ref(false);
  const hintsShown = ref(0);
  const editingCheckpoint = ref<DesignCheckpoint | null>(null);
  const previewUntil = ref<number | null>(null);
  const previewReached = ref(false);
  /** The path the open course is kept for: it is named before the course, at the top. */
  const onlyPath = ref<{ slug: string; title: string } | null>(null);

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
  const attemptsKey = () => `${authUser.value?.id ?? 'local'}|${opened?.key ?? ''}`;

  /** A model that comes from a recording is read like any other document before it is shown. */
  function safeModel(model: DesignModel): DesignModel {
    const checked = checkModel(model, TEMPLATE_REFS);
    return 'model' in checked ? checked.model : { format: 1, unit: 'mm', items: [] };
  }

  /** What only lasts the time of a gesture. */
  const AT_REST = { align: false, sketch: null } satisfies Partial<DesignDesk>;

  /** The panels as the instructor had them; what the recording does not say is as in a new workshop. */
  function showDesk(desk: DesignCourseState['ui']['desk']) {
    Object.assign(w.desk, { ...clone(DEFAULT_DESIGN_DESK), ...cleanDesignDesk(desk) });
  }

  function showUi(state: DesignCourseState) {
    w.selection.value = state.ui.selection.slice();
    w.tool.value = state.ui.tool;
    w.ruler.value = state.ui.measure ? clone(state.ui.measure) : null;
    w.draft.value = state.ui.draft ? clone(state.ui.draft) : null;
    ghostPointer.value = state.ui.pointer ? clone(state.ui.pointer) : null;
    // A live chooses whose pointers to show.
    if (!live.role.value) peers.value = { ...state.ui.peers };
  }

  const host: DesignPlayerHost = {
    showState(state) {
      if (mode.value !== 'watch') return;
      w.model.value = safeModel(state.model);
      showUi(state);
      showDesk(state.ui.desk);
      if (state.ui.camera) w.setCamera(state.ui.camera);
    },

    showEvent(event: DesignEvent, state) {
      if (mode.value !== 'watch') return;
      switch (event.a) {
        case 'model':
          applyModelPatch(w.model.value, clone(event.p));
          break;
        case 'ui:desk':
          Object.assign(w.desk, cleanDesignDesk(event.p));
          break;
        case 'ui:camera':
          w.setCamera(event.p);
          break;
        case 'ui:click':
          ghostClick.value++;
          break;
        case 'ui:intent':
          ghostIntent.value = event.p.k;
          if (intentTimer) clearTimeout(intentTimer);
          intentTimer = setTimeout(() => { ghostIntent.value = null; }, 1800);
          break;
        default:
          showUi(state);
      }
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
      console.error('[Design Course] An event could not be shown', error);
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
    },
  };

  function loop() {
    if (!player) return;
    // First: whatever happens below, the course goes on.
    frame = requestAnimationFrame(loop);
    const wasPlaying = player.status === 'playing';
    player.tick(performance.now());
    if (mode.value === 'watch' && player.status === 'playing') {
      voice?.follow(player.time, player.rate);
      stopAtCheckpointOrPreview(lastLoopTime, player.time);
      if (performance.now() - lastPositionSave > 5000) savePosition();
    } else if (mode.value === 'watch' && wasPlaying && player.status === 'ended') {
      // An exercise can be the last thing of a course.
      stopAtCheckpointOrPreview(lastLoopTime, player.time);
      // The end counts at once: the learner may leave from here.
      savePosition();
    }
    lastLoopTime = player?.time ?? 0;
  }

  /** Playback that crosses an open checkpoint stops on it; playback that reaches the end of a premium preview stops there. */
  function stopAtCheckpointOrPreview(from: number, to: number) {
    if (!player || to <= from) return;
    const limit = previewUntil.value;
    const crossed = checkpoints.value.find(cp => cp.t > from && cp.t <= to && isOpen(cp) && (limit === null || cp.t < limit));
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
  function checkpointHere(): DesignCheckpoint | null {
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

  function openCheckpoint(cp: DesignCheckpoint) {
    activeCheckpoint.value = cp;
    checkpointFolded.value = false;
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
      const atEnd = player.time >= player.duration - 1000;
      const positions = Object.fromEntries(Object.entries(readPositions()).filter(([k]) => k !== key));
      if (!atEnd) positions[key] = Math.round(player.time);
      localStorage.setItem(POSITIONS_KEY, JSON.stringify(positions));
    } catch {
      // Storage unavailable: the course simply starts from the beginning next time.
    }
    const course = remote();
    if (course && onAccount()) {
      void $fetch<CourseProgress>(`/api/progress/${encodeURIComponent(course.id)}`, {
        method: 'PUT',
        body: { position: Math.round(player.time) },
      }).catch(error => console.error('[Design Course] Could not save the progress', error));
    }
  }

  async function openCourse(course: OpenCourse) {
    if (mode.value === 'recording') return;
    if (mode.value !== 'edit') closeCourse();
    workingModel = clone(w.model.value);
    ownDesk = clone({ ...w.desk, ...AT_REST, tray: false });

    opened = course;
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
    ghostPointer.value = null;
    ghostIntent.value = null;
    if (course.audio) voice = new CourseVoice(course.audio, voicePieces(course.recording, course.audio instanceof Blob ? course.audio.size : Number.MAX_SAFE_INTEGER));

    course.recording.initial = normalizeDesignState(course.recording.initial);
    checkpoints.value = sanitizeDesignCheckpoints(course.recording.checkpoints, course.recording.duration);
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
    w.open(safeModel(course.recording.initial.model));
    player = new DesignPlayer(course.recording, host);
    if (!course.recording.initial.ui.camera) void nextTick(() => w.fit());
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
    const stored = await getDesignCourse(id);
    if (!stored) {
      w.notify(fr() ? 'Cours introuvable' : 'Course not found', undefined, 'error');
      return;
    }
    await openCourse({ key: `local:${stored.id}`, title: stored.title, recording: stored.recording, audio: stored.audio, local: stored, published: false, startAt });
  }

  function voiceLost(error: unknown) {
    console.error('[Design Course] The voice could not be loaded', error);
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
      if (info.workshop === 'arduino') {
        await router.replace(localePath({ path: '/arduino', query: { course: courseId, ...(startAt ? { t: startAt } : {}) } }));
        return true;
      }
      if (!info.recording) throw new Error('This course has no recording yet');
      const recording = await $fetch<unknown>(info.recording, { responseType: 'json' });
      if (!isDesignRecording(recording)) throw new Error('Not a 3D course');
      // Played as it arrives: a long course does not wait for its whole voice.
      const audio = info.audio ? new VoiceDownload(info.audio, voiceLost) : null;
      await openCourse({ key: `course:${courseId}`, title: info.title, recording, audio, local: null, published: true, remote: info, startAt });
      if (launched(courseId)) togglePlay();
      return true;
    } catch (error) {
      console.error('[Design Course] Could not open the published course', error);
      launched(courseId); // no longer expected
      const before = lockedBy(error);
      if (before !== null) w.notify(fr() ? 'Cours verrouillé' : 'Course locked', fr() ? `Terminez d’abord « ${before} ».` : `Complete “${before}” first.`, 'warning');
      else w.notify(fr() ? 'Cours indisponible' : 'Course unavailable', fr() ? 'Ce cours n’a pas pu être chargé.' : 'This course could not be loaded.', 'error');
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
      workshop: 'design', id, published: !!opened.remote,
      t: trying ? attemptAt ?? tryAt.value : player.time, playing: player.status === 'playing', trying,
    });
  });

  /** Puts back the course that was on screen before the language changed. Returns false when there was none. */
  async function reopenCourse(): Promise<boolean> {
    const left = takeLeftCourse('design');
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
    peers.value = {};
    flushAttempt();
    if (mode.value === 'watch') savePosition();
    cancelAnimationFrame(frame);
    player?.dispose();
    player = null;
    voice?.dispose();
    voice = null;
    opened = null;
    publishedId.value = null;
    onlyPath.value = null;
    localId.value = null;
    ghostPointer.value = null;
    ghostIntent.value = null;
    attempts.value = [];
    chapters.value = [];
    checkpoints.value = [];
    activeCheckpoint.value = null;
    checkpointResult.value = null;
    editingCheckpoint.value = null;
    previewUntil.value = null;
    previewReached.value = false;
    mode.value = 'edit';
    w.ruler.value = null;
    w.draft.value = null;
    w.tool.value = 'move';
    w.open(workingModel ?? { format: 1, unit: 'mm', items: [] });
    workingModel = null;
    if (ownDesk) Object.assign(w.desk, ownDesk);
    ownDesk = null;
    void nextTick(() => w.fit());
  }

  function togglePlay() {
    if (!player || mode.value !== 'watch') return;
    // At a checkpoint the course waits for an attempt (or a skip); past the preview it stays put.
    if (player.status === 'paused' && activeCheckpoint.value && isOpen(activeCheckpoint.value)) {
      checkpointFolded.value = false;
      return;
    }
    if (previewReached.value && previewUntil.value !== null && player.time >= previewUntil.value - 50) return;
    if (player.status === 'paused' || player.status === 'ended') playOn(true);
    else player.pause();
    savePosition();
  }

  function seek(t: number) {
    if (mode.value === 'try') leaveTry();
    const target = previewUntil.value !== null ? Math.min(t, previewUntil.value) : t;
    player?.seek(target);
    lastLoopTime = player?.time ?? target;
    afterJump();
  }

  function skip(direction: 1 | -1) {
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

  async function persistLocal(what: string) {
    if (!opened?.local) return;
    try {
      await updateDesignCourse(opened.local);
      await refreshCourses();
    } catch (error) {
      if (error instanceof CourseChangedError) {
        await showOtherVersion(error);
        return;
      }
      console.error(`[Design Course] Could not save the ${what}`, error);
      w.notify(
        fr() ? 'Modification non enregistrée' : 'Change not saved',
        fr() ? 'Le navigateur a refusé de la garder : exportez le cours avant de fermer la page.' : 'The browser refused to keep it: export the course before closing the page.',
        'error',
      );
    }
  }

  async function persistChapters() {
    if (!opened?.local) return;
    opened.recording.chapters = chapters.value
      .map(chapter => ({ t: chapter.t, title: chapter.title, ...(chapter.stale ? { stale: true } : {}) }))
      .sort((a, b) => a.t - b.t);
    chapters.value = opened.recording.chapters.map(chapter => ({ ...chapter }));
    await persistLocal('chapters');
  }

  /** Keeps the complete state of an instant, so that a jump there is immediate. */
  function keepStateAt(t: number) {
    if (!opened) return;
    const recording = opened.recording;
    const { state, index } = designStateAt(recording, t);
    recording.snapshots.push({ t, i: index, state: snapshotOf(state) });
    recording.snapshots.sort((a, b) => a.t - b.t || a.i - b.i);
  }

  /** Starts a chapter at the instant shown. */
  async function addChapterHere() {
    if (!player || !opened?.local || !canEditChapters.value) return;
    const t = Math.round(player.time);
    if (chapters.value.some(chapter => Math.abs(chapter.t - t) < 500)) return;
    keepStateAt(t);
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
  /** The model as it was handed over: an attempt is kept only once it differs. */
  let attemptBase = '';
  /** The instant this attempt is kept at, once it exists: `tryAt`, or just after when another attempt is already there. */
  let attemptAt: number | null = null;
  /** The saves on the account, one after the other. */
  let attemptSaves: Promise<void> = Promise.resolve();

  /** Hands the workshop to the viewer, on a copy of the course's model at this instant. */
  function takeControl() {
    if (!player || mode.value !== 'watch' || w.watchOnly()) return;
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
    enterTry(player.time, null);
  }

  function enterTry(at: number, model: DesignModel | null) {
    if (!player) return;
    tryAt.value = Math.round(at);
    attemptAt = null;
    // The copy is the viewer's from here on, with its own history.
    w.open(safeModel(model ?? w.model.value));
    attemptBase = JSON.stringify(w.model.value);
    ghostPointer.value = null;
    peers.value = {};
    w.ruler.value = null;
    w.draft.value = null;
    w.tool.value = 'move';
    mode.value = 'try';
  }

  function flushAttempt() {
    if (attemptTimer) clearTimeout(attemptTimer);
    attemptTimer = null;
    if (mode.value !== 'try' || !opened) return;
    const text = JSON.stringify(w.model.value);
    if (text === attemptBase) return;
    attemptBase = text;
    if (attemptAt === null) {
      // The server and this browser hold one attempt per instant: another try starts a millisecond later.
      attemptAt = tryAt.value;
      while (attempts.value.some(other => other.t === attemptAt)) attemptAt++;
    }
    const key = attemptsKey();
    const attempt: StoredDesignAttempt = {
      id: `${key}@${attemptAt}`,
      courseKey: key,
      t: attemptAt,
      savedAt: Date.now(),
      model: JSON.parse(text) as DesignModel,
    };
    // One attempt per instant. Its id is not enough to find it: the server replaces it by its own.
    attempts.value = [...attempts.value.filter(other => other.t !== attempt.t), attempt].sort((a, b) => a.t - b.t);
    const course = remote();
    if (course && onAccount()) {
      // On the account: attached to the course, the account and the instant (spec, "Essais"). A copy
      // stays in this browser until the server has it.
      // One at a time: two saves of the same instant sent together would create two attempts.
      const kept = putDesignAttempt(attempt).then(() => true, (error) => {
        console.error('[Design Course] Could not keep the attempt', error);
        return false;
      });
      attemptSaves = attemptSaves.then(async () => {
        // Sent at once: the page may be closing.
        await sendAttempt(course.id, attempt).catch(async error => unsent.failed(error, await kept));
      });
      return;
    }
    void putDesignAttempt(attempt).catch(error => console.error('[Design Course] Could not save the attempt', error));
  }

  /** Sends an attempt to the account, then drops the copy of this browser unless a newer one took its place. */
  async function sendAttempt(courseId: string, attempt: StoredDesignAttempt) {
    const saved = await $fetch<{ id: string }>(`/api/courses/${encodeURIComponent(courseId)}/attempts`, {
      method: 'POST',
      body: { at: attempt.t, montage: attempt.model },
    });
    attempts.value = attempts.value.map(other => (other.courseKey === attempt.courseKey && other.t === attempt.t ? { ...other, id: saved.id } : other));
    const copy = (await listDesignAttempts(attempt.courseKey)).find(other => other.t === attempt.t);
    if (copy && copy.savedAt <= attempt.savedAt) await deleteDesignAttempt(copy.id);
  }

  /** The attempts of the open course: from the account for a course of the school, else from this browser. */
  async function loadAttempts(): Promise<StoredDesignAttempt[]> {
    const course = remote();
    if (course && onAccount()) {
      const key = attemptsKey();
      const waiting = await listDesignAttempts(key).catch(() => []);
      const list = await $fetch<Array<{ id: string; at: number; montage: DesignModel; updated: string }>>(
        `/api/courses/${encodeURIComponent(course.id)}/attempts`,
      ).catch((error) => {
        console.error('[Design Course] Could not read the attempts of the account', error);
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
            model: item.montage,
          })),
        ...waiting,
      ].sort((a, b) => a.t - b.t);
    }
    return listDesignAttempts(attemptsKey());
  }

  /** Leaves the viewer's copy (it is kept) and puts the workshop back on the course. */
  function leaveTry() {
    if (mode.value !== 'try') return;
    flushAttempt();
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
    if (!attempt || !player || !canTakeControl.value || w.watchOnly()) return;
    if (mode.value === 'try') leaveTry();
    player.pause();
    player.seek(attempt.t);
    // Made at an exercise: its panel comes with it, to check the attempt.
    afterJump();
    enterTry(attempt.t, attempt.model);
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
        await deleteDesignAttempt(copyId);
        if (id !== copyId) await $fetch(`/api/attempts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } else await deleteDesignAttempt(id);
    } catch (error) {
      console.error('[Design Course] Could not delete the attempt', error);
    }
  }

  // ------------------------------------------------- Checkpoints: learner

  function isOpen(cp: DesignCheckpoint): boolean {
    return !passedCheckpoints.value.has(cp.id) && !skippedCheckpoints.value.has(cp.id);
  }

  async function verifyActiveCheckpoint(answers: number[] = []) {
    const cp = activeCheckpoint.value;
    const kernel = w.kernel();
    if (!cp || !kernel || verifying.value) return;
    verifying.value = true;
    try {
      const result = verifyDesignCheckpoint(cp, clone(w.model.value), kernel, w.locale.value, answers);
      checkpointResult.value = result;
      if (result.ok) await recordCheckpoint(cp, 'passed');
    } catch (error) {
      console.error('[Design Course] Could not check the checkpoint', error);
      w.notify(fr() ? 'Vérification impossible' : 'Could not check', undefined, 'error');
    } finally {
      verifying.value = false;
    }
  }

  async function recordCheckpoint(cp: DesignCheckpoint, result: 'passed' | 'skipped') {
    if (result === 'passed') {
      passedCheckpoints.value = new Set([...passedCheckpoints.value, cp.id]);
      skippedCheckpoints.value = new Set([...skippedCheckpoints.value].filter(id => id !== cp.id));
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
      console.error('[Design Course] The server refused a checkpoint', error);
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
    for (const attempt of await listDesignAttempts(key)) {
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
    await persistLocal('checkpoints');
  }

  /** Pins a new checkpoint at the instant shown and opens its editor. */
  function addCheckpointHere() {
    if (!player || !opened?.local || !canEditChapters.value) return;
    const t = Math.round(player.time);
    if (checkpoints.value.some(cp => Math.abs(cp.t - t) < 500)) return;
    player.pause();
    editingCheckpoint.value = newDesignCheckpoint(t, `${fr() ? 'Point de contrôle' : 'Checkpoint'} ${checkpoints.value.length + 1}`);
  }

  function editCheckpoint(id: string) {
    if (!canEditChapters.value) return;
    const cp = checkpoints.value.find(candidate => candidate.id === id);
    if (cp) editingCheckpoint.value = clone(cp);
  }

  async function saveCheckpoint(updated: DesignCheckpoint) {
    if (!checkpoints.value.some(cp => cp.id === updated.id)) keepStateAt(updated.t);
    checkpoints.value = [...checkpoints.value.filter(cp => cp.id !== updated.id), updated].sort((a, b) => a.t - b.t);
    editingCheckpoint.value = null;
    await persistCheckpoints();
  }

  async function removeCheckpoint(id: string) {
    checkpoints.value = checkpoints.value.filter(cp => cp.id !== id);
    editingCheckpoint.value = null;
    if (activeCheckpoint.value?.id === id) activeCheckpoint.value = null;
    await persistCheckpoints();
  }

  /** What would be printed at the instant of the checkpoint being edited: a check can be filled from the course itself. */
  function measuredAt(t: number): { size: Vec3; volume: number } | null {
    const kernel = w.kernel();
    if (!opened || !kernel) return null;
    const part = kernel.printable(safeModel(designStateAt(opened.recording, t).state.model));
    if (!part) return null;
    const side = (axis: number) => Math.round((part.box.max[axis]! - part.box.min[axis]!) * 10) / 10;
    return { size: [side(0), side(1), side(2)], volume: Math.round(part.volume) };
  }

  // -------------------------------------------------- Managing saved courses

  async function renameCourse(id: string, title: string) {
    const stored = await getDesignCourse(id);
    const clean = title.trim().slice(0, 80);
    if (!stored || !clean) return;
    await labelDesignCourse(id, { title: clean });
    if (localId.value === id) courseTitle.value = clean;
    await refreshCourses();
  }

  async function removeCourse(id: string) {
    if (localId.value === id) closeCourse();
    await deleteDesignCourse(id);
    await refreshCourses();
  }

  async function exportCourse(id: string) {
    const stored = await getDesignCourse(id);
    if (!stored) return;
    const url = URL.createObjectURL(await designCourseToFile(stored));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${stored.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'cours'}.room-3d-course.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importCourse(file: File) {
    try {
      const course = await designCourseFromFile(file, file.name.replace(/\.room-3d-course\.json$|\.json$/i, '').slice(0, 80));
      await putDesignCourse(course);
      await refreshCourses();
      await openLocalCourse(course.id);
    } catch (error) {
      console.error('[Design Course] Could not import the file', error);
      w.notify(
        fr() ? 'Fichier illisible' : 'Unreadable file',
        fr() ? 'Ce fichier n’est pas un cours rOOm pour l’atelier 3D.' : 'This file is not a rOOm course for the 3D workshop.',
        'error',
      );
    }
  }

  /** Progress of the upload in progress, 0 to 1, or null. */
  const uploadProgress = ref<number | null>(null);

  /**
   * Sends a course of this browser to a course of the school: the recording,
   * then the voice, in pieces with resume. The copy in this browser is kept
   * whatever happens.
   */
  async function publishCourse(id: string, courseId: string): Promise<boolean> {
    const stored = await getDesignCourse(id);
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
      await labelDesignCourse(id, { remote: { courseId, publishedAt: Date.now() } });
      await refreshCourses();
      return true;
    } catch (error) {
      console.error('[Design Course] Could not publish the course', error);
      return false;
    } finally {
      uploadProgress.value = null;
    }
  }

  // ------------------------------------------------------------------- Live

  const live = useDesignLive(w, {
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
    showState: state => host.showState(state),
    showEvent: (event, state) => host.showEvent(event, state),
    showPointer: (pointer) => { ghostPointer.value = pointer ? clone(pointer) : null; },
    openView: () => {
      if (mode.value !== 'edit') closeCourse();
      workingModel = clone(w.model.value);
      ownDesk = clone({ ...w.desk, ...AT_REST, tray: false });
      mode.value = 'watch';
    },
    closeView: () => {
      // From a copy or from the live itself, the way out is the same as from a course.
      if (mode.value === 'edit') mode.value = 'watch';
      closeCourse();
    },
  });
  /** The model the visitor had before the live: the one they may share when asked. */
  const ownModel = () => (live.stance.value === 'try' ? w.model.value : live.copy.value ?? workingModel ?? w.model.value);

  // ---------------------------------------------------------------- Lifecycle

  /** Nothing may be changed by hand: a course is shown, or the recording is paused. */
  const frozen = () => mode.value === 'watch' || (mode.value === 'recording' && recPaused.value);

  function onVisibilityChange() {
    if (document.hidden && mode.value === 'watch') savePosition();
  }

  onMounted(() => {
    void refreshCourses();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('beforeunload', flushAttempt);
    window.addEventListener('pagehide', flushAttempt);
  });

  onBeforeUnmount(() => {
    live.dispose();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('beforeunload', flushAttempt);
    window.removeEventListener('pagehide', flushAttempt);
    flushAttempt();
    if (mode.value === 'watch') savePosition();
    cancelAnimationFrame(frame);
    if (recTimer) clearInterval(recTimer);
    if (intentTimer) clearTimeout(intentTimer);
    mediaStream?.getTracks().forEach(track => track.stop());
    player?.dispose();
    voice?.dispose();
  });

  return reactive({
    mode, frozen,
    // Live
    live, peers, ownModel,
    // Library
    courses, refreshCourses, renameCourse, removeCourse, exportCourse, importCourse, publishCourse, uploadProgress,
    // Recording
    recTime, recPaused, recHasVoice, recChapters, pending, retake, retakeReady,
    startRecording, pauseRecording, resumeRecording, addRecordingChapter, finishRecording, savePending, discardPending,
    recordChapterAgain, cancelRetake, saveRetake,
    onCamera, onPointer, onPress, onIntent,
    // Playback
    courseTitle, time, duration, status, rate, chapters, attempts, hasVoice, voiceLoading, tryAt, canEditChapters, canTakeControl,
    isPublished, publishedId, localId, previewUntil, previewReached, ghostPointer, ghostClick, ghostIntent,
    openLocalCourse, openPublishedCourse, reopenCourse, closeCourse, togglePlay, seek, skip, setRate, toggleFullscreen,
    addChapterHere, renameChapter, keepChapter, removeChapter,
    takeControl, returnToCourse, openAttempt, removeAttempt,
    // Checkpoints
    courseEnd, onlyPath, checkpointFolded, checkpoints, checkpointMarkers, activeCheckpoint, checkpointResult, verifying, hintsShown, editingCheckpoint,
    verifyActiveCheckpoint, showNextHint, skipActiveCheckpoint, continueAfterCheckpoint,
    addCheckpointHere, editCheckpoint, saveCheckpoint, removeCheckpoint, measuredAt,
  });
}
