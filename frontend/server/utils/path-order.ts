import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';

/**
 * Paths followed step by step (`paths.in_order`): a course opens once the one before
 * is completed. The server refuses the courses kept for such a path (`only_in`); a
 * course that is also in the catalog stays open there, and only its path shows it locked.
 */

// --- Pure (tests/school/path-order.test.ts) --------------------------------------

export interface PathStep {
  id: string;
  completed: boolean;
  /** The learner can complete it: what they cannot read to its end holds nobody back. */
  finishable: boolean;
}

/** The locked courses of a path given in order, each with the course to complete first. One already completed stays open. */
export function lockedSteps(steps: PathStep[]): Map<string, string> {
  const locked = new Map<string, string>();
  let blocker: string | null = null;
  for (const step of steps) {
    if (blocker && !step.completed) locked.set(step.id, blocker);
    if (step.completed) blocker = null;
    else if (step.finishable) blocker = step.id;
  }
  return locked;
}

// --- Records -----------------------------------------------------------------------

/** The locks of a path for this caller. `courses` are those they can read, in order. Authors and administrators open their own. */
export function pathLocks(path: RecordModel, courses: RecordModel[], completed: Set<string>, user: RecordModel | null): Map<string, string> {
  if (!path.in_order) return new Map();
  const locked = lockedSteps(courses.map(course => ({
    id: course.id,
    completed: completed.has(course.id),
    finishable: !!course.recording && previewUntilFor(course, user) === null,
  })));
  for (const course of courses) if (hasFullAccess(course, user)) locked.delete(course.id);
  return locked;
}

/** What keeps a course of a step-by-step path closed for this caller, or null when it is open. */
export async function lockOf(pb: PocketBase, course: RecordModel, user: RecordModel | null): Promise<{ slug: string; title: string } | null> {
  if (hasFullAccess(course, user)) return null;
  const path = await exclusivePath(pb, course, user);
  if (!path?.in_order) return null;
  const ids = membersOf(path);
  const any = (field: string) => pb.filter(ids.map((_, i) => `${field} = {:c${i}}`).join(' || '), Object.fromEntries(ids.map((id, i) => [`c${i}`, id])));
  const [found, rows] = await Promise.all([
    pb.collection('courses').getFullList({ filter: any('id'), fields: 'id,slug,title,status,author,recording,access,chapters,only_in' }),
    user ? pb.collection('progress').getFullList({ filter: `${pb.filter('user = {:u}', { u: user.id })} && completed = true && (${any('course')})`, fields: 'course' }) : [],
  ]);
  const byId = new Map(found.map(one => [one.id, one]));
  const courses = ids.map(id => byId.get(id)).filter((one): one is RecordModel => !!one && shownIn(path, one, user));
  const blocker = byId.get(pathLocks(path, courses, new Set(rows.map(row => row.course as string)), user).get(course.id) ?? '');
  return blocker ? { slug: blocker.slug, title: blocker.title } : null;
}

/** Refuses a course that is still locked, with the one to complete first. */
export async function assertUnlocked(pb: PocketBase, course: RecordModel, user: RecordModel | null) {
  const lock = await lockOf(pb, course, user);
  if (lock) throw createError({ statusCode: 403, statusMessage: 'The course before must be completed first', data: { code: 'course_locked', title: lock.title } });
}
