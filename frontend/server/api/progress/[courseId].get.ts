import type { CourseProgress } from '#shared/types/school';

export default defineEventHandler(async (event): Promise<CourseProgress | null> => {
  const user = await getUser(event);
  if (!user) return null;
  const row = await findProgress(await adminPb(), user.id, getRouterParam(event, 'courseId')!);
  return row ? toCourseProgress(toProgressState(row)) : null;
});
