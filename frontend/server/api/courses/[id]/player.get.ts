/**
 * What the workshop needs to play a published course, found by its id:
 * the files, the preview limit of a premium course, and the learner's progress.
 */
export default defineEventHandler(async (event) => {
  const pb = await adminPb();
  const user = await getUser(event);
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, user);
  const progressRow = user ? await findProgress(pb, user.id, course.id) : null;
  return {
    id: course.id,
    slug: course.slug as string,
    title: course.title as string,
    kind: course.kind as 'course' | 'tutorial',
    status: course.status as string,
    recording: course.recording ? `/api/courses/${course.id}/recording` : null,
    audio: course.audio ? `/api/courses/${course.id}/audio` : null,
    previewUntil: previewUntilFor(course, user),
    canEdit: hasFullAccess(course, user),
    signedIn: !!user,
    progress: progressRow ? toCourseProgress(toProgressState(progressRow)) : null,
  };
});
