import type { RecordModel } from 'pocketbase';
import type { CourseCard, CourseProgress } from '#shared/types/school';

type WithProgress = CourseCard & { progress: CourseProgress };

/** The courses the signed-in learner started and those they completed, most recent first. */
export default defineEventHandler(async (event): Promise<{ started: WithProgress[]; completed: WithProgress[] }> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const rows = await pb.collection('progress').getFullList({
    filter: pb.filter('user = {:u}', { u: user.id }),
    sort: '-updated',
    expand: 'course,course.author,course.themes',
    batch: 200,
  });

  // A course withdrawn since the learner started it no longer shows.
  const readable = rows.filter(r => r.expand?.course && canRead(r.expand.course as never, user));
  const courses = readable.map(r => r.expand!.course as RecordModel);
  const cards = await toCourseCards(pb, courses);
  const items = readable.map((row, i) => ({ ...cards[i]!, progress: toCourseProgress(toProgressState(row)) }));
  return {
    started: items.filter(i => !i.progress.completed),
    completed: items.filter(i => i.progress.completed),
  };
});
