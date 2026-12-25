import type { H3Event } from 'h3';
import type { RecordModel } from 'pocketbase';

/**
 * Submits a tutorial to the Community. A recording is required; the pre-sort
 * decides whether it is published, held for review, or sent back.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ visibility?: string }>(event);
  const visibility = body?.visibility === 'unlisted' ? 'unlisted' : body?.visibility === 'public' ? 'public' : null;
  if (!visibility) throw createError({ statusCode: 400, statusMessage: 'Visibility must be public or unlisted' });

  const user = await requireVerified(event);
  const id = getRouterParam(event, 'id')!;
  return await oneAtATime(`courses:${id}`, () => submit(event, user, id, visibility));
});

async function submit(event: H3Event, user: RecordModel, id: string, visibility: 'public' | 'unlisted') {
  const { pb, course } = await loadEditableCourse(event, id);
  if (course.kind !== 'tutorial') throw createError({ statusCode: 400, statusMessage: 'Only tutorials are submitted' });
  if (!isOwner(course, user)) throw createError({ statusCode: 403, statusMessage: 'Only the author submits' });
  if (!['draft', 'review'].includes(course.status)) throw createError({ statusCode: 409, statusMessage: 'This tutorial is already published' });
  if (!course.recording) throw createError({ statusCode: 422, statusMessage: 'A tutorial needs a recording' });
  await assertPublicationQuota(pb, user.id);

  const result = unheardVoice(course, await runPreSort(tutorialInput(course, user.created)));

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
}
