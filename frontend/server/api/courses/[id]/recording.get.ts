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
  if (!course.recording) throw createError({ statusCode: 404, statusMessage: 'No recording' });

  const response = await fetch(pb.files.getURL(course, course.recording));
  if (!response.ok) throw createError({ statusCode: 404, statusMessage: 'No recording' });

  const until = previewUntilFor(course, user);
  setResponseHeader(event, 'Content-Type', 'application/json');
  if (until === null) {
    setResponseHeader(event, 'Cache-Control', course.status === 'public' && course.access !== 'premium' ? 'public, max-age=300' : 'private, max-age=300');
    return sendStream(event, response.body!);
  }
  setResponseHeader(event, 'Cache-Control', 'private, no-store');
  const cut = cutRecording(await response.json(), until);
  // The voice sent with it is cut too: its layout is the one of what is left.
  if (cut.voice) cut.voice = (await previewVoice(pb, course, until))?.pieces ?? [];
  return cut;
});
