import type { Slide } from './format';

/** The slides an author is preparing, kept in this browser until they are used in a course. */

const DB_NAME = 'room-slides';
const STORE = 'decks';
const DECK = 'mine';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = null;
      reject(request.error ?? new Error('IndexedDB is not available'));
    };
  });
  return opening;
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(db => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error ?? request.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('The storage refused the operation'));
  }));
}

export async function readDeck(): Promise<Slide[]> {
  const deck = await run<{ slides: Slide[] } | undefined>('readonly', store => store.get(DECK));
  return deck?.slides ?? [];
}

export async function writeDeck(slides: Slide[]): Promise<void> {
  await run('readwrite', store => store.put({ id: DECK, slides: JSON.parse(JSON.stringify(slides)) as Slide[] }));
}
