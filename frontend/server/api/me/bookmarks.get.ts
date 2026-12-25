import type { RecordModel } from 'pocketbase';
import type { CourseCard } from '#shared/types/school';

/** The courses the signed-in account saved for later, the last saved first. */
export default defineEventHandler(async (event): Promise<CourseCard[]> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const rows = await pb.collection('bookmarks').getFullList({
    filter: pb.filter('user = {:u}', { u: user.id }),
    sort: '-created',
    expand: 'course,course.author,course.themes',
    batch: 200,
  });
  // A course withdrawn since it was saved no longer shows.
  const courses = rows.map(r => r.expand?.course as RecordModel | undefined).filter((c): c is RecordModel => !!c && canRead(c, user));
  return toCourseCards(pb, courses);
});
