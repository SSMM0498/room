import type { CommentView } from '#shared/types/school';

/** Top-level comments, oldest first, each with its replies (a single level). */
export default defineEventHandler(async (event): Promise<CommentView[]> => {
  const pb = await adminPb();
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, await getUser(event));
  const rows = await pb.collection('comments').getFullList({
    filter: pb.filter('course = {:c}', { c: course.id }),
    sort: 'created',
    expand: 'author',
    batch: 200,
  });
  const views = rows.map(toCommentView);
  const top = views.filter(v => !v.replyTo).map(v => ({ ...v, replies: [] as CommentView[] }));
  const byId = new Map(top.map(t => [t.id, t]));
  for (const view of views) {
    if (view.replyTo) byId.get(view.replyTo)?.replies.push(view);
  }
  return top;
});
