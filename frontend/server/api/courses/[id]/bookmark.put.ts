/** Saves a course for later, or takes it out: `{ saved: boolean }`. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const id = getRouterParam(event, 'id')!;
  const body = await readBody<{ saved?: boolean }>(event);
  if (typeof body?.saved !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'saved must be true or false' });

  const filter = pb.filter('user = {:u} && course = {:c}', { u: user.id, c: id });
  const existing = (await pb.collection('bookmarks').getList(1, 1, { filter })).items[0];
  if (!body.saved) {
    // No check on the course: one that was withdrawn can still be taken out.
    if (existing) await pb.collection('bookmarks').delete(existing.id);
  } else if (!existing) {
    const course = await findReadableCourse(pb, id, user);
    await pb.collection('bookmarks').create({ user: user.id, course: course.id });
  }
  return { saved: body.saved };
});
