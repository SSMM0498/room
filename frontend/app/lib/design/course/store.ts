import type { DesignModel } from '~/types/design';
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
