import type { CourseProgress } from '#shared/types/school';

/** A learner passed or skipped a checkpoint of the course. */
export default defineEventHandler(async (event): Promise<CourseProgress> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const course = await findReadableCourse(pb, getRouterParam(event, 'courseId')!, user);
  await assertUnlocked(pb, course, user);
  const body = await readBody<{ id?: string; result?: string }>(event);

  const checkpoints = parseCheckpoints(course.checkpoints);
  if (typeof body?.id !== 'string' || !checkpoints.some(c => c.id === body.id)) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown checkpoint' });
  }
  if (body.result !== 'passed' && body.result !== 'skipped') {
    throw createError({ statusCode: 400, statusMessage: 'result must be "passed" or "skipped"' });
  }

  const { id, result } = body;
  // One at a time: the player saves the position in the same record.
  return oneAtATime(`progress:${user.id}:${course.id}`, async () => {
    const row = await findProgress(pb, user.id, course.id);
    const next = withCompletion(
      { duration: course.duration ?? 0, checkpoints },
      withCheckpoint(toProgressState(row), id, result),
    );
    const data = { ...next, completed_at: next.completed_at ?? '' };
    if (row) await pb.collection('progress').update(row.id, data);
    else await pb.collection('progress').create({ user: user.id, course: course.id, ...data });
    return toCourseProgress(next);
  });
});
