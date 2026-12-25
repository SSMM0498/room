/** Where an interrupted upload stands, so the client can resume from there. */
export default defineEventHandler(async (event) => {
  const { course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  const { meta, received } = await findUpload(course.id, getRouterParam(event, 'uploadId')!);
  return { received, size: meta.size };
});
