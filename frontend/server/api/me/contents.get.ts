import { CONTENT_STATUSES } from '#shared/types/school';
import type { AuthorContents, ContentStatus } from '#shared/types/school';

/** Everything the signed-in author made: tutorials and montages, any status, with stats. */
export default defineEventHandler(async (event): Promise<AuthorContents> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const [courses, montages] = await Promise.all([
    pb.collection('courses').getFullList({
      filter: pb.filter('author = {:u}', { u: user.id }),
      sort: '-updated',
      expand: 'author,themes',
    }),
    pb.collection('montages').getFullList({
      filter: pb.filter('owner = {:u}', { u: user.id }),
      sort: '-updated',
      expand: 'owner,original_author,themes',
    }),
  ]);

  const counts = Object.fromEntries(CONTENT_STATUSES.map(s => [s, 0])) as Record<ContentStatus, number>;
  for (const item of [...courses, ...montages]) counts[item.status as ContentStatus]++;

  return {
    courses: await toCourseCards(pb, courses),
    montages: montages.map(toMontageCard),
    counts,
  };
});
