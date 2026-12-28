/** "audio/webm;codecs=opus" -> "audio/webm" */
const mimeOf = (type: string) => (type.split(';')[0] || 'audio/webm').trim();

/**
 * Attaches the assembled file to the course. A recording is parsed first: its
 * duration, chapters, checkpoints and parts are copied onto the course so that
 * catalog pages never need to open the (large) file. On a tutorial that is
 * online, a new recording goes through the pre-sort again, and a new voice is
 * always looked at by an administrator.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!;
  const uploadId = getRouterParam(event, 'uploadId')!;
  return await oneAtATime(`courses:${id}`, async () => {
    const { pb, user, course } = await loadEditableCourse(event, id);
    const { meta, blob } = await openUpload(course.id, uploadId, one => (one.file === 'recording' ? 'application/json' : mimeOf(one.type)));

    const form = new FormData();
    if (meta.file === 'recording') {
      let summary;
      try {
        // One at a time: once parsed, a recording takes several times its size in memory.
        summary = await oneAtATime('parse-recording', async () => parseRecording(await blob.text()));
      } catch (error) {
        if (error instanceof RecordingError) {
          throw createError({ statusCode: 422, statusMessage: 'This file is not a course recording', data: { code: error.message } });
        }
        throw error;
      }
      const { duration, chapters, checkpoints, parts, workshop, live } = summary;
      const slides = { ...summary.slides, seen: course.slides?.seen ?? [] };
      const review = await reviewEdit(pb, 'courses', user, course, { duration, chapters, checkpoints, parts, slides });
      // The recording says which workshop plays the course.
      form.append('workshop', workshop);
      form.append('type', live ? 'live' : 'single');
      form.append('duration', String(duration));
      form.append('chapters', JSON.stringify(chapters));
      form.append('checkpoints', JSON.stringify(checkpoints));
      form.append('parts', JSON.stringify(parts));
      form.append('slides', JSON.stringify(slides));
      form.append('recording_size', String(meta.size));
      form.append('recording', blob, 'recording.json');
      for (const [key, value] of Object.entries(review)) form.append(key, value);
    } else {
      const extension = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm';
      form.append('audio_size', String(meta.size));
      form.append('audio', blob, `audio.${extension}`);
      for (const [key, value] of Object.entries(await holdVoice(pb, user, course))) form.append(key, value);
    }

    await pb.collection('courses').update(course.id, form);
    await removeUpload(uploadId);
    return await reloadCourseEdit(pb, course.id);
  });
});
