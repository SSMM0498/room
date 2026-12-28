import PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type { H3Event } from 'h3';
import type {
  CourseCard, CourseColor, CourseKind, ContentStatus, MontageCard, PathCard, PublicUser, SessionUser, Theme,
} from '#shared/types/school';
import { COMMUNITY_DAILY_LIMIT, COURSE_COLORS } from '#shared/types/school';

/**
 * The rules of the school, applied on the server.
 *
 * Routes identify the user from the session cookie, then read and write with
 * the superuser client (`adminPb`) after checking these rules. Records are
 * mapped to the shapes of shared/types/school.ts before they leave the server.
 */

// --- Who is calling -----------------------------------------------------------

/**
 * The signed-in account, read fresh from the database (role, suspension and
 * verification may have changed since the session cookie was issued), or null.
 */
export async function getUser(event: H3Event): Promise<RecordModel | null> {
  if (event.context.schoolUser !== undefined) return event.context.schoolUser;
  const pb = await createPocketBaseInstance(event);
  const user = event.context.authFailed ? null : await accountOfToken(pb.authStore.token);
  event.context.schoolUser = user;
  return user;
}

/**
 * The account a session token belongs to, or null. The database checks the token's
 * signature: whatever else the cookie says (the id, the expiry date) can be
 * written by anyone. A session that was signed out is refused (revoked.ts).
 */
export async function accountOfToken(token: string): Promise<RecordModel | null> {
  if (!token) return null;
  try {
    const session = new PocketBase(useRuntimeConfig().POCKETBASE_URL);
    session.authStore.save(token);
    const { record } = await session.collection('users').authRefresh();
    if (await isRevoked(token)) return null;
    const user = await (await adminPb()).collection('users').getOne(record.id);
    return user.suspended ? null : user;
  } catch {
    return null;
  }
}

export async function requireUser(event: H3Event): Promise<RecordModel> {
  const user = await getUser(event);
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Authentication required' });
  return user;
}

/** Publishing and commenting need a verified e-mail address. */
export async function requireVerified(event: H3Event): Promise<RecordModel> {
  const user = await requireUser(event);
  if (!user.verified) throw createError({ statusCode: 403, statusMessage: 'E-mail address not verified' });
  return user;
}

export async function requireAdmin(event: H3Event): Promise<RecordModel> {
  const user = await requireUser(event);
  if (!isAdmin(user)) throw createError({ statusCode: 403, statusMessage: 'Administrators only' });
  return user;
}

export const isAdmin = (user: RecordModel | null | undefined): boolean => user?.role === 'admin';

// --- Visibility -------------------------------------------------------------------

/**
 * Whether a course, a tutorial or a montage may be read. Public and unlisted
 * ones by anyone with the link; the others by their author and administrators.
 * A montage still in "My montages" (draft) is readable with its link too:
 * the montages of a free account are public.
 */
export function canRead(
  record: RecordModel | { status: ContentStatus; author?: string; owner?: string },
  user: RecordModel | null,
  kind: 'course' | 'montage' = 'course',
): boolean {
  if (record.status === 'public' || record.status === 'unlisted') return true;
  if (kind === 'montage' && record.status === 'draft') return true;
  if (!user) return false;
  if (isAdmin(user)) return true;
  if (record.status === 'removed') return false;
  return (record.author ?? record.owner) === user.id;
}

export function isOwner(record: RecordModel | { author?: string; owner?: string }, user: RecordModel | null): boolean {
  return !!user && (record.author ?? record.owner) === user.id;
}

/** Throws a 404 rather than a 403, so that hidden content does not reveal itself. */
export function assertReadable(record: Parameters<typeof canRead>[0], user: RecordModel | null, kind?: 'course' | 'montage') {
  if (!canRead(record, user, kind)) throw createError({ statusCode: 404, statusMessage: 'Not found' });
}

// --- Mapping --------------------------------------------------------------------

export function fileUrl(record: RecordModel, field: string, thumb?: string): string | null {
  const name = record[field];
  if (!name) return null;
  const query = thumb ? `?thumb=${encodeURIComponent(thumb)}` : '';
  return `/api/files/${record.collectionName}/${record.id}/${encodeURIComponent(name)}${query}`;
}

