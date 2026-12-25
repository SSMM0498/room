/**
 * The voice of a course, streamed with Range support so that the <audio>
 * element can seek without downloading the whole file.
 *
 * Phase 1 does not cut the voice of a premium preview (only the recording is
 * cut): a cut would need re-encoding. The player stops at `previewUntil` anyway.
 */
export default defineEventHandler(async (event) => {
  const pb = await adminPb();
  const user = await getUser(event);
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, user);
  if (!course.audio) throw createError({ statusCode: 404, statusMessage: 'No audio' });

  const range = getRequestHeader(event, 'range');
  const response = await fetch(pb.files.getURL(course, course.audio), range ? { headers: { Range: range } } : undefined);
  if (!response.ok && response.status !== 206) throw createError({ statusCode: 404, statusMessage: 'No audio' });

  setResponseStatus(event, response.status);
  for (const name of ['content-type', 'content-length', 'content-range']) {
    const value = response.headers.get(name);
    if (value) setResponseHeader(event, name, value);
  }
  setResponseHeader(event, 'Accept-Ranges', 'bytes');
  setResponseHeader(event, 'Cache-Control', 'private, max-age=300');
  return sendStream(event, response.body!);
});
