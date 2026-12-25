/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
/**
 * Submits a tutorial to the Community. A recording is required; the pre-sort
 * decides whether it is published, held for review, or sent back.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ visibility?: string }>(event);
  const visibility = body?.visibility === 'unlisted' ? 'unlisted' : body?.visibility === 'public' ? 'public' : null;
  if (!visibility) throw createError({ statusCode: 400, statusMessage: 'Visibility must be public or unlisted' });

  const user = await requireVerified(event);
  const { pb, course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  if (course.kind !== 'tutorial') throw createError({ statusCode: 400, statusMessage: 'Only tutorials are submitted' });
  if (!isOwner(course, user)) throw createError({ statusCode: 403, statusMessage: 'Only the author submits' });
  if (!['draft', 'review'].includes(course.status)) throw createError({ statusCode: 409, statusMessage: 'This tutorial is already published' });
  if (!course.recording) throw createError({ statusCode: 422, statusMessage: 'A tutorial needs a recording' });
  await assertPublicationQuota(pb, user.id);

  const result = await runPreSort({
    title: course.title,
    description: course.description ?? '',
    duration: course.duration ?? 0,
    chapterCount: (course.chapters ?? []).length,
    partCount: (course.parts ?? []).length,
    eventCount: course.duration > 0 ? 1 : 0, // the real count was checked at upload; an empty one has no duration
    texts: [course.prerequisites ?? '', ...(course.chapters ?? []).map((c: any) => c.title)],
    authorAgeMs: accountAgeMs(user.created),
    subject: 'recording',
  });

  if (result.verdict === 'publish') {
    await pb.collection('courses').update(course.id, {
      status: visibility, published_at: new Date().toISOString(), moderation_note: '',
    });
    if (visibility === 'public' && !course.published_at) await announcePublication(pb, 'courses', course);
  } else if (result.verdict === 'review') {
    // The chosen visibility is applied by the administrator who approves it.
    await pb.collection('courses').update(course.id, { status: 'review', moderation_note: result.reasons.join(', ') });
    await notifyAdmins(pb, { type: 'review', actor: user.id, title: course.title, link: '/admin?tab=queue' });
  } else {
    await pb.collection('courses').update(course.id, { status: 'draft', moderation_note: result.reasons.join(', ') });
  }
  return result;
});
