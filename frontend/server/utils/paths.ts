/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type { H3Event } from 'h3';
import type { CourseKind, FollowedPath, PathEdit, PathMember } from '#shared/types/school';
import { MAX_PATH_COURSES, MIN_PATH_COURSES } from '#shared/types/school';

/**
 * Making a path. Any verified account has its own, in the Community (`tutorial`);
 * the official ones (`course`) are kept by the administrators. An author puts in a
 * path their own courses, and the public ones of the catalog.
 */

/** The paths made before the Community could have some have no kind: they are official. */
export const pathKind = (path: Record<string, unknown>): CourseKind => (path.kind === 'tutorial' ? 'tutorial' : 'course');

/** Community paths come after the official ones, which administrators put in order. */
export const COMMUNITY_ORDER = 1000;

/** Whether a path shows a course to this caller. A Community path only shows, of others, what the catalog does. */
export function shownIn(path: RecordModel, course: RecordModel, user: RecordModel | null): boolean {
  if (!canRead(course, user) || (course.only_in && course.only_in !== path.id)) return false;
  return pathKind(path) === 'course' || course.author === path.author || course.status === 'public';
}

/** A path the caller may change: its author, except of an official one, or an administrator. 404 hides the others. */
export async function loadEditablePath(event: H3Event, id: string) {
  const user = await requireUser(event);
  const pb = await adminPb();
  const path = await pb.collection('paths').getOne(id, { expand: PATH_EXPAND }).catch(() => null);
  if (!path || (!isAdmin(user) && !isOwner(path, user))) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  if (!isAdmin(user)) {
    if (pathKind(path) === 'course') throw createError({ statusCode: 403, statusMessage: 'An official path is changed by the administrators' });
    if (path.status === 'removed') throw createError({ statusCode: 403, statusMessage: 'This content was removed' });
  }
  return { pb, user, path };
}

const anyId = (pb: PocketBase, ids: string[]) =>
  pb.filter(ids.map((_, i) => `id = {:c${i}}`).join(' || '), Object.fromEntries(ids.map((id, i) => [`c${i}`, id])));

/** The courses an author may add: their own, and what the catalog shows. Administrators also have every official course. */
export const addableFilter = (pb: PocketBase, user: RecordModel): string =>
  `((author = ${pb.filter('{:u}', { u: user.id })} && status != "removed") || (status = "public" && ${LISTED})${isAdmin(user) ? ' || kind = "course"' : ''})`;

/** Of the ids sent, those of courses that may be in the path, in the same order. Those already in it stay. */
async function allowedCourses(pb: PocketBase, user: RecordModel, ids: string[], already: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const filter = isAdmin(user) ? anyId(pb, ids) : `(${anyId(pb, ids)}) && (${addableFilter(pb, user)}${already.length ? ` || ${anyId(pb, already)}` : ''})`;
  const valid = new Set((await pb.collection('courses').getFullList({ filter, fields: 'id' })).map(course => course.id));
  return ids.filter(id => valid.has(id));
}

/** Validated fields of a path from a request body; only the keys present are returned. `path`: the one being changed. */
export async function pathFields(pb: PocketBase, user: RecordModel, body: Record<string, any>, path: RecordModel | null) {
  const admin = isAdmin(user);
  const data: Record<string, unknown> = {};
  if (typeof body.title === 'string' || !path) {
    const title = String(body.title ?? '').trim();
    if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });
    data.title = title;
  }
  if (typeof body.description === 'string') data.description = body.description.slice(0, 5000);
  if (body.level !== undefined) data.level = (['beginner', 'intermediate', 'advanced'] as string[]).includes(body.level) ? body.level : '';
  if (body.themes !== undefined) data.themes = await checkedThemes(pb, body.themes);
  if (body.in_order !== undefined) data.in_order = body.in_order === true;

  if (admin) {
    if (body.kind === 'course' || body.kind === 'tutorial') data.kind = body.kind;
    if (body.access !== undefined) data.access = body.access === 'premium' ? 'premium' : 'free';
    if (body.featured !== undefined) data.featured = !!body.featured;
    if (body.order !== undefined) data.order = Number.isFinite(Number(body.order)) ? Math.trunc(Number(body.order)) : 0;
    if (typeof body.author === 'string') {
      const author = await findUserByUsername(pb, body.author.trim().replace(/^@/, '')).catch(() => null);
      if (!author) throw createError({ statusCode: 400, statusMessage: 'No account has this username', data: { code: 'unknown_author' } });
      data.author = author.id;
    }
  }

  const already = path ? membersOf(path) : [];
  if (body.courses !== undefined) {
    const ids = Array.isArray(body.courses) ? [...new Set<string>(body.courses.filter((v: unknown): v is string => typeof v === 'string'))] : [];
    data.courses = await allowedCourses(pb, user, ids.slice(0, MAX_PATH_COURSES), already);
  }
  if (body.final_project !== undefined) {
    data.final_project = typeof body.final_project === 'string' && body.final_project
      ? (await allowedCourses(pb, user, [body.final_project], already))[0] ?? ''
      : '';
  }
  return data;
}

