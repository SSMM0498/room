import type { AuthorContents } from '#shared/types/school';

/** Everything the signed-in author made, any status: courses with their stats, montages, paths and lives to come. */
export default defineEventHandler(async (event): Promise<AuthorContents> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const mine = (collection: string, field: string, expand: string) =>
    pb.collection(collection).getFullList({ filter: pb.filter(`${field} = {:u}`, { u: user.id }), sort: '-updated', expand });
  const [courses, montages, paths, planned] = await Promise.all([
    mine('courses', 'author', COURSE_EXPAND),
    mine('montages', 'owner', MONTAGE_EXPAND),
    mine('paths', 'author', PATH_EXPAND),
    plannedLives(user.id),
  ]);
  const live = liveOf(user.id);
  return {
    courses: await toCourseCards(pb, courses),
    montages: montages.map(toMontageCard),
    paths: paths.map(toPathCard),
    lives: [...(live?.isOpen ? [toLiveCard(live)] : []), ...planned],
  };
});
