/** "Useful / not useful": one review per account and course. `useful: null` removes it. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, user);
  if (isOwner(course, user)) throw createError({ statusCode: 403, statusMessage: 'Authors do not review their own course' });
  const body = await readBody<{ useful?: boolean | null }>(event);
  if (body?.useful !== null && typeof body?.useful !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'useful must be true, false or null' });
  }

  const filter = pb.filter('user = {:u} && course = {:c}', { u: user.id, c: course.id });
  const existing = await pb.collection('reviews').getFirstListItem(filter).catch(() => null);
  if (body.useful === null) {
    if (existing) await pb.collection('reviews').delete(existing.id);
  } else if (existing) {
    await pb.collection('reviews').update(existing.id, { useful: body.useful });
  } else {
    await pb.collection('reviews').create({ user: user.id, course: course.id, useful: body.useful });
  }

  const { useful, notUseful } = (await courseStats(pb, [course.id])).get(course.id)!;
  return { myReview: body.useful, useful, notUseful };
});
