import { Readable } from 'node:stream';

/**
 * The voice of a course, streamed with Range support so that the <audio>
 * element can seek without downloading the whole file.
 *
 * Someone who may not read a premium course in full gets the voice of its first
 * chapter only, always whole: a player accepts an answer that ignores its Range.
 */
export default defineEventHandler(async (event) => {
  const pb = await adminPb();
  const user = await getUser(event);
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, user);
  await assertUnlocked(pb, course, user);
  if (!course.audio) throw createError({ statusCode: 404, statusMessage: 'No audio' });

  const until = previewUntilFor(course, user);
  if (until !== null) {
    const cut = await previewVoice(pb, course, until);
    if (!cut) throw createError({ statusCode: 404, statusMessage: 'No audio' });
    setResponseHeader(event, 'Content-Type', course.audio.endsWith('.ogg') ? 'audio/ogg' : 'audio/webm');
    setResponseHeader(event, 'Content-Length', cut.ranges.reduce((sum, [start, end]) => sum + end - start, 0));
    setResponseHeader(event, 'Cache-Control', 'private, no-store');
    const url = pb.files.getURL(course, course.audio);
    return sendStream(event, Readable.from((async function* () {
      for (const [start, end] of cut.ranges) {
        const part = await fetch(url, { headers: { Range: `bytes=${start}-${end - 1}` } });
        // Anything but the part asked for would be the whole voice.
        if (part.status !== 206) throw new Error('The voice could not be read in part');
        const reader = part.body!.getReader();
        for (let piece = await reader.read(); !piece.done; piece = await reader.read()) yield piece.value;
      }
    })()));
  }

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
