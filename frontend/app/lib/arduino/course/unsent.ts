/**
 * Results of checkpoints the server has not confirmed yet. They are written
 * here before being sent, and leave once the server has them, so that a network
 * failure or an expired session costs the learner nothing.
 */

const KEY = 'room_course_unsent_v1';

export type CheckpointOutcome = 'passed' | 'skipped';
type Unsent = Record<string, Record<string, CheckpointOutcome>>;

function readAll(): Unsent {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all as Unsent : {};
  } catch {
    return {};
  }
}

function writeAll(all: Unsent): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** `key` names the account and the course. */
export function unsentResults(key: string): Array<[string, CheckpointOutcome]> {
  return Object.entries(readAll()[key] ?? {});
}

/** Returns false when the browser refused to keep it. */
export function keepResult(key: string, id: string, result: CheckpointOutcome): boolean {
  const all = readAll();
  // A checkpoint passed once stays passed.
  if (all[key]?.[id] === 'passed') return true;
  return writeAll({ ...all, [key]: { ...all[key], [id]: result } });
}

/** The server has this result. A newer one, given meanwhile, stays. */
export function resultSent(key: string, id: string, result: CheckpointOutcome): void {
  const all = readAll();
  const mine = { ...all[key] };
  if (mine[id] !== result) return;
  const left = Object.fromEntries(Object.entries(mine).filter(([other]) => other !== id));
  const others = Object.fromEntries(Object.entries(all).filter(([other]) => other !== key));
  writeAll(Object.keys(left).length > 0 ? { ...others, [key]: left } : others);
}

/** The server will never take it (a checkpoint the author removed): trying again is useless. */
export function isRefused(error: unknown): boolean {
  const status = (error as { statusCode?: number } | null)?.statusCode ?? 0;
  return status >= 400 && status < 500 && ![401, 403, 408, 425, 429].includes(status);
}
