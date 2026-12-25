import type { CommentView } from '#shared/types/school';

/** Only the author edits a comment. */
export default defineEventHandler(async (event): Promise<CommentView> => {
  const user = await requireVerified(event);
  const pb = await adminPb();
  const comment = await pb.collection('comments').getOne(getRouterParam(event, 'id')!).catch(() => null);
  if (!comment || comment.removed) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  if (comment.author !== user.id) throw createError({ statusCode: 403, statusMessage: 'Not your comment' });

  const body = await readBody<{ content?: string }>(event);
  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  if (!content || content.length > 2000) {
    throw createError({ statusCode: 400, statusMessage: 'A comment has 1 to 2000 characters' });
  }
  const updated = await pb.collection('comments').update(comment.id, { content }, { expand: 'author' });
  return toCommentView(updated);
});
