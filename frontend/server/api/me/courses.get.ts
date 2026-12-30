import type { RecordModel } from 'pocketbase';
import type { Learning } from '#shared/types/school';

const EXPAND = ['author', 'themes'];

/** The page "My learning": what to go on with, the paths the learner is in and the courses they completed, most recent first. */
export default defineEventHandler(async (event): Promise<Learning> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const rows = await pb.collection('progress').getFullList({
    filter: pb.filter('user = {:u}', { u: user.id }),
    sort: '-updated',
    expand: ['course', ...EXPAND.map(field => `course.${field}`)].join(','),
    batch: 200,
  });

  // A course withdrawn since the learner started it no longer shows.
  const readable = rows.filter(r => r.expand?.course && canRead(r.expand.course as never, user));
  const courses = new Map(readable.map(r => [r.course as string, r.expand!.course as RecordModel]));
  const progress = new Map(readable.map(r => [r.course as string, toProgressState(r)]));
  const recent = [...progress].map(([id, state]) => ({ id, completed: state.completed }));
  const completed = recent.filter(one => one.completed).map(one => one.id);

  const begun = await pathsBegun(pb, [...courses.values()], new Set(completed), user);
  const steps = resumeSteps(recent, begun.map(({ card, ...path }) => ({ id: card.id, ...path })));
  // The next course of a path was not opened yet: it is read here (twelve paths at most).
  const unread = steps.map(step => step.course).filter(id => !courses.has(id));
  if (unread.length) {
    const filter = pb.filter(unread.map((_, i) => `id = {:c${i}}`).join(' || '), Object.fromEntries(unread.map((id, i) => [`c${i}`, id])));
    for (const course of await pb.collection('courses').getFullList({ filter, expand: EXPAND.join(',') })) courses.set(course.id, course);
  }

  const cards = new Map((await toCourseCards(pb, [...courses.values()])).map(card => [card.id, card]));
  return {
    resume: steps.filter(step => cards.has(step.course)).map(({ course: id, path }) => {
      const card = cards.get(id)!;
      const state = progress.get(id);
      return {
        ...card,
        ...pathMark({ duration: card.duration, checkpoints: parseCheckpoints(courses.get(id)!.checkpoints) }, state ?? emptyProgress()),
        progress: state ? toCourseProgress(state) : null,
        path: toPathLink(begun.find(one => one.card.id === path)?.card),
      };
    }),
    completed: completed.map(id => cards.get(id)!),
    paths: begun.map(one => one.card),
  };
});
