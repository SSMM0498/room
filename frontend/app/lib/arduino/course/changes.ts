/** The course was changed or deleted by another tab since this one read it. */
export class CourseChangedError extends Error {
  constructor(readonly gone: boolean) {
    super(gone ? 'The course was deleted elsewhere' : 'The course was changed elsewhere');
  }
}

/** Reads a stored course and writes it back changed, in one go: no other tab can write in between. */
export function changeStored<T>(db: IDBDatabase, store: string, id: string, change: (stored: T) => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite');
    const courses = transaction.objectStore(store);
    let changed: T;
    let refused: unknown = null;
    const read = courses.get(id) as IDBRequest<T | undefined>;
    read.onsuccess = () => {
      try {
        if (!read.result) throw new CourseChangedError(true);
        changed = change(read.result);
        courses.put(changed);
      } catch (error) {
        refused = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(changed);
    transaction.onabort = () => reject(refused ?? transaction.error ?? new Error('The storage refused the operation'));
  });
}

/** Version of the content of a course: it goes up each time its author changes it. */
export function nextVersion(stored: { rev?: number }, mine: { rev?: number }): number {
  if ((stored.rev ?? 0) !== (mine.rev ?? 0)) throw new CourseChangedError(false);
  return (stored.rev ?? 0) + 1;
}
