/** Opens a chunked upload of the recording or of the voice of a course. */
export default defineEventHandler(async (event) => {
  const { pb, user, course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  const body = await readBody<{ file?: string; size?: number; type?: string; name?: string }>(event);
  if (body?.file !== 'recording' && body?.file !== 'audio') {
    throw createError({ statusCode: 400, statusMessage: 'file must be recording or audio' });
  }
  return await startUpload(pb, course, body.file, Number(body.size), String(body.type ?? '').slice(0, 100), String(body.name ?? body.file), isAdmin(user));
});
