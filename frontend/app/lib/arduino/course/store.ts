import type { ArduinoMontage } from '~/types/arduino';
import { changeStored, nextVersion } from './changes';
import { cleanMarks, recordingProblem } from './check';
import type { CourseRecording } from './types';

/**
 * Courses and attempts kept in the browser (IndexedDB).
 *
 * A recording stays here until a server has confirmed it holds it, and an
 * author can replay it before publishing. Attempts — the copies a learner works
 * on after taking control — are kept here too, by course and by instant.
 */

const DB_NAME = 'room-arduino-courses';
const DB_VERSION = 1;
const COURSES = 'courses';
const ATTEMPTS = 'attempts';

export interface StoredCourse {
  id: string;
  title: string;
  createdAt: number;
  /** Goes up each time its author changes it: two tabs cannot undo each other's work. */
  rev?: number;
  recording: CourseRecording;
  /** The voice, or null for a course recorded without it. */
  audio: Blob | null;
  /** It was taught live: once published it is labelled as a replay. */
  live?: boolean;
  /** Set once the course is published: where the server keeps it. */
  remote?: { courseId: string; contentId: string; publishedAt: number };
}

export interface StoredAttempt {
  /** `<course key>@<instant>` */
  id: string;
  /** Which course, for which account. */
  courseKey: string;
  /** The instant of the course the learner took control at, in milliseconds. */
  t: number;
  savedAt: number;
  montage: ArduinoMontage;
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

export async function listCourses(): Promise<StoredCourse[]> {
  const all = await run<StoredCourse[]>(COURSES, 'readonly', store => store.getAll());
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export function getCourse(id: string): Promise<StoredCourse | undefined> {
  return run<StoredCourse | undefined>(COURSES, 'readonly', store => store.get(id));
}

export async function putCourse(course: StoredCourse): Promise<void> {
  // Plain data only: what the page holds may be wrapped by the framework, and the browser refuses to store that.
  const { audio, ...rest } = course;
  await run(COURSES, 'readwrite', store => store.put({ ...JSON.parse(JSON.stringify(rest)), audio }));
}

/** Writes the new content of a course, unless another tab changed it since this one read it (`CourseChangedError`). */
export async function updateCourse(course: StoredCourse): Promise<void> {
  const { recording } = JSON.parse(JSON.stringify({ recording: course.recording })) as Pick<StoredCourse, 'recording'>;
  // Its name and its publication are not what is changed here: those stored are the right ones.
  const written = await changeStored<StoredCourse>(await open(), COURSES, course.id, stored => ({
    ...stored, recording, audio: course.audio, rev: nextVersion(stored, course),
  }));
  course.rev = written.rev;
}

/** Changes what goes with a course, not its content: what another tab did to it stays. */
export async function labelCourse(id: string, labels: Partial<Pick<StoredCourse, 'title' | 'remote'>>): Promise<void> {
  await changeStored<StoredCourse>(await open(), COURSES, id, stored => ({ ...stored, ...labels }));
}

export async function deleteCourse(id: string): Promise<void> {
  await run(COURSES, 'readwrite', store => store.delete(id));
}

export async function listAttempts(courseKey: string): Promise<StoredAttempt[]> {
  const all = await run<StoredAttempt[]>(ATTEMPTS, 'readonly', store => store.index('courseKey').getAll(courseKey));
  return all.sort((a, b) => a.t - b.t);
}

export async function putAttempt(attempt: StoredAttempt): Promise<void> {
  await run(ATTEMPTS, 'readwrite', store => store.put(attempt));
}

export async function deleteAttempt(id: string): Promise<void> {
  await run(ATTEMPTS, 'readwrite', store => store.delete(id));
}

export function attemptId(courseKey: string, t: number): string {
  return `${courseKey}@${Math.round(t)}`;
}

export function newCourseId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// --------------------------------------------------------------------- Files

/** A course as one file: the recording, its title and the voice. */
interface CourseFile extends CourseRecording {
  title?: string;
  live?: boolean;
  audio?: { type: string; data: string } | null;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(data: string, type: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** The voice held in a course file. Its type is written by whoever made the file: only sound is taken. */
export function voiceFromFile(audio: { type?: unknown; data?: unknown } | null | undefined): Blob | null {
  if (typeof audio?.data !== 'string' || !audio.data) return null;
  const type = typeof audio.type === 'string' && /^audio\/[\w.+-]+(;[\w=.+ -]*)?$/.test(audio.type) ? audio.type : 'audio/webm';
  return base64ToBlob(audio.data, type);
}

/** Writes a course as a single file, to keep or to hand to someone. */
export async function courseToFile(course: StoredCourse): Promise<Blob> {
  const file: CourseFile = {
    ...course.recording,
    title: course.title,
    live: course.live,
    audio: course.audio ? { type: course.audio.type, data: await blobToBase64(course.audio) } : null,
  };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

/** Reads a file written by `courseToFile`. Throws when it is not a course this version can play. */
export async function courseFromFile(file: Blob, fallbackTitle: string): Promise<StoredCourse> {
  const parsed = JSON.parse(await file.text()) as CourseFile;
  const problem = recordingProblem(parsed);
  if (problem) throw new Error(`Not a course this workshop can play: ${problem}`);
  const { title, live, audio, ...recording } = parsed;
  return {
    id: newCourseId(),
    title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : fallbackTitle,
    createdAt: Date.now(),
    recording: cleanMarks(recording as CourseRecording),
    audio: voiceFromFile(audio),
    ...(live === true ? { live: true } : {}),
  };
}
