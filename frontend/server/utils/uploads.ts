/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import { randomUUID } from 'node:crypto';
import { openAsBlob, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type { H3Event } from 'h3';
import type { ContentStatus, CourseEdit, MontageDetail } from '#shared/types/school';
import { CONTENT_STATUSES, MAX_ACCOUNT_BYTES, MAX_UPLOAD_BYTES, UPLOAD_CHUNK_BYTES } from '#shared/types/school';

/**
 * Helpers of the authoring routes: loading a course the caller may edit, its
 * "edit" shape, and the chunked uploads of recordings and voices.
 *
 * Uploads are assembled on disk, one folder per upload, so that a dropped
 * connection can resume from the last byte received instead of starting over.
 */

// --- Authoring ------------------------------------------------------------------

/** A course the caller may edit: its author or an administrator. 404 hides the others. */
export async function loadEditableCourse(event: H3Event, id: string) {
  const user = await requireUser(event);
  const pb = await adminPb();
  let course: RecordModel;
  try {
    course = await pb.collection('courses').getOne(id, { expand: 'author,themes' });
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  if (!isAdmin(user)) {
    if (!isOwner(course, user)) throw createError({ statusCode: 404, statusMessage: 'Not found' });
    if (course.status === 'removed') throw createError({ statusCode: 403, statusMessage: 'This content was removed' });
  }
  return { pb, user, course };
}

export async function toCourseEdit(pb: PocketBase, course: RecordModel): Promise<CourseEdit> {
  const card = await toCourseCards(pb, [course]);
  return {
    ...card[0]!,
    prerequisites: course.prerequisites ?? '',
    parts: course.parts ?? [],
    chapters: course.chapters ?? [],
    checkpoints: course.checkpoints ?? [],
    moderation_note: course.moderation_note ?? '',
    hasRecording: !!course.recording,
    hasAudio: !!course.audio,
    themeIds: course.themes ?? [],
  };
}

/** Reloads a course with its relations and maps it for the wizard. */
export async function reloadCourseEdit(pb: PocketBase, id: string): Promise<CourseEdit> {
  return toCourseEdit(pb, await pb.collection('courses').getOne(id, { expand: 'author,themes' }));
}

/** Keeps only valid theme ids, at most five (the field's limit). */
export async function checkedThemes(pb: PocketBase, value: unknown): Promise<string[]> {
  if (!Array.isArray(value)) return [];
  const ids = [...new Set(value.filter((v): v is string => typeof v === 'string'))].slice(0, 5);
  if (!ids.length) return [];
  const found = await pb.collection('themes').getFullList({
    filter: pb.filter(
      ids.map((_, i) => `id = {:t${i}}`).join(' || '),
      Object.fromEntries(ids.map((id, i) => [`t${i}`, id])),
    ),
    fields: 'id',
  });
  return found.map(t => t.id);
}

const isOnline = (record: RecordModel) => record.status === 'public' || record.status === 'unlisted';

/**
 * What to write with a change made by the author of a content that is online, or
 * is about to be again: the pre-sort runs as for a new one. Nothing when it stays
 * online; the review status when an administrator must look at it, who is told.
 * What the pre-sort refuses is not written at all.
 */
async function reviewed(pb: PocketBase, collection: 'courses' | 'montages', user: RecordModel, before: RecordModel, changes: Record<string, unknown>) {
  const input = collection === 'courses' ? tutorialInput : montageInput;
  const result = unheardVoice(before, await preSortChange(input(before, user.created), input({ ...before, ...changes }, user.created)));
  if (result.verdict === 'publish') return {};
  if (result.verdict === 'refuse') {
    throw createError({ statusCode: 422, statusMessage: 'This change cannot be published', data: { code: 'refused', reasons: result.reasons } });
  }
  await notifyAdmins(pb, { type: 'review', actor: user.id, title: String(changes.title ?? before.title), link: '/admin?tab=queue' });
  return { status: 'review', moderation_note: result.reasons.join(', ') };
}

/** The same, for a change of the content itself. Administrators change what they want. */
export async function reviewEdit(pb: PocketBase, collection: 'courses' | 'montages', user: RecordModel, before: RecordModel, changes: Record<string, unknown>) {
  return isAdmin(user) || !isOnline(before) ? {} : await reviewed(pb, collection, user, before, changes);
}

/**
 * What to write with a new voice. The pre-sort cannot listen: once a tutorial has been
 * published, a voice its author replaces is marked, wherever the tutorial is, and the
 * mark keeps it from going online until an administrator puts it there.
 */
export async function holdVoice(pb: PocketBase, user: RecordModel, course: RecordModel): Promise<Record<string, string>> {
  if (isAdmin(user) || !(course.published_at || isOnline(course) || course.status === 'review')) return {};
  if (!isOnline(course)) return { voice_unheard: 'true' };
  await notifyAdmins(pb, { type: 'review', actor: user.id, title: course.title, link: '/admin?tab=queue' });
  return { voice_unheard: 'true', status: 'review', moderation_note: 'voice-changed' };
}

/**
 * Applies a status change to a course or montage, with the rules of
 * mayChangeStatus. Administrators' changes are audited and may carry a note.
 */
export async function changeStatus(
  pb: PocketBase,
  user: RecordModel,
  collection: 'courses' | 'montages',
  record: RecordModel,
  to: string,
  note?: string,
) {
  if (!(CONTENT_STATUSES as string[]).includes(to)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown status' });
  }
  const admin = isAdmin(user);
  const kind = collection === 'montages' ? 'montage' : record.kind;
  if (!admin && !isOwner(record, user)) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  const allowed = mayChangeStatus({
    kind,
    from: record.status,
    to: to as ContentStatus,
    admin,
    everPublished: !!record.published_at,
  });
  if (!allowed) throw createError({ statusCode: 403, statusMessage: 'This change of status is not allowed' });

  const data: Record<string, unknown> = { status: to };
  if ((to === 'public' || to === 'unlisted') && !record.published_at) data.published_at = new Date().toISOString();
  if (admin && collection === 'courses' && (to === 'public' || to === 'unlisted')) data.voice_unheard = false;
  if (admin && typeof note === 'string') data.moderation_note = note.slice(0, 2000);
  // Taken offline, it may have become anything: it is looked at again before it returns.
  if (!admin && (to === 'public' || to === 'unlisted')) Object.assign(data, await reviewed(pb, collection, user, record, {}));
  const updated = await pb.collection(collection).update(record.id, data);
  if (admin) {
    await audit(pb, user, 'status', { type: collection === 'courses' ? 'course' : 'montage', id: record.id }, {
      from: record.status, to, note: data.moderation_note ?? null,
    });
  }
  if (to === 'public' && !record.published_at) await announcePublication(pb, collection, updated);
  // The author hears what an administrator decided.
  const online = to === 'public' || to === 'unlisted';
  const decision = to === 'removed' ? 'removed' : record.status !== 'review' ? null : online ? 'published' : 'refused';
  if (admin && decision) {
    const mine = collection === 'courses' ? '/me/contents' : '/me/montages';
    await notify(pb, record.author ?? record.owner, {
      type: decision, title: record.title, link: decision === 'published' ? contentLink(collection, updated) : mine,
      ...(isOwner(record, user) ? { actor: user.id } : {}),
    });
  }
  return updated;
}

// --- Montages ---------------------------------------------------------------------

/** A montage as its page shows it; hidden ones answer 404. */
export async function montageDetail(pb: PocketBase, id: string, user: RecordModel | null): Promise<MontageDetail> {
  let montage: RecordModel;
  try {
    montage = await pb.collection('montages').getOne(id, { expand: 'owner,original_author,themes' });
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  assertReadable(montage, user, 'montage');
  const canEdit = isOwner(montage, user);
  return {
    ...toMontageCard(montage),
    circuit: montage.circuit,
    canEdit,
    ...(canEdit || isAdmin(user) ? { moderation_note: montage.moderation_note ?? '' } : {}),
  };
}

/** A montage its owner may change. */
export async function loadOwnedMontage(pb: PocketBase, id: string, user: RecordModel): Promise<RecordModel> {
  let montage: RecordModel;
  try {
    montage = await pb.collection('montages').getOne(id);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  if (!isOwner(montage, user)) throw createError({ statusCode: 403, statusMessage: 'Not your montage' });
  if (montage.status === 'removed') throw createError({ statusCode: 403, statusMessage: 'This content was removed' });
  return montage;
}

// --- Chunked uploads ----------------------------------------------------------------

export type UploadFile = 'recording' | 'audio';

interface UploadMeta {
  id: string;
  /** The account whose space it takes. */
  owner: string;
  course: string;
  file: UploadFile;
  size: number;
  type: string;
  name: string;
  started: number;
}

const ROOT = join(tmpdir(), 'room-uploads');
const MAX_AGE_MS = 24 * 3600 * 1000;
/** Always left on the disk, which the database also writes to. */
const MIN_FREE_BYTES = 1024 * 1024 * 1024;
const ID_PATTERN = /^[0-9a-f-]{36}$/;

const folder = (id: string) => join(ROOT, id);

async function readMeta(id: string): Promise<UploadMeta | null> {
  // The id comes from the URL: refuse anything that is not one of ours before touching the disk.
  if (!ID_PATTERN.test(id)) return null;
  try {
    return JSON.parse(await fs.readFile(join(folder(id), 'meta.json'), 'utf8'));
  } catch {
    return null;
  }
}

async function receivedBytes(id: string): Promise<number> {
  try {
    return (await fs.stat(join(folder(id), 'data'))).size;
  } catch {
    return 0;
  }
}

export async function removeUpload(id: string) {
  if (ID_PATTERN.test(id)) await fs.rm(folder(id), { recursive: true, force: true });
}

/** What the courses of an account weigh, without the file about to be replaced. */
async function storedBytes(pb: PocketBase, owner: string, course: string, file: UploadFile): Promise<number> {
  const courses = await pb.collection('courses').getFullList({
    filter: pb.filter('author = {:owner}', { owner }), fields: 'id,recording_size,audio_size',
  });
  return courses.reduce((sum, one) => sum
    + (one.id === course && file === 'recording' ? 0 : one.recording_size || 0)
    + (one.id === course && file === 'audio' ? 0 : one.audio_size || 0), 0);
}

/**
 * Starts an upload; a previous one for the same course and file is dropped, as are
 * those older than 24 h. The space it announces is counted at once, so that several
 * uploads begun together cannot pass the limit of the account.
 */
export function startUpload(pb: PocketBase, course: RecordModel, file: UploadFile, size: number, type: string, name: string, unlimited: boolean) {
  return oneAtATime('uploads', async () => {
    if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_UPLOAD_BYTES[file]) {
      throw createError({ statusCode: 413, statusMessage: 'The file is empty or too large' });
    }
    await fs.mkdir(ROOT, { recursive: true });
    let waiting = 0;
    let ofOwner = 0;
    for (const entry of await fs.readdir(ROOT)) {
      const meta = await readMeta(entry);
      if (!meta || Date.now() - meta.started > MAX_AGE_MS || (meta.course === course.id && meta.file === file)) {
        await fs.rm(join(ROOT, entry), { recursive: true, force: true });
        continue;
      }
      waiting += meta.size - await receivedBytes(entry);
      if (meta.owner === course.author) ofOwner += meta.size;
    }
    if (!unlimited && ofOwner + size + await storedBytes(pb, course.author, course.id, file) > MAX_ACCOUNT_BYTES) {
      throw createError({ statusCode: 413, statusMessage: 'Your courses take all the space of your account', data: { code: 'account-full' } });
    }
    const disk = await fs.statfs(ROOT);
    // Twice: the file is here, then in the database, before this copy goes.
    if (disk.bavail * disk.bsize - waiting - 2 * size < MIN_FREE_BYTES) {
      console.error('[upload] refused: the disk is nearly full');
      throw createError({ statusCode: 503, statusMessage: 'No upload can be received for now' });
    }
    const id = randomUUID();
    const meta: UploadMeta = { id, owner: course.author, course: course.id, file, size, type, name: name.slice(0, 200), started: Date.now() };
    await fs.mkdir(folder(id), { recursive: true });
    await fs.writeFile(join(folder(id), 'meta.json'), JSON.stringify(meta));
    await fs.writeFile(join(folder(id), 'data'), '');
    return { uploadId: id, chunkSize: UPLOAD_CHUNK_BYTES, received: 0 };
  });
}

/** Forgets the uploads begun for a course that is deleted. */
export async function dropUploads(course: string) {
  for (const entry of await fs.readdir(ROOT).catch(() => [])) {
    if ((await readMeta(entry))?.course === course) await removeUpload(entry);
  }
}

/** The upload, checked to belong to this course. */
export async function findUpload(course: string, id: string) {
  const meta = await readMeta(id);
  if (!meta || meta.course !== course) throw createError({ statusCode: 404, statusMessage: 'Upload not found' });
  return { meta, received: await receivedBytes(id) };
}

/** Pieces sent at the same time are written one after the other: the second then has the wrong offset. */
export function appendChunk(course: string, id: string, offset: number, chunk: Buffer) {
  return oneAtATime(`upload:${id}`, async () => {
    const { meta, received } = await findUpload(course, id);
    if (offset !== received) {
      throw createError({ statusCode: 409, statusMessage: 'Wrong offset', data: { received } });
    }
    if (!chunk.length) throw createError({ statusCode: 400, statusMessage: 'Empty chunk' });
    if (received + chunk.length > meta.size) {
      throw createError({ statusCode: 413, statusMessage: 'More data than announced' });
    }
    await fs.appendFile(join(folder(id), 'data'), chunk);
    return { received: received + chunk.length };
  });
}

/** The assembled file, once every announced byte has arrived. It stays on the disk and is read as it is sent on. */
export async function openUpload(course: string, id: string, type: (meta: UploadMeta) => string) {
  const { meta, received } = await findUpload(course, id);
  if (received !== meta.size) {
    throw createError({ statusCode: 409, statusMessage: 'Upload incomplete', data: { received, size: meta.size } });
  }
  return { meta, blob: await openAsBlob(join(folder(id), 'data'), { type: type(meta) }) };
}

// --- Administration -----------------------------------------------------------------

/** Validated fields of a path from a request body; only the keys present are returned. */
export async function pathFields(pb: PocketBase, body: Record<string, any>, creating: boolean) {
  const data: Record<string, unknown> = {};
  if (typeof body.title === 'string' || creating) {
    const title = String(body.title ?? '').trim();
    if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });
    data.title = title;
  }
  if (typeof body.description === 'string') data.description = body.description.slice(0, 5000);
  if (body.level !== undefined) data.level = (['beginner', 'intermediate', 'advanced'] as string[]).includes(body.level) ? body.level : '';
  if (body.access !== undefined) data.access = body.access === 'premium' ? 'premium' : 'free';
  if (body.status !== undefined || creating) {
    data.status = (['draft', 'public', 'archived'] as string[]).includes(body.status) ? body.status : 'draft';
  }
  if (body.themes !== undefined) data.themes = await checkedThemes(pb, body.themes);
  if (body.featured !== undefined) data.featured = !!body.featured;
  if (body.order !== undefined) data.order = Number.isFinite(Number(body.order)) ? Math.trunc(Number(body.order)) : 0;

  // Courses keep the order they are sent in; ids that are not courses are dropped.
  const exists = async (ids: string[]) => {
    if (!ids.length) return [];
    const found = await pb.collection('courses').getFullList({
      filter: pb.filter(ids.map((_, i) => `id = {:c${i}}`).join(' || '), Object.fromEntries(ids.map((id, i) => [`c${i}`, id]))),
      fields: 'id',
    });
    const valid = new Set(found.map(c => c.id));
    return ids.filter(id => valid.has(id));
  };
  if (body.courses !== undefined) {
    const ids = Array.isArray(body.courses) ? [...new Set(body.courses.filter((v: unknown): v is string => typeof v === 'string'))] : [];
    data.courses = await exists(ids.slice(0, 50) as string[]);
  }
  if (body.final_project !== undefined) {
    data.final_project = typeof body.final_project === 'string' && body.final_project
      ? (await exists([body.final_project]))[0] ?? ''
      : '';
  }
  return data;
}

/** Shared by the create and update routes: validates the fields that are present. */
export function themeFields(body: Record<string, any>, creating: boolean) {
  const data: Record<string, unknown> = {};
  if (body.name !== undefined || creating) {
    const name = String(body.name ?? '').trim();
    if (!name || name.length > 60) throw createError({ statusCode: 400, statusMessage: 'A name of 1 to 60 characters is required' });
    data.name = name;
  }
  if (body.name_fr !== undefined) data.name_fr = String(body.name_fr).trim().slice(0, 60);
  if (body.slug !== undefined || creating) {
    const slug = String(body.slug || body.name || '').trim() ? slugify(String(body.slug || body.name)).slice(0, 60) : '';
    if (!slug) throw createError({ statusCode: 400, statusMessage: 'An address is required' });
    data.slug = slug;
  }
  if (body.description !== undefined) data.description = String(body.description).slice(0, 500);
  if (body.order !== undefined) data.order = Number.isFinite(Number(body.order)) ? Math.trunc(Number(body.order)) : 0;
  return data;
}
