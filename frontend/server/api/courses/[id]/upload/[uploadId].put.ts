/** Receives one chunk, at the offset the client believes the upload has reached. */
export default defineEventHandler(async (event) => {
  const { course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  const offset = Number.parseInt(String(getQuery(event).offset ?? ''), 10);
  if (!Number.isFinite(offset) || offset < 0) throw createError({ statusCode: 400, statusMessage: 'offset is required' });
  const raw = await readRawBody(event, false);
  const chunk = raw ? Buffer.from(raw) : Buffer.alloc(0);
  return await appendChunk(course.id, getRouterParam(event, 'uploadId')!, offset, chunk);
});
