/**
 * What the workshop needs to play a published course, found by its id:
 * the files, the preview limit of a premium course, and the learner's progress.
 */
export default defineEventHandler(async (event) => {
  const pb = await adminPb();
  const user = await getUser(event);
  const course = await findReadableCourse(pb, getRouterParam(event, 'id')!, user);
  await assertUnlocked(pb, course, user);
  const progressRow = user ? await findProgress(pb, user.id, course.id) : null;
  const previewUntil = previewUntilFor(course, user);
  // The end of the course leads back to its path: the one it is kept for, else the first public one that holds it,
  // official or by the same author.
  const only = await exclusivePath(pb, course, user);
  const found = only ? null : await pb.collection('paths').getList(1, 1, {
    filter: pb.filter('status = "public" && (kind != "tutorial" || author = {:author}) && (courses.id ?= {:id} || final_project = {:id})', { id: course.id, author: course.author }),
    sort: 'kind,order,created', fields: PATH_FIELDS, skipTotal: true,
  });
  const path = only ?? found?.items[0] ?? null;
  const next = path ? await nextCourse(pb, path, course.id, user) : null;
  const suggestions = path ? [] : await sameTheme(pb, course, user);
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
    path: toPathLink(path),
    /** The course that follows in the path; without a path, others of the same theme. */
    next,
    suggestions,
    /** The course is shown in this path only. */
    exclusive: !!only,
    progress: progressRow ? toCourseProgress(toProgressState(progressRow)) : null,
  };
});
