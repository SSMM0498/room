import type { CommentView } from '#shared/types/school';

export default defineEventHandler(async (event): Promise<CommentView> => {
  const user = await requireVerified(event);
  const pb = await adminPb();
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, user);
  const body = await readBody<{ content?: string; replyTo?: string | null }>(event);

  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  if (!content || content.length > 2000) {
    throw createError({ statusCode: 400, statusMessage: 'A comment has 1 to 2000 characters' });
  }

  let answered = '';
  if (body.replyTo) {
    // One level of replies: the parent must itself be a top-level comment of this course.
    const parent = await pb.collection('comments').getOne(body.replyTo).catch(() => null);
    if (!parent || parent.course !== course.id || parent.replyTo || parent.removed) {
      throw createError({ statusCode: 400, statusMessage: 'Cannot reply to this comment' });
    }
    answered = parent.author;
  }

  accountRateLimit(`comment:${user.id}`, 15, 10 * 60_000);
  const created = await pb.collection('comments').create({
    author: user.id,
    course: course.id,
    content,
    replyTo: body.replyTo || '',
    removed: false,
  }, { expand: 'author' });
  const notice = { actor: user.id, title: course.title, link: contentLink('courses', course) };
  await notify(pb, answered, { type: 'reply', ...notice });
  // The author hears of every comment, but not twice when it answers one of theirs.
  if (course.author !== answered) await notify(pb, course.author, { type: 'comment', ...notice });
  return { ...toCommentView(created), replies: [] };
});
