/**
 * Serves the public pictures of the school: avatars and course thumbnails.
 *
 * Recordings and voices are not served here: their routes check who may read
 * them (/api/courses/:id/recording and /audio).
 */
const PUBLIC_FILES: Record<string, string[]> = {
  users: ['avatar'],
  courses: ['thumbnail'],
};

export default defineEventHandler(async (event) => {
  const { collection = '', recordId = '', filename = '' } = event.context.params ?? {};
  const fields = PUBLIC_FILES[collection];
  if (!fields || !recordId || !filename) throw createError({ statusCode: 404, statusMessage: 'File not found.' });

  const pb = await adminPb();
  let record;
  try {
    record = await pb.collection(collection).getOne(recordId);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'File not found.' });
  }
  if (!fields.some((field: string) => record[field] === filename)) {
    throw createError({ statusCode: 404, statusMessage: 'File not found.' });
  }
  if (collection === 'courses') assertReadable(record, await getUser(event));

  const thumb = getQuery(event).thumb as string | undefined;
  const response = await fetch(pb.files.getURL(record, filename, { thumb }));
  if (!response.ok || !response.body) throw createError({ statusCode: 404, statusMessage: 'File not found.' });

  const contentType = response.headers.get('content-type');
  if (contentType) setResponseHeader(event, 'Content-Type', contentType);
  setResponseHeader(event, 'Cache-Control', 'public, max-age=3600');
  return sendStream(event, response.body);
});
