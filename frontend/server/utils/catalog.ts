import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type { CourseStats } from './school';
import type { ChapterSummary, CheckpointSummary, CommentView, PartLine } from '#shared/types/school';
import { LANGUAGES, LEVELS } from '#shared/types/school';
import { type Slide, usedSlides } from '../../app/lib/slides/format';

/**
 * Helpers of the catalog routes. The functions of the first part are pure
 * (tests/school/catalog.test.ts); the rest talks to PocketBase.
 */

export const COURSE_EXPAND = 'author,themes';
export const PATH_EXPAND = 'author,themes';
export const MONTAGE_EXPAND = 'owner,original_author,themes';
/** The public montages: featured first, then recent. */
export const MONTAGE_SORT = '-featured,-published_at';

export const DURATION_BANDS = {
  short: { max: 5 * 60_000 },
  medium: { min: 5 * 60_000, max: 15 * 60_000 },
  long: { min: 15 * 60_000 },
} as const;

// --- Pure -------------------------------------------------------------------------

/** Chapters as stored in the course (a JSON field), cleaned and in time order. */
export function parseChapters(value: unknown): ChapterSummary[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((c): c is ChapterSummary => !!c && typeof c.title === 'string' && Number.isFinite(c.at))
    .map(c => ({ title: c.title, at: c.at }))
    .sort((a, b) => a.at - b.at);
}

export function parseCheckpoints(value: unknown): CheckpointSummary[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((c): c is CheckpointSummary => !!c && typeof c.id === 'string' && Number.isFinite(c.at))
    .map(c => ({ id: c.id, title: String(c.title ?? ''), at: c.at }))
    .sort((a, b) => a.at - b.at);
}

export function parseParts(value: unknown): PartLine[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((p): p is PartLine => !!p && typeof p.type === 'string')
    .map(p => ({ type: p.type, label: String(p.label ?? p.type), count: Math.max(1, Number(p.count) || 1) }));
}

/**
 * Where playback stops for someone who may not read a premium course in full:
 * the end of the first chapter, i.e. the start of the second. With fewer than
 * two chapters there is no chapter boundary to stop at, so nothing is offered (0).
 * Null when there is no limit.
 */
export function previewLimit(access: 'free' | 'premium', chapters: ChapterSummary[], fullAccess: boolean): number | null {
  if (access !== 'premium' || fullAccess) return null;
  return chapters.length >= 2 ? chapters[1]!.at : 0;
}

interface Timed { t: number }
interface CuttableRecording {
  duration: number;
  events?: Timed[];
  snapshots?: Timed[];
  chapters?: Timed[];
  checkpoints?: Timed[];
  programs?: Record<string, unknown>;
  slides?: Record<string, Slide>;
  [key: string]: unknown;
}

/**
 * Drops from a recording everything after `until`, so that the part a visitor
 * may not watch never leaves the server. The snapshot at t = 0 stays, so the
 * player always has a state to start from. Of the compiled programs and
 * the slides, only those that what is left names are kept.
 */
export function cutRecording<T extends CuttableRecording>(recording: T, until: number): T {
  const keep = <E extends Timed>(list: E[] | undefined) => list?.filter(e => e.t <= until);
  const cut: CuttableRecording = { ...recording, duration: Math.min(recording.duration, until) };
  for (const key of ['events', 'snapshots', 'chapters', 'checkpoints'] as const) {
    if (recording[key]) cut[key] = keep(recording[key]);
  }
  if (recording.programs) {
    const named = new Set<unknown>();
    JSON.stringify([recording.initial, cut.events, cut.snapshots], (key, value) => {
      if (key === 'program') named.add(value);
      return value;
    });
    cut.programs = Object.fromEntries(Object.entries(recording.programs).filter(([id]) => named.has(id)));
  }
  if (recording.slides) cut.slides = usedSlides(recording.slides, [recording.initial, cut.events, cut.snapshots]);
  return cut as T;
}

/** Filter fragment for the workshop a content was made in. What was made before the 3D workshop has no value: it is Arduino. */
export function workshopFilter(workshop: string): string | null {
  if (workshop === 'design') return 'workshop = "design"';
  return workshop === 'arduino' ? 'workshop != "design"' : null;
}

/** Filter fragment for the duration bands of the catalog. */
export function durationFilter(band: string): string | null {
  switch (band) {
    case 'short': return `duration > 0 && duration < ${DURATION_BANDS.short.max}`;
    case 'medium': return `duration >= ${DURATION_BANDS.medium.min} && duration <= ${DURATION_BANDS.medium.max}`;
    case 'long': return `duration > ${DURATION_BANDS.long.min}`;
    default: return null;
  }
}

// --- Database ------------------------------------------------------------------------

// Small words of a question, in the two languages of the site.
const SMALL_WORDS = new Set((
  'a an and are be build can could create do does for from how i in is it learn like make me my of on or please should show teach that the this to use want what when where which with would you '
  + 'ai aide apprendre au aux avec ce ces cette comment construire créer dans de des du elle en es est et eux faire faut il je la le les ma me mes moi mon montre ne nous on ou où par pas peut peux plus pour pourquoi puis quand que quel quelle quels quelles qui quoi sa savoir se ses si son sont sur te toi ton tu un une utiliser vais veux voudrais vous'
).split(' '));

/** What to look for in a text: the text itself, or the words that matter when it reads like a question. */
export function searchTerms(search: string): string[] {
  const words = search.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const kept = words.filter(word => word.length > 1 && !SMALL_WORDS.has(word));
  if (!kept.length || words.length - kept.length < 2) return [search];
  // "capteurs" also finds "capteur".
  return [...new Set(kept.map(word => (word.length > 4 ? word.replace(/[sx]$/, '') : word)))].slice(0, 8);
}

