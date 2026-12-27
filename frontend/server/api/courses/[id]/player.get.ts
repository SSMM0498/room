/**
 * What the workshop needs to play a published course, found by its id:
 * the files, the preview limit of a premium course, and the learner's progress.
 */
export default defineEventHandler(async (event) => {
  const pb = await adminPb();
  const user = await getUser(event);
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, user);
  const progressRow = user ? await findProgress(pb, user.id, course.id) : null;
  const previewUntil = previewUntilFor(course, user);
  // The end of the course leads back to its path: the one it is kept for, else the first public one that holds it.
  const only = await exclusivePath(pb, course, user);
  const found = only ? null : await pb.collection('paths').getList(1, 1, {
    filter: pb.filter('status = "public" && (courses.id ?= {:id} || final_project = {:id})', { id: course.id }),
    sort: 'order,created', fields: 'slug,title', skipTotal: true,
  });
  const audio = course.audio && (previewUntil === null || await previewVoice(pb, course, previewUntil));
  return {
    id: course.id,
    slug: course.slug as string,
    title: course.title as string,
    kind: course.kind as 'course' | 'tutorial',
    status: course.status as string,
    workshop: workshopOf(course),
    recording: course.recording ? `/api/courses/${course.id}/recording` : null,
    audio: audio ? `/api/courses/${course.id}/audio` : null,
    previewUntil,
    canEdit: hasFullAccess(course, user),
    signedIn: !!user,
    path: only ?? (found?.items[0] ? { slug: found.items[0].slug as string, title: found.items[0].title as string } : null),
    /** The course is shown in this path only. */
    exclusive: !!only,
    progress: progressRow ? toCourseProgress(toProgressState(progressRow)) : null,
  };
});
