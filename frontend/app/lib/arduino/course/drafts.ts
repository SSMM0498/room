import type { CourseChapter, VoicePiece } from './types';

/**
 * The recording in progress, kept in the browser as it is made: a page that
 * closes, crashes or is left does not take the recording with it.
 *
 * Every couple of seconds only what is new is written (events, states, sound),
 * so a long recording costs no more than a short one. The draft is deleted once
 * the author has kept the recording or thrown it away. Both workshops use it.
 */

const DB_NAME = 'room-course-drafts';
const DB_VERSION = 1;
const HEADS = 'heads';
const PARTS = 'parts';
/** The last events may still be completed (the EEPROM of a launch): they are written at the next save. */
const SETTLED_AFTER_MS = 1000;
/** How long to wait for the page that made a draft to let it go. */
const LOCK_WAIT_MS = 3000;
/** Without the Web Locks API, a draft written more recently than this may still be in use. */
const IN_USE_MS = 15_000;

/** What both kinds of recordings have. */
export interface DraftRecording {
  duration: number;
  initial: unknown;
  events: Array<{ t: number }>;
  snapshots: Array<{ t: number; i: number }>;
  chapters: CourseChapter[];
  programs?: Record<string, unknown>;
  slides?: Record<string, unknown>;
  voice?: VoicePiece[];
}

export interface DraftHead {
  id: string;
  workshop: 'arduino' | 'design';
  savedAt: number;
  duration: number;
  chapters: CourseChapter[];
  parts: number;
  /** Instant of the recording the sound was received up to, and its format. */
  soundUntil: number;
  soundType: string;
  /** The chapter being recorded again, when it is not a whole course. */
  retake: unknown;
  live: boolean;
}

export interface DraftPart {
  draft: string;
  n: number;
  /** In the first part: what never changes (kind, format, language, starting state). */
  base?: Record<string, unknown>;
  events: Array<{ t: number }>;
  snapshots: Array<{ t: number; i: number }>;
  programs: Record<string, unknown>;
  slides?: Record<string, unknown>;
  sound: Blob[];
}

export interface RecoveredDraft {
  recording: DraftRecording;
  audio: Blob | null;
  retake: unknown;
  live: boolean;
}

// ------------------------------------------------------------------- Storage

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(HEADS, { keyPath: 'id' });
      request.result.createObjectStore(PARTS, { keyPath: ['draft', 'n'] });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = null;
      reject(request.error ?? new Error('IndexedDB is not available'));
    };
  });
  return opening;
}

/** One transaction over both stores: a draft is never half written. */
async function run<T>(mode: IDBTransactionMode, work: (heads: IDBObjectStore, parts: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction([HEADS, PARTS], mode);
    const request = work(transaction.objectStore(HEADS), transaction.objectStore(PARTS));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error ?? request.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('The storage refused the operation'));
  });
}

const partsOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

async function removeDraft(id: string): Promise<void> {
  await run('readwrite', (heads, parts) => {
    heads.delete(id);
    return parts.delete(partsOf(id));
  });
}

/** Holds a draft for as long as this page uses it. Resolves with the way to let it go, or null when another page has it. */
async function hold(id: string, savedAt: number): Promise<(() => void) | null> {
  if (!navigator.locks) return Date.now() - savedAt > IN_USE_MS || savedAt === 0 ? () => {} : null;
  return new Promise((resolve) => {
    navigator.locks.request(`room-draft:${id}`, { signal: AbortSignal.timeout(LOCK_WAIT_MS) }, () => new Promise<void>((release) => {
      resolve(release);
    })).catch(() => resolve(null));
  });
}

// ----------------------------------------------------------------- One draft

/** Puts a recording together again from what was written of it. */
export function assembleDraft(head: DraftHead, parts: DraftPart[]): RecoveredDraft | null {
  const ordered = [...parts].sort((a, b) => a.n - b.n);
  const base = ordered[0]?.base;
  if (!base) return null;
  const events = ordered.flatMap(part => part.events);
  const duration = Math.max(head.duration, events.at(-1)?.t ?? 0);
  const sound = ordered.flatMap(part => part.sound);
  const audio = sound.length > 0 ? new Blob(sound, { type: head.soundType || 'audio/webm' }) : null;
  const programs: Record<string, unknown> = Object.assign({}, ...ordered.map(part => part.programs));
  const slides: Record<string, unknown> = Object.assign({}, ...ordered.map(part => part.slides));
  const recording = {
    ...base,
    duration,
    events,
    snapshots: ordered.flatMap(part => part.snapshots).filter(snapshot => snapshot.i <= events.length),
    chapters: head.chapters,
    ...(base.kind === 'room-arduino-course' || Object.keys(programs).length > 0 ? { programs } : {}),
    ...(Object.keys(slides).length > 0 ? { slides } : {}),
    // The sound may stop a little before the actions.
    ...(audio ? { voice: voiceUntil(audio, Math.min(head.soundUntil, duration)) } : {}),
  } as unknown as DraftRecording;
  return { recording, audio, retake: head.retake, live: head.live };
}