/** The courses asked to be exclusive: an author only keeps their own, and those that already were. */
export async function allowedExclusive(pb: PocketBase, user: RecordModel, pathId: string, wanted: string[] | null): Promise<string[] | null> {
  if (!wanted?.length || isAdmin(user)) return wanted;
  const found = await pb.collection('courses').getFullList({
    filter: `(${anyId(pb, wanted)}) && ${pb.filter(pathId ? '(author = {:u} || only_in = {:p})' : 'author = {:u}', { u: user.id, p: pathId })}`, fields: 'id',
  });
  const mine = new Set(found.map(course => course.id));
  return wanted.filter(id => mine.has(id));
}

/** Refuses to publish a path with too few courses that its readers can see. */
export async function assertPathReady(pb: PocketBase, path: RecordModel) {
  const ids = membersOf(path);
  const courses = ids.length ? await pb.collection('courses').getFullList({ filter: anyId(pb, ids) }) : [];
  if (courses.filter(course => shownIn(path, course, null)).length < MIN_PATH_COURSES) {
    throw createError({ statusCode: 422, statusMessage: `A path needs at least ${MIN_PATH_COURSES} published courses`, data: { code: 'too-few-courses' } });
  }
}

export const toPathMember = (course: RecordModel, user: RecordModel): PathMember => ({
  id: course.id, slug: course.slug, title: course.title, status: course.status, workshop: workshopOf(course),
  duration: course.duration ?? 0, author: course.expand?.author?.username ?? '', mine: course.author === user.id,
});

/** A path as its author or an administrator edits it. Expects the record expanded with `author,themes`. */
export async function toPathEdit(pb: PocketBase, path: RecordModel, user: RecordModel): Promise<PathEdit> {
  const ids = membersOf(path);
  const courses = ids.length ? await pb.collection('courses').getFullList({ filter: anyId(pb, ids), expand: 'author' }) : [];
  return {
    ...toPathCard(path),
    courseIds: path.courses ?? [],
    finalProjectId: path.final_project || null,
    exclusiveIds: courses.filter(course => course.only_in === path.id).map(course => course.id),
    members: courses.map(course => toPathMember(course, user)),
    order: path.order ?? 0,
    moderation_note: path.moderation_note ?? '',
  };
}

export const reloadPathEdit = async (pb: PocketBase, id: string, user: RecordModel): Promise<PathEdit> =>
  await toPathEdit(pb, await pb.collection('paths').getOne(id, { expand: PATH_EXPAND }), user);

/** Paths looked for among the last courses of the learner, and shown. */
const RECENT_COURSES = 30;
const MAX_BEGUN = 12;

/** A path the learner is in, the courses of it they can see, in order, and the first one left to complete. */
export interface BegunPath { card: FollowedPath; courses: string[]; next: string | null }

/**
 * The paths a learner is in, from the courses they started, the last one first. A course of the
 * catalog may be in many Community paths: one of these counts when it keeps the course, or has two of them.
 */
export async function pathsBegun(pb: PocketBase, courses: RecordModel[], completed: Set<string>, user: RecordModel): Promise<BegunPath[]> {
  const recent = courses.slice(0, RECENT_COURSES);
  if (!recent.length) return [];
  const holds = pb.filter(recent.map((_, i) => `courses.id ?= {:c${i}} || final_project = {:c${i}}`).join(' || '), Object.fromEntries(recent.map((c, i) => [`c${i}`, c.id])));
  const { items } = await pb.collection('paths').getList(1, 60, { filter: `status = "public" && (${holds})`, sort: 'kind,order,title', expand: PATH_EXPAND, skipTotal: true });
  const rank = new Map(courses.map((course, i) => [course.id, i]));
  const kept = new Map(courses.map(course => [course.id, course.only_in as string]));
  const begun = items.map((path) => {
    const started = membersOf(path).filter(id => rank.has(id));
    return { path, started, last: Math.min(...started.map(id => rank.get(id)!)) };
  }).filter(({ path, started }) => pathKind(path) === 'course' || started.length > 1 || started.some(id => kept.get(id) === path.id))
    .sort((a, b) => a.last - b.last).slice(0, MAX_BEGUN);
  if (!begun.length) return [];

  // Only what the learner can watch counts, as on the page of the path.
  const ids = [...new Set(begun.flatMap(({ path }) => membersOf(path)))];
  const found = new Map<string, RecordModel>();
  for (let i = 0; i < ids.length; i += 40) {
    for (const course of await pb.collection('courses').getFullList({ filter: anyId(pb, ids.slice(i, i + 40)), fields: 'id,status,author,only_in,recording,access,chapters' })) found.set(course.id, course);
  }
  return begun.map(({ path }) => {
    const shown = membersOf(path).filter(id => found.has(id) && shownIn(path, found.get(id)!, user));
    // A course that cannot be watched to its end is not one to go on with (see lockedSteps).
    const finishable = (course: RecordModel) => !!course.recording && previewUntilFor(course, user) === null;
    return {
      card: { ...toPathCard(path), courseCount: shown.length, total: shown.length, done: shown.filter(id => completed.has(id)).length },
      courses: shown,
      next: shown.find(id => !completed.has(id) && finishable(found.get(id)!)) ?? null,
    };
  });
}
