const queues = new Map<string, Promise<unknown>>();

/** Runs the works that share a key one after the other, so that each sees what the one before left. */
export function oneAtATime<T>(key: string, work: () => Promise<T>): Promise<T> {
  const result = (queues.get(key) ?? Promise.resolve()).then(work, work);
  const settled = result.catch(() => undefined).then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  queues.set(key, settled);
  return result;
}
