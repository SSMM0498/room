/**
 * Attaches the assembled file to the course. A recording is parsed first: its
 * duration, chapters, checkpoints and parts are copied onto the course so that
 * catalog pages never need to open the (large) file.
 */
export default defineEventHandler(async (event) => {
  const { pb, course } = await loadEditableCourse(event, getRouterParam(event, 'id')!);
  const uploadId = getRouterParam(event, 'uploadId')!;
  const { meta, data } = await readUpload(course.id, uploadId);

  const form = new FormData();
  if (meta.file === 'recording') {
    let summary;
    try {
      summary = parseRecording(data.toString('utf8'));
    } catch (error) {
      if (error instanceof RecordingError) {
        throw createError({ statusCode: 422, statusMessage: 'This file is not a course recording', data: { code: error.message } });
      }
      throw error;
    }
    form.append('duration', String(summary.duration));
    form.append('chapters', JSON.stringify(summary.chapters));
    form.append('checkpoints', JSON.stringify(summary.checkpoints));
    form.append('parts', JSON.stringify(summary.parts));
    form.append('recording', new File([new Uint8Array(data)], 'recording.json', { type: 'application/json' }));
  } else {
    // "audio/webm;codecs=opus" -> "audio/webm"
    const type = (meta.type.split(';')[0] || 'audio/webm').trim();
    const extension = type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'webm';
    form.append('audio', new File([new Uint8Array(data)], `audio.${extension}`, { type }));
  }

  await pb.collection('courses').update(course.id, form);
  await removeUpload(uploadId);
  return await reloadCourseEdit(pb, course.id);
});
