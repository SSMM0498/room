/**
 * Saves an attempt: one per instant of the course, so taking control again at
 * the same instant updates the same attempt.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const course = await readableCourse(pb, getRouterParam(event, 'id')!, user);
  const body = await readBody<{ at?: unknown; montage?: unknown }>(event);
  const at = Math.round(Number(body?.at));
  if (!Number.isFinite(at) || at < 0) throw createError({ statusCode: 400, statusMessage: 'Invalid instant' });
  // An attempt on a 3D course is a model: it is checked, and only what the workshop knows is kept.
  let montage = body.montage;
  if (workshopOf(course) === 'design') {
    const checked = validateDesignDocument(montage);
    if ('problem' in checked) throw createError({ statusCode: 400, statusMessage: 'Invalid montage', data: { code: checked.problem } });
    montage = checked.document;
  } else {
    assertMontage(montage);
  }

  const existing = await pb.collection('attempts').getList(1, 1, {
    filter: pb.filter('owner = {:owner} && course = {:course} && at = {:at}', { owner: user.id, course: course.id, at }),
  });
  const record = existing.items[0]
    ? await pb.collection('attempts').update(existing.items[0].id, { montage })
    : await (async () => {
        const count = await pb.collection('attempts').getList(1, 1, {
          filter: pb.filter('owner = {:owner} && course = {:course}', { owner: user.id, course: course.id }),
          fields: 'id',
        });
        if (count.totalItems >= 100) throw createError({ statusCode: 429, statusMessage: 'Too many attempts on this course' });
        const all = await pb.collection('attempts').getList(1, 1, { filter: pb.filter('owner = {:owner}', { owner: user.id }), fields: 'id' });
        if (all.totalItems >= 500) throw createError({ statusCode: 429, statusMessage: 'Too many attempts on this account' });
        return pb.collection('attempts').create({ owner: user.id, course: course.id, at, montage });
      })();
  return toAttemptView(record);
});
