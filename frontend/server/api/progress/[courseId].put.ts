import type { CourseProgress } from '#shared/types/school';

/** Saves where the learner is. Called regularly by the player, so it stays small. */
export default defineEventHandler(async (event): Promise<CourseProgress> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const course = await findReadableCourse(pb, getRouterParam(event, 'courseId')!, user);
  await assertUnlocked(pb, course, user);
  const body = await readBody<{ position?: number }>(event);
  if (typeof body?.position !== 'number' || !Number.isFinite(body.position)) {
    throw createError({ statusCode: 400, statusMessage: 'position must be a number of milliseconds' });
  }

  const position = body.position;
  // One at a time: an exercise passed at the same moment must not be written over.
  return oneAtATime(`progress:${user.id}:${course.id}`, async () => {
    const row = await findProgress(pb, user.id, course.id);
    const duration = course.duration ?? 0;
    const checkpoints = parseCheckpoints(course.checkpoints);
    const next = withCompletion(
      { duration, checkpoints },
      withPosition(toProgressState(row), position, duration),
    );
    const data = { ...next, completed_at: next.completed_at ?? '' };
    if (row) await pb.collection('progress').update(row.id, data);
    else await pb.collection('progress').create({ user: user.id, course: course.id, ...data });
    return toCourseProgress(next);
  });
});