export function toPublicUser(user: RecordModel | undefined | null): PublicUser {
  if (!user) return { id: '', username: 'deleted', name: '', face: { color: 'slate', eyes: 'calm', mouth: 'flat' }, bio: '' };
  return {
    id: user.id,
    username: user.username ?? '',
    name: user.name ?? '',
    face: toFace(user.face) ?? defaultFace(user.id),
    bio: user.bio ?? '',
  };
}

export function toSessionUser(user: RecordModel): SessionUser {
  return {
    ...toPublicUser(user),
    email: user.email,
    verified: !!user.verified,
    role: user.role === 'admin' ? 'admin' : 'learner',
    language: user.language === 'fr' || user.language === 'en' ? user.language : null,
    created: user.created,
  };
}

export function toTheme(theme: RecordModel): Theme {
  return { id: theme.id, slug: theme.slug, name: theme.name, name_fr: theme.name_fr ?? '' };
}

export type CourseStats = CourseCard['stats'];
const emptyStats = (): CourseStats => ({ learners: 0, completed: 0, useful: 0, notUseful: 0 });

/** Learners, completions and reviews of the given courses, in two queries. */
export async function courseStats(pb: PocketBase, courseIds: string[]): Promise<Map<string, CourseStats>> {
  const stats = new Map<string, CourseStats>(courseIds.map(id => [id, emptyStats()]));
  if (!courseIds.length) return stats;
  const filter = courseIds.map((_, i) => `course = {:c${i}}`).join(' || ');
  const params = Object.fromEntries(courseIds.map((id, i) => [`c${i}`, id]));
  const [progress, reviews] = await Promise.all([
    pb.collection('progress').getFullList({ filter: pb.filter(filter, params), fields: 'course,completed' }),
    pb.collection('reviews').getFullList({ filter: pb.filter(filter, params), fields: 'course,useful' }),
  ]);
  for (const row of progress) {
    const s = stats.get(row.course);
    if (!s) continue;
    s.learners++;
    if (row.completed) s.completed++;
  }
  for (const row of reviews) {
    const s = stats.get(row.course);
    if (!s) continue;
    if (row.useful) s.useful++;
    else s.notUseful++;
  }
  return stats;
}

/** A colour of the cards, or null for anything else. */
export const toCourseColor = (value: unknown): CourseColor | null => COURSE_COLORS.find(color => color === value) ?? null;

/** Expects the record expanded with `author,themes`. */
export function toCourseCard(course: RecordModel, stats?: CourseStats): CourseCard {
  return {
    id: course.id,
    slug: course.slug,
    title: course.title,
    description: course.description ?? '',
    kind: course.kind,
    type: course.type || 'single',
    workshop: course.workshop === 'design' ? 'design' : 'arduino',
    access: course.access === 'premium' ? 'premium' : 'free',
    status: course.status,
    level: course.level || null,
    language: course.language || null,
    board: 'uno',
    themes: (course.expand?.themes ?? []).map(toTheme),
    duration: course.duration ?? 0,
    author: toPublicUser(course.expand?.author),
    color: toCourseColor(course.color),
    featured: !!course.featured,
    published_at: course.published_at || null,
    created: course.created,
    stats: stats ?? emptyStats(),
  };
}

export async function toCourseCards(pb: PocketBase, courses: RecordModel[]): Promise<CourseCard[]> {
  const stats = await courseStats(pb, courses.map(c => c.id));
  return courses.map(c => toCourseCard(c, stats.get(c.id)));
}

/** Expects the record expanded with `author,themes`. */
export function toPathCard(path: RecordModel): PathCard {
  return {
    id: path.id,
    slug: path.slug,
    title: path.title,
    description: path.description ?? '',
    kind: pathKind(path),
    access: path.access === 'premium' ? 'premium' : 'free',
    status: path.status,
    level: path.level || null,
    themes: (path.expand?.themes ?? []).map(toTheme),
    featured: !!path.featured,
    courseCount: membersOf(path).length,
    author: path.expand?.author ? toPublicUser(path.expand.author) : null,
    inOrder: !!path.in_order,
    published_at: path.published_at || null,
    created: path.created,
  };
}

