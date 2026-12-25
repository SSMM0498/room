/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import { LANGUAGES, LEVELS } from '#shared/types/school';

/** Creates a draft: a tutorial (verified account) or an official course (administrator). */
export default defineEventHandler(async (event) => {
  const body = await readBody<Record<string, any>>(event) ?? {};
  const kind = body.kind === 'course' ? 'course' : body.kind === 'tutorial' ? 'tutorial' : null;
  if (!kind) throw createError({ statusCode: 400, statusMessage: 'Unknown kind' });
  const user = kind === 'course' ? await requireAdmin(event) : await requireVerified(event);

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });
  const description = typeof body.description === 'string' ? body.description.slice(0, 5000) : '';
  const prerequisites = typeof body.prerequisites === 'string' ? body.prerequisites.slice(0, 2000) : '';
  const level = (LEVELS as string[]).includes(body.level) ? body.level : '';
  const language = (LANGUAGES as string[]).includes(body.language) ? body.language : '';

  const pb = await adminPb();
  if (!isAdmin(user)) {
    accountRateLimit(`course:${user.id}`, 30, 3600_000);
    const mine = await pb.collection('courses').getList(1, 1, { filter: pb.filter('author = {:u}', { u: user.id }), fields: 'id' });
    if (mine.totalItems >= 200) throw createError({ statusCode: 429, statusMessage: 'At most 200 tutorials per account' });
  }
  const course = await pb.collection('courses').create({
    title,
    slug: await uniqueSlug(pb, 'courses', title),
    description,
    prerequisites,
    author: user.id,
    kind,
    // Only an administrator sets the access; tutorials are always free.
    access: kind === 'course' && isAdmin(user) && body.access === 'premium' ? 'premium' : 'free',
    status: 'draft',
    level,
    language,
    board: 'uno',
    type: body.type === 'live' ? 'live' : 'single',
    themes: await checkedThemes(pb, body.themes),
    color: toCourseColor(body.color) ?? '',
    duration: 0,
  });
  if (kind === 'course') await audit(pb, user, 'course.create', { type: 'course', id: course.id }, { title });
  return { id: course.id, slug: course.slug };
});