/** A voice that stops before the end of the recording: past it, nothing is to be heard. */
export function voiceUntil(audio: Blob, until: number): VoicePiece[] {
  return [{ o: 0, l: audio.size, from: 0, at: 0, d: until }];
}

/** Writes a recording as it is made. */
export class DraftKeeper {
  private readonly id = `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  private readonly held: Promise<(() => void) | null>;
  private saving: Promise<void> = Promise.resolve();
  private events = 0;
  private snapshots = 0;
  private programs = new Set<string>();
  private slides = new Set<string>();
  private parts = 0;
  private sound: Blob[] = [];
  private soundUntil = 0;
  private savedDuration = -1;
  private dropped = false;

  constructor(private readonly options: {
    workshop: DraftHead['workshop'];
    /** The recording so far. */
    recording: () => DraftRecording;
    soundType: string;
    retake: unknown;
    /** Asked at each save: a live is only open a moment after its recording has started. */
    live: () => boolean;
  }) {
    this.held = hold(this.id, 0);
  }

  addSound(chunk: Blob, until: number): void {
    this.sound.push(chunk);
    this.soundUntil = until;
  }

  /** Writes what is new. `whole` also writes the very last events: the recording is over. */
  save(whole = false): Promise<void> {
    // One at a time; a failure is told to the caller and leaves the next save free to try again.
    const next = this.saving.catch(() => {}).then(() => this.write(whole));
    this.saving = next;
    return next;
  }

  private async write(whole: boolean): Promise<void> {
    if (this.dropped) return;
    await this.held;
    const recording = this.options.recording();
    if (recording.duration === this.savedDuration && this.sound.length === 0 && !whole) return;
    let settled = recording.events.length;
    while (!whole && settled > this.events && recording.events[settled - 1]!.t > recording.duration - SETTLED_AFTER_MS) settled--;
    const snapshots = recording.snapshots.slice(this.snapshots).filter(snapshot => snapshot.i <= settled);
    const { duration, events, snapshots: _snapshots, chapters, programs = {}, slides = {}, voice: _voice, ...base } = recording;
    const newPrograms = Object.entries(programs).filter(([id]) => !this.programs.has(id));
    const newSlides = Object.entries(slides).filter(([id]) => !this.slides.has(id));
    const sound = this.sound.slice();
    // Plain data only: what the page holds may be wrapped by the framework.
    const plain = JSON.parse(JSON.stringify({
      ...(this.parts === 0 ? { base } : {}),
      events: events.slice(this.events, settled),
      snapshots,
      programs: Object.fromEntries(newPrograms),
      ...(newSlides.length > 0 ? { slides: Object.fromEntries(newSlides) } : {}),
    })) as Omit<DraftPart, 'draft' | 'n' | 'sound'>;
    const head: DraftHead = {
      id: this.id,
      workshop: this.options.workshop,
      savedAt: Date.now(),
      duration,
      chapters: chapters.map(chapter => ({ ...chapter })),
      parts: this.parts + 1,
      soundUntil: this.soundUntil,
      soundType: this.options.soundType,
      retake: this.options.retake ? JSON.parse(JSON.stringify(this.options.retake)) : null,
      live: this.options.live(),
    };
    await run('readwrite', (heads, parts) => {
      parts.put({ ...plain, draft: this.id, n: this.parts, sound } satisfies DraftPart);
      return heads.put(head);
    });
    this.parts++;
    this.events = settled;
    this.snapshots += snapshots.length;
    for (const [id] of newPrograms) this.programs.add(id);
    for (const [id] of newSlides) this.slides.add(id);
    this.sound = this.sound.slice(sound.length);
    this.savedDuration = duration;
  }

  /** Lets the draft go: another page may then offer to take it back. */
  async release(): Promise<void> {
    await this.saving.catch(() => {});
    (await this.held)?.();
  }

  /** The recording was kept elsewhere, or thrown away. */
  async drop(): Promise<void> {
    this.dropped = true;
    await this.saving.catch(() => {});
    if (this.parts > 0) await removeDraft(this.id);
    (await this.held)?.();
  }
}

export interface FoundDraft extends RecoveredDraft {
  release: () => void;
  drop: () => Promise<void>;
}

/** The newest recording of this workshop left unfinished by a page that is gone. */
export async function findDraft(workshop: DraftHead['workshop'], minDuration: number): Promise<FoundDraft | null> {
  const heads = (await run<DraftHead[]>('readonly', store => store.getAll())).filter(head => head.workshop === workshop);
  for (const { id, savedAt } of heads.sort((a, b) => b.savedAt - a.savedAt)) {
    const release = await hold(id, savedAt);
    if (!release) continue;
    // Read again: the page that made it may have written its end, or deleted it, while we waited.
    const head = await run<DraftHead | undefined>('readonly', store => store.get(id));
    const parts = head ? await run<DraftPart[]>('readonly', (_heads, store) => store.getAll(partsOf(id))) : [];
    const draft = head ? assembleDraft(head, parts) : null;
    if (draft && draft.recording.duration >= minDuration) {
      return { ...draft, release, drop: async () => { await removeDraft(id); release(); } };
    }
    if (head) await removeDraft(id);
    release();
  }
  return null;
}