/** Expects the record expanded with `owner,original_author,themes`. */
export function toMontageCard(montage: RecordModel): MontageCard {
  const workshop = workshopOf(montage);
  const document = montage.circuit as { parts?: unknown[]; items?: Array<{ parent?: string }> } | null;
  // Of a 3D model, the objects one can pick: what is inside a group is not counted.
  const parts = workshop === 'design' ? document?.items?.filter?.(item => !item?.parent) : document?.parts;
  return {
    id: montage.id,
    title: montage.title,
    description: montage.description ?? '',
    status: montage.status,
    owner: toPublicUser(montage.expand?.owner),
    originalAuthor: montage.original_author ? toPublicUser(montage.expand?.original_author) : null,
    copiedFrom: montage.copied_from || null,
    themes: (montage.expand?.themes ?? []).map(toTheme),
    featured: !!montage.featured,
    partCount: Array.isArray(parts) ? parts.length : 0,
    workshop,
    published_at: montage.published_at || null,
    created: montage.created,
    updated: montage.updated,
  };
}

// --- Writing ----------------------------------------------------------------------

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100) || 'untitled';
}

/** A slug drawn from the title, made unique in the collection. */
export async function uniqueSlug(pb: PocketBase, collection: 'courses' | 'paths', title: string, exceptId?: string): Promise<string> {
  const base = slugify(title);
  for (let i = 1; i < 1000; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const filter = exceptId
      ? pb.filter('slug = {:slug} && id != {:id}', { slug, id: exceptId })
      : pb.filter('slug = {:slug}', { slug });
    const found = await pb.collection(collection).getList(1, 1, { filter, fields: 'id' });
    if (found.totalItems === 0) return slug;
  }
  throw createError({ statusCode: 500, statusMessage: 'Could not find a free address' });
}

/** Community publications (tutorials, montages and paths) submitted in the last 24 hours. */
export async function assertPublicationQuota(pb: PocketBase, userId: string) {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString().replace('T', ' ');
  const filter = (field: string) => pb.filter(`${field} = {:user} && published_at >= {:since}`, { user: userId, since });
  const [tutorials, montages, paths] = await Promise.all([
    pb.collection('courses').getList(1, 1, { filter: `${filter('author')} && kind = "tutorial"`, fields: 'id' }),
    pb.collection('montages').getList(1, 1, { filter: `${filter('owner')} && status != "draft"`, fields: 'id' }),
    pb.collection('paths').getList(1, 1, { filter: `${filter('author')} && kind = "tutorial"`, fields: 'id' }),
  ]);
  if (tutorials.totalItems + montages.totalItems + paths.totalItems >= COMMUNITY_DAILY_LIMIT) {
    throw createError({ statusCode: 429, statusMessage: `At most ${COMMUNITY_DAILY_LIMIT} publications per day` });
  }
}

const MAX_MONTAGES = 300;
/** A montage weighs up to 2 MB: they are counted, and may not be made in a loop. */
export async function assertMontageQuota(pb: PocketBase, userId: string) {
  accountRateLimit(`montage:${userId}`, 60, 3600_000);
  const mine = await pb.collection('montages').getList(1, 1, { filter: pb.filter('owner = {:u}', { u: userId }), fields: 'id' });
  if (mine.totalItems >= MAX_MONTAGES) {
    throw createError({ statusCode: 429, statusMessage: `At most ${MAX_MONTAGES} creations per account`, data: { code: 'too-many' } });
  }
}

/** Every administration action is logged: who, what, when. */
export async function audit(
  pb: PocketBase,
  actor: RecordModel,
  action: string,
  target?: { type: string; id: string },
  details?: Record<string, unknown>,
) {
  await pb.collection('audit_log').create({
    actor: actor.id,
    action,
    target_type: target?.type ?? '',
    target_id: target?.id ?? '',
    details: details ?? null,
  });
}

/** Statuses an author may set on their own content, from each status. */
export function authorMayMove(kind: CourseKind | 'montage', from: ContentStatus, to: ContentStatus): boolean {
  if (from === 'removed') return false; // only an administrator brings it back
  if (to === 'removed' || to === 'review') return false; // set by the pre-sort or an administrator
  if (kind === 'course') return false; // the official catalog is edited by administrators
  return ['draft', 'public', 'unlisted', 'archived'].includes(to);
}

/** Reads a positive integer query parameter, with bounds. */
export function intQuery(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
