import type { PreSortResponse } from '#shared/types/school';

/** Submits a path to the Community. The pre-sort publishes it, holds it for review, or sends it back. */
export default defineEventHandler(async (event): Promise<PreSortResponse> => {
  const user = await requireVerified(event);
  const id = getRouterParam(event, 'id')!;
  const body = await readBody<{ visibility?: string }>(event);
  const visibility = body?.visibility === 'unlisted' ? 'unlisted' : body?.visibility === 'public' ? 'public' : null;
  if (!visibility) throw createError({ statusCode: 400, statusMessage: 'Visibility must be public or unlisted' });

  return await oneAtATime('paths', async () => {
    const { pb, path } = await loadEditablePath(event, id);
    if (!isOwner(path, user)) throw createError({ statusCode: 403, statusMessage: 'Only the author submits' });
    if (pathKind(path) !== 'tutorial') throw createError({ statusCode: 400, statusMessage: 'Only Community paths are submitted' });
    if (!['draft', 'review'].includes(path.status)) throw createError({ statusCode: 409, statusMessage: 'This path is already published' });
    await assertPathReady(pb, path);
    if (!path.published_at) await assertPublicationQuota(pb, user.id);

    const result = await runPreSort(pathInput(path, user.created));
    const note = result.reasons.join(', ');
    if (result.verdict === 'publish') {
      await pb.collection('paths').update(id, { status: visibility, published_at: path.published_at || new Date().toISOString(), moderation_note: '' });
      if (visibility === 'public' && !path.published_at) await announcePublication(pb, 'paths', path);
    } else {
      await pb.collection('paths').update(id, { status: result.verdict === 'review' ? 'review' : 'draft', moderation_note: note });
      if (result.verdict === 'review') await notifyAdmins(pb, { type: 'review', actor: user.id, title: path.title, link: '/admin?tab=queue' });
    }
    return result;
  });
});
