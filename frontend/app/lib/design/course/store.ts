import type { DesignModel } from '~/types/design';
import type { VoicePiece } from '../../arduino/course/types';
import { changeStored, nextVersion } from '../../arduino/course/changes';
import { blobToBase64, voiceFromFile } from '../../arduino/course/store';
import { checkDesignRecording } from './check';
import { sanitizeDesignCheckpoints } from './checkpoints';
import { buildDesignSnapshots } from './retake';
import { isDesignRecording } from './state';
import type { DesignRecording } from './types';

/**
 * 3D courses and attempts kept in the browser (IndexedDB), as the Arduino
 * workshop keeps its own (`lib/arduino/course/store.ts`), in another database:
 * a recording stays here until a server has confirmed it holds it.
 */

const DB_NAME = 'room-design-courses';
const DB_VERSION = 1;
const COURSES = 'courses';
const ATTEMPTS = 'attempts';

export interface StoredDesignCourse {
  id: string;
  title: string;
  createdAt: number;
  /** Goes up each time its author changes it: two tabs cannot undo each other's work. */
  rev?: number;
  recording: DesignRecording;
  /** The voice, or null for a course recorded without it. */
  audio: Blob | null;
  /** It was taught live: once published it is labelled as a replay. */
  live?: boolean;
  /** Set once the course is published: where the server keeps it. */
  remote?: { courseId: string; publishedAt: number };
}

export interface StoredDesignAttempt {
  /** `<course key>@<instant>` */
  id: string;
  /** Which course, for which account. */
  courseKey: string;
  /** The instant of the course the learner took control at, in milliseconds. */
  t: number;
  savedAt: number;
  model: DesignModel;
}

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(COURSES)) db.createObjectStore(COURSES, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(ATTEMPTS)) {
        db.createObjectStore(ATTEMPTS, { keyPath: 'id' }).createIndex('courseKey', 'courseKey');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = null;
      reject(request.error ?? new Error('IndexedDB is not available'));
    };
  });
  return opening;
}

function run<T>(store: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(db => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = work(transaction.objectStore(store));
    // Resolved when the transaction is done, so a write is on disk before the caller goes on.
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error ?? request.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('The storage refused the operation'));
  }));
}

export async function listDesignCourses(): Promise<StoredDesignCourse[]> {
  const all = await run<StoredDesignCourse[]>(COURSES, 'readonly', store => store.getAll());
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export function getDesignCourse(id: string): Promise<StoredDesignCourse | undefined> {
  return run<StoredDesignCourse | undefined>(COURSES, 'readonly', store => store.get(id));
}

export async function putDesignCourse(course: StoredDesignCourse): Promise<void> {
  // Plain data only: what the page holds may be wrapped by the framework.
  const { audio, ...rest } = course;
  await run(COURSES, 'readwrite', store => store.put({ ...JSON.parse(JSON.stringify(rest)), audio }));
}

/** Writes the new content of a course, unless another tab changed it since this one read it (`CourseChangedError`). */
export async function updateDesignCourse(course: StoredDesignCourse): Promise<void> {
  const { recording } = JSON.parse(JSON.stringify({ recording: course.recording })) as Pick<StoredDesignCourse, 'recording'>;
  // Its name and its publication are not what is changed here: those stored are the right ones.
  const written = await changeStored<StoredDesignCourse>(await open(), COURSES, course.id, stored => ({
    ...stored, recording, audio: course.audio, rev: nextVersion(stored, course),
  }));
  course.rev = written.rev;
}

/** Changes what goes with a course, not its content: what another tab did to it stays. */
export async function labelDesignCourse(id: string, labels: Partial<Pick<StoredDesignCourse, 'title' | 'remote'>>): Promise<void> {
  await changeStored<StoredDesignCourse>(await open(), COURSES, id, stored => ({ ...stored, ...labels }));
}

export async function deleteDesignCourse(id: string): Promise<void> {
  await run(COURSES, 'readwrite', store => store.delete(id));
}

export function listDesignAttempts(courseKey: string): Promise<StoredDesignAttempt[]> {
  return run<StoredDesignAttempt[]>(ATTEMPTS, 'readonly', store => store.index('courseKey').getAll(courseKey))
    .then(list => list.sort((a, b) => a.t - b.t));
}

export async function putDesignAttempt(attempt: StoredDesignAttempt): Promise<void> {
  await run(ATTEMPTS, 'readwrite', store => store.put(JSON.parse(JSON.stringify(attempt))));
}

export async function deleteDesignAttempt(id: string): Promise<void> {
  await run(ATTEMPTS, 'readwrite', store => store.delete(id));
}

export function newDesignCourseId(): string {
  return `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// --------------------------------------------------------------------- Files

/** A 3D course as one file: the recording, its title and the voice, as for an Arduino course. */
export async function designCourseToFile(course: StoredDesignCourse): Promise<Blob> {
  const audio = course.audio ? { type: course.audio.type, data: await blobToBase64(course.audio) } : null;
  return new Blob([JSON.stringify({ ...course.recording, title: course.title, live: course.live, audio })], { type: 'application/json' });
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Reads a file written by `designCourseToFile`. Throws when it is not a 3D course this version can play. */
export async function designCourseFromFile(file: Blob, fallbackTitle: string): Promise<StoredDesignCourse> {
  const parsed = JSON.parse(await file.text()) as DesignRecording & { title?: unknown; live?: unknown; audio?: { type?: unknown; data?: unknown } | null };
  if (!isDesignRecording(parsed) || !isCount(parsed.duration)) throw new Error('Not a rOOm 3D course');
  // The file may come from anyone: every state and every event is checked, as when a course is published.
  const checked = checkDesignRecording(parsed, parsed.duration);
  if ('problem' in checked) throw new Error(checked.problem);
  const { duration, initial, events } = parsed;
  const chapters = parsed.chapters
    .filter(chapter => isCount(chapter?.t) && chapter.t <= duration && typeof chapter.title === 'string')
    .map(chapter => ({ t: chapter.t, title: chapter.title.slice(0, 200), ...(chapter.stale === true ? { stale: true } : {}) }))
    .sort((a, b) => a.t - b.t);
  const checkpoints = sanitizeDesignCheckpoints(parsed.checkpoints, duration);
  const audio = voiceFromFile(parsed.audio);
  const voice = Array.isArray(parsed.voice) && parsed.voice.every((piece: VoicePiece | null) => piece && [piece.o, piece.l, piece.from, piece.at, piece.d].every(isCount))
    ? parsed.voice.map(({ o, l, from, at, d }) => ({ o, l, from, at, d })) : undefined;
  return {
    id: newDesignCourseId(),
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim().slice(0, 80) : fallbackTitle,
    createdAt: Date.now(),
    recording: {
      kind: parsed.kind, format: parsed.format, duration, locale: parsed.locale === 'en' ? 'en' : 'fr', initial, events,
      // Worked out again: those of the file could show something else than its events.
      snapshots: buildDesignSnapshots(initial, events, [...chapters, ...checkpoints].map(mark => mark.t)),
      chapters, checkpoints, ...(voice ? { voice } : {}),
    },
    audio,
    ...(parsed.live === true ? { live: true } : {}),
  };
}
