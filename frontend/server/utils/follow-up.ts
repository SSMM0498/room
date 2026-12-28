import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type { CourseLink, CourseSuggestion, NextCourse } from '#shared/types/school';

/** What to watch once a course is over: the next course of its path, or courses of the same theme. */

const SUGGESTIONS = 3;

// --- Pure (tests/school/follow-up.test.ts) ---------------------------------------

/** The courses of a path that come after this one, in order, its final project last. */
export function coursesAfter(path: Record<string, unknown>, id: string): string[] {
  const members = membersOf(path);
  const at = members.indexOf(id);
  return at < 0 ? [] : members.slice(at + 1);
}

/** Those not completed yet first, then those with the most themes in common; otherwise in the order given. */
export function pickSuggestions<T extends { id: string; themes?: unknown }>(candidates: T[], themes: string[], completed: Set<string>): T[] {
  const shared = (one: T) => (Array.isArray(one.themes) ? one.themes.filter(theme => themes.includes(theme)).length : 0);
  return [...candidates]
    .sort((a, b) => Number(completed.has(a.id)) - Number(completed.has(b.id)) || shared(b) - shared(a))
    .slice(0, SUGGESTIONS);
}

// --- Database --------------------------------------------------------------------

const toLink = (course: RecordModel): CourseLink => ({ id: course.id, title: course.title, workshop: workshopOf(course) });

/** The next course of the path the caller can watch, or null at its end. */
export async function nextCourse(pb: PocketBase, path: RecordModel, id: string, user: RecordModel | null): Promise<NextCourse | null> {
  const ids = coursesAfter(path, id);
  if (!ids.length) return null;
  const filter = pb.filter(ids.map((_, i) => `id = {:c${i}}`).join(' || '), Object.fromEntries(ids.map((one, i) => [`c${i}`, one])));
  const found = new Map((await pb.collection('courses').getFullList({ filter, fields: 'id,title,workshop,status,author,recording,only_in' })).map(c => [c.id, c]));
  const next = ids.map(one => found.get(one)).find(c => c && c.recording && shownIn(path, c, user));
  if (!next) return null;
  // Step by step, it waits for this one; not for its author, nor once completed.
  const waits = !!path.in_order && !hasFullAccess(next, user) && !(user && (await findProgress(pb, user.id, next.id))?.completed);
  return { ...toLink(next), waits };
}

/** Up to three public courses that share a theme with this one. */
export async function sameTheme(pb: PocketBase, course: RecordModel, user: RecordModel | null): Promise<CourseSuggestion[]> {
  const themes = (Array.isArray(course.themes) ? course.themes : []) as string[];
  if (!themes.length) return [];
  const shares = pb.filter(themes.map((_, i) => `themes.id ?= {:t${i}}`).join(' || '), Object.fromEntries(themes.map((one, i) => [`t${i}`, one])));
  const { items } = await pb.collection('courses').getList(1, 30, {
    filter: `status = "public" && ${LISTED} && recording != "" && ${pb.filter('id != {:id}', { id: course.id })} && (${shares})`,
    sort: '-featured,-published_at,-created', fields: 'id,title,workshop,themes,duration', skipTotal: true,
  });
  const rows = user && items.length
    ? await pb.collection('progress').getFullList({ filter: pb.filter('user = {:u} && completed = true', { u: user.id }), fields: 'course' })
    : [];
  return pickSuggestions(items, themes, new Set(rows.map(row => row.course as string)))
    .map(one => ({ ...toLink(one), duration: one.duration || 0 }));
}
