import { Readable } from 'node:stream';
import { createGzip } from 'node:zlib';

/**
 * The recording of a course (the JSON document the player replays).
 *
 * Someone who may not read a premium course in full gets it cut at the end of
 * the first chapter: the rest is removed here, not hidden by the page.
 */
export default defineEventHandler(async (event) => {
  const pb = await adminPb();
  const user = await getUser(event);
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, user);
  await assertUnlocked(pb, course, user);
  if (!course.recording) throw createError({ statusCode: 404, statusMessage: 'No recording' });

  const response = await fetch(pb.files.getURL(course, course.recording));
  if (!response.ok) throw createError({ statusCode: 404, statusMessage: 'No recording' });

  const until = previewUntilFor(course, user);
  setResponseHeader(event, 'Content-Type', 'application/json');
  if (until === null) {
    // A course kept for a path may be locked for the next person: no shared copy.
    setResponseHeader(event, 'Cache-Control', course.status === 'public' && course.access !== 'premium' && !course.only_in ? 'public, max-age=300' : 'private, max-age=300');
    // Eight to twelve times smaller.
    setResponseHeader(event, 'Vary', 'Accept-Encoding');
    if (!/\bgzip\b/.test(getRequestHeader(event, 'accept-encoding') ?? '')) return sendStream(event, response.body!);
    setResponseHeader(event, 'Content-Encoding', 'gzip');
    const file = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
    const zipped = createGzip();
    // A file cut on its way must not look like a whole one.
    file.on('error', error => zipped.destroy(error));
    // Whoever leaves before the end does not keep the file open.
    event.node.res.once('close', () => file.destroy());
    return sendStream(event, file.pipe(zipped));
  }
  setResponseHeader(event, 'Cache-Control', 'private, no-store');
  const cut = cutRecording(await response.json(), until);
  // The voice sent with it is cut too: its layout is the one of what is left.
  if (cut.voice) cut.voice = (await previewVoice(pb, course, until))?.pieces ?? [];
  return cut;
});
