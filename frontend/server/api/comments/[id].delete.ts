/**
 * The author deletes their comment for good. An administrator removes someone
 * else's: the comment stays in its thread, marked removed, and the act is logged.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const comment = await pb.collection('comments').getOne(getRouterParam(event, 'id')!).catch(() => null);
  if (!comment) throw createError({ statusCode: 404, statusMessage: 'Not found' });

  if (comment.author === user.id) {
    await pb.collection('comments').delete(comment.id);
  } else if (isAdmin(user)) {
    await pb.collection('comments').update(comment.id, { removed: true });
    await audit(pb, user, 'comment.remove', { type: 'comment', id: comment.id }, { course: comment.course, author: comment.author });
  } else {
    throw createError({ statusCode: 403, statusMessage: 'Not your comment' });
  }
  return { ok: true };
});
