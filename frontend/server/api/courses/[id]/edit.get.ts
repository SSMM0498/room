/** The course as its author edits it (status, moderation note, recording state). */
export default defineEventHandler(async (event) => {
  const { pb, course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  return await toCourseEdit(pb, course);
});
