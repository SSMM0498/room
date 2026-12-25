import { MAX_RECORDING_BYTES } from '#shared/types/school';

/** Opens a chunked upload of the recording or of the voice of a course. */
export default defineEventHandler(async (event) => {
  const { course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  const body = await readBody<{ file?: string; size?: number; type?: string; name?: string }>(event);
  if (body?.file !== 'recording' && body?.file !== 'audio') {
    throw createError({ statusCode: 400, statusMessage: 'file must be recording or audio' });
  }
  const size = Number(body.size);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_RECORDING_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'The file is empty or too large' });
  }
  return await startUpload(course.id, body.file, size, String(body.type ?? ''), String(body.name ?? body.file));
});
