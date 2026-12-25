/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import { LANGUAGES, LEVELS } from '#shared/types/school';

/**
 * Edits the details of a course or tutorial. JSON, or multipart when a
 * thumbnail is sent. `access` and `featured` are for administrators.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!;
  const { pb, user, course } = await loadEditableCourse(event, id);
  const admin = isAdmin(user);

  const fields: Record<string, any> = {};
  let thumbnail: { data: Buffer; type?: string; filename?: string } | undefined;
  const contentType = getRequestHeader(event, 'content-type') ?? '';
  if (contentType.startsWith('multipart/')) {
    for (const part of await readMultipartFormData(event) ?? []) {
      if (part.name === 'thumbnail' && part.filename) thumbnail = part;
      else if (part.name) fields[part.name] = part.name === 'themes' ? safeJson(part.data.toString('utf8')) : part.data.toString('utf8');
    }
  } else {
    Object.assign(fields, await readBody(event) ?? {});
  }

  const data: Record<string, any> = {};
  if (typeof fields.title === 'string') {
    const title = fields.title.trim();
    if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });
    data.title = title;
    // A published address must not move under the readers' feet.
    if (course.status === 'draft' && title !== course.title) data.slug = await uniqueSlug(pb, 'courses', title, course.id);
  }
  if (typeof fields.description === 'string') data.description = fields.description.slice(0, 5000);
  if (typeof fields.prerequisites === 'string') data.prerequisites = fields.prerequisites.slice(0, 2000);
  if (fields.level !== undefined) data.level = (LEVELS as string[]).includes(fields.level) ? fields.level : '';
  if (fields.language !== undefined) data.language = (LANGUAGES as string[]).includes(fields.language) ? fields.language : '';
  if (fields.themes !== undefined) data.themes = await checkedThemes(pb, fields.themes);
  if (admin && fields.access !== undefined && course.kind === 'course') {
    data.access = fields.access === 'premium' ? 'premium' : 'free';
  }
  if (admin && fields.featured !== undefined) data.featured = fields.featured === true || fields.featured === 'true';

  if (thumbnail) {
    const form = new FormData();
    for (const [key, value] of Object.entries(data)) {
      if (Array.isArray(value)) value.forEach(v => form.append(key, v));
      else form.append(key, String(value));
    }
    if (!data.themes && fields.themes !== undefined) form.append('themes', '');
    form.append('thumbnail', new File([new Uint8Array(thumbnail.data)], thumbnail.filename ?? 'thumbnail', { type: thumbnail.type }));
    await pb.collection('courses').update(course.id, form);
  } else if (Object.keys(data).length) {
    await pb.collection('courses').update(course.id, data);
  }

  if (admin && course.author !== user.id) {
    await audit(pb, user, 'course.update', { type: 'course', id: course.id }, { fields: Object.keys(data) });
  }
  return await reloadCourseEdit(pb, course.id);
});

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}
