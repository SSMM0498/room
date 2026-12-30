import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';

/**
 * Courses kept for one path (`courses.only_in`): shown in this path and nowhere
 * else in the catalog. Their page stays open to whoever has its address.
 */

/** Filter fragment: what the lists of the school show. */
export const LISTED = 'only_in = ""';

/** The path a course is kept for, when the caller may see it. */
export async function exclusivePath(pb: PocketBase, course: RecordModel, user: RecordModel | null): Promise<RecordModel | null> {
  if (!course.only_in) return null;
  const path = await pb.collection('paths').getOne(course.only_in, { fields: PATH_FIELDS }).catch(() => null);
  return path && canRead(path, user) ? path : null;
}

/** What is read of the path of a course: its name, and what it holds. */
export const PATH_FIELDS = 'id,slug,title,status,kind,author,courses,final_project,in_order';

export const toPathLink = (path: { slug: string; title: string } | RecordModel | null | undefined): { slug: string; title: string } | null =>
  (path ? { slug: path.slug, title: path.title } : null);

const anyOf = (pb: PocketBase, field: string, ids: string[]) =>
  `(${pb.filter(ids.map((_, i) => `${field} = {:c${i}}`).join(' || '), Object.fromEntries(ids.map((id, i) => [`c${i}`, id])))})`;

/** The courses of a path, final project included. */
export const membersOf = (path: Record<string, unknown>): string[] =>
  [...new Set([...(Array.isArray(path.courses) ? path.courses as string[] : []), ...(path.final_project ? [String(path.final_project)] : [])])];

/** The courses asked to be exclusive, among those of the path; null when the request does not say. */
export const wantedExclusive = (body: { exclusive?: unknown }, members: string[]): string[] | null =>
  (Array.isArray(body.exclusive) ? members.filter(id => (body.exclusive as unknown[]).includes(id)) : null);

/**
 * Refuses a course kept for another path, and to keep one that another path also holds.
 * The Community paths of other authors do not count: they stop showing the course (shownIn).
 */
export async function checkExclusive(pb: PocketBase, { id: pathId, author }: { id: string; author: string }, members: string[], wanted: string[] | null) {
  if (members.length) {
    const taken = await pb.collection('courses').getFullList({
      filter: `${anyOf(pb, 'id', members)} && only_in != "" && ${pb.filter('only_in != {:p}', { p: pathId })}`, fields: 'title',
    });
    if (taken.length) throw createError({ statusCode: 409, statusMessage: 'A course is exclusive to another path', data: { code: 'course_exclusive', titles: taken.map(c => c.title) } });
  }
  if (wanted?.length) {
    const others = await pb.collection('paths').getFullList({ filter: pb.filter('id != {:p} && (kind != "tutorial" || author = {:a})', { p: pathId, a: author }), fields: 'courses,final_project' });
    const elsewhere = new Set(others.flatMap(path => membersOf(path)));
    if (wanted.some(id => elsewhere.has(id))) {
      throw createError({ statusCode: 409, statusMessage: 'A course of several paths cannot be exclusive', data: { code: 'course_in_paths' } });
    }
  }
}

/** Keeps for the path the courses asked, and gives back to the catalog the others, those taken out of the path included. */
export async function saveExclusive(pb: PocketBase, pathId: string, members: string[], wanted: string[] | null) {
  const kept = (await pb.collection('courses').getFullList({ filter: pb.filter('only_in = {:p}', { p: pathId }), fields: 'id' })).map(c => c.id);
  const next = wanted ?? kept.filter(id => members.includes(id));
  for (const id of kept.filter(id => !next.includes(id))) await pb.collection('courses').update(id, { only_in: '' });
  for (const id of next.filter(id => !kept.includes(id))) await pb.collection('courses').update(id, { only_in: pathId });
}