/** Filter fragment of a text search: the words of the content, or the name of one of its themes.
 *  Courses, paths and montages share these fields. */
export const courseSearchFilter = (pb: PocketBase, search: string): string =>
  `(${searchTerms(search).map(q => pb.filter('title ~ {:q} || description ~ {:q} || themes.name ?~ {:q} || themes.name_fr ?~ {:q}', { q })).join(' || ')})`;

/** Filter of the public courses from the query of a catalog route. */
export function courseFilter(pb: PocketBase, q: Record<string, unknown>): string {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const where: string[] = ['status = "public"', LISTED];
  const add = (expr: string, params: Record<string, unknown>) => where.push(pb.filter(expr, params));

  const shelf = str(q.shelf);
  if (shelf === 'official') where.push('kind = "course"');
  else if (shelf === 'community') where.push('kind = "tutorial"');

  const search = str(q.q).slice(0, 100);
  if (search) where.push(courseSearchFilter(pb, search));
  if ((LEVELS as string[]).includes(str(q.level))) add('level = {:v}', { v: str(q.level) });
  if ((LANGUAGES as string[]).includes(str(q.language))) add('language = {:v}', { v: str(q.language) });
  if (str(q.board) === 'uno') add('board = {:v}', { v: 'uno' });
  if (str(q.theme)) add('themes.slug ?= {:v}', { v: str(q.theme) });
  // A course saved without an access value is a free one.
  if (str(q.access) === 'premium') where.push('access = "premium"');
  else if (str(q.access) === 'free') where.push('access != "premium"');
  const workshop = workshopFilter(str(q.workshop));
  if (workshop) where.push(workshop);
  const band = durationFilter(str(q.duration));
  if (band) where.push(`(${band})`);

  return where.join(' && ');
}

/** Filter of the public paths from the same query. Null when it uses something a path does not have: no path matches. */
export function pathFilter(pb: PocketBase, q: Record<string, unknown>): string | null {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  if (['workshop', 'language', 'duration', 'board'].some(key => str(q[key]))) return null;
  const where: string[] = ['status = "public"'];
  if (str(q.shelf) === 'official') where.push('kind != "tutorial"');
  else if (str(q.shelf) === 'community') where.push('kind = "tutorial"');
  const search = str(q.q).slice(0, 100);
  if (search) where.push(courseSearchFilter(pb, search));
  if (str(q.theme)) where.push(pb.filter('themes.slug ?= {:v}', { v: str(q.theme) }));
  if ((LEVELS as string[]).includes(str(q.level))) where.push(pb.filter('level = {:v}', { v: str(q.level) }));
  if (str(q.access) === 'premium') where.push('access = "premium"');
  else if (str(q.access) === 'free') where.push('access != "premium"');
  return where.join(' && ');
}

export async function findCourseBySlug(pb: PocketBase, slug: string): Promise<RecordModel> {
  try {
    return await pb.collection('courses').getFirstListItem(pb.filter('slug = {:slug}', { slug }), { expand: COURSE_EXPAND });
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
}

export async function findCourse(pb: PocketBase, id: string, expand = COURSE_EXPAND): Promise<RecordModel> {
  try {
    return await pb.collection('courses').getOne(id, { expand });
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
}

/** A course the caller may read, or a 404. */
export async function findReadableCourse(pb: PocketBase, id: string, user: RecordModel | null): Promise<RecordModel> {
  const course = await findCourse(pb, id);
  assertReadable(course as never, user);
  return course;
}

/** Whether the caller reads a premium course in full: its author and the administrators. Nobody can buy it yet (phase 2). */
export const hasFullAccess = (course: RecordModel, user: RecordModel | null): boolean =>
  isOwner(course as never, user) || isAdmin(user);

export function previewUntilFor(course: RecordModel, user: RecordModel | null): number | null {
  return previewLimit(course.access === 'premium' ? 'premium' : 'free', parseChapters(course.chapters), hasFullAccess(course, user));
}

export async function findProgress(pb: PocketBase, userId: string, courseId: string): Promise<RecordModel | null> {
  try {
    return await pb.collection('progress').getFirstListItem(pb.filter('user = {:u} && course = {:c}', { u: userId, c: courseId }));
  } catch {
    return null;
  }
}

/** Statistics of many courses, by slices so that the filter stays short. */
export async function courseStatsChunked(pb: PocketBase, ids: string[]) {
  const all = new Map<string, CourseStats>();
  for (let i = 0; i < ids.length; i += 40) {
    for (const [id, s] of await courseStats(pb, ids.slice(i, i + 40))) all.set(id, s);
  }
  return all;
}

/** Maps a comment; a removed one keeps its place in the thread but loses its content and author. */
export function toCommentView(comment: RecordModel): CommentView {
  const removed = !!comment.removed;
  return {
    id: comment.id,
    author: toPublicUser(removed ? null : comment.expand?.author),
    content: removed ? '' : comment.content,
    replyTo: comment.replyTo || null,
    removed,
    created: comment.created,
    updated: comment.updated,
  };
}

/** The active (not suspended) account of a username, or a 404. */
export async function findUserByUsername(pb: PocketBase, username: string): Promise<RecordModel> {
  const user = await pb.collection('users')
    .getFirstListItem(pb.filter('username = {:u}', { u: username }))
    .catch(() => null);
  if (!user || user.suspended) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  return user;
}
