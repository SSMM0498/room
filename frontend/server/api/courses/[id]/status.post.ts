/** Moves a course or tutorial to another status, within the rules of its role. */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ status?: string; note?: string }>(event);
  const { pb, user, course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  await changeStatus(pb, user, 'courses', course, String(body?.status ?? ''), body?.note);
  return await reloadCourseEdit(pb, course.id);
});
