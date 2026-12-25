/** Deletes a course or tutorial. An administrator's deletion is audited. */
export default defineEventHandler(async (event) => {
  const { pb, user, course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  await pb.collection('courses').delete(course.id);
  await dropUploads(course.id);
  if (isAdmin(user)) {
    await audit(pb, user, 'course.delete', { type: 'course', id: course.id }, { title: course.title, author: course.author });
  }
  return { ok: true };
});
