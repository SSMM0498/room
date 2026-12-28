import type { CourseDetail } from '#shared/types/school';

export default defineEventHandler(async (event): Promise<CourseDetail> => {
  const pb = await adminPb();
  const user = await getUser(event);
  const course = await findCourseBySlug(pb, getRouterParam(event, 'slug')!);
  assertReadable(course as never, user);

  const [path, locked, stats, progressRow, reviewRow, followRow] = await Promise.all([
    exclusivePath(pb, course, user),
    lockOf(pb, course, user),
    courseStats(pb, [course.id]),
    user ? findProgress(pb, user.id, course.id) : null,
    user
      ? pb.collection('reviews').getFirstListItem(pb.filter('user = {:u} && course = {:c}', { u: user.id, c: course.id })).catch(() => null)
      : null,
    user
      ? pb.collection('followers').getFirstListItem(pb.filter('user = {:u} && following = {:a}', { u: user.id, a: course.author })).catch(() => null)
      : null,
  ]);

  const canEdit = hasFullAccess(course, user);
  const detail: CourseDetail = {
    ...toCourseCard(course, stats.get(course.id)),
    prerequisites: course.prerequisites ?? '',
    parts: parseParts(course.parts),
    chapters: parseChapters(course.chapters),
    checkpoints: parseCheckpoints(course.checkpoints),
    recording: course.recording ? `/api/courses/${course.id}/recording` : null,
    audio: course.audio ? `/api/courses/${course.id}/audio` : null,
    previewUntil: previewUntilFor(course, user),
    canEdit,
    path: toPathLink(path),
    locked,
    isFollowing: !!followRow,
    progress: progressRow ? toCourseProgress(toProgressState(progressRow)) : null,
    myReview: reviewRow ? !!reviewRow.useful : null,
  };
  if (canEdit) detail.moderation_note = course.moderation_note ?? '';
  return detail;
});
