import type { CourseCard, MontageCard, PathCard, PublicUser } from '#shared/types/school';

export interface UserPage {
  user: PublicUser;
  followers: number;
  following: number;
  isFollowing: boolean;
  tutorials: CourseCard[];
  montages: MontageCard[];
  paths: PathCard[];
}

export default defineEventHandler(async (event): Promise<UserPage> => {
  const pb = await adminPb();
  const viewer = await getUser(event);
  const user = await findUserByUsername(pb, getRouterParam(event, 'username')!);

  const count = (filter: string, params: Record<string, unknown>) =>
    pb.collection('followers').getList(1, 1, { filter: pb.filter(filter, params), fields: 'id' }).then(r => r.totalItems);

  const [followers, following, isFollowing, courses, montages, paths] = await Promise.all([
    count('following = {:u}', { u: user.id }),
    count('user = {:u}', { u: user.id }),
    viewer ? count('user = {:v} && following = {:u}', { v: viewer.id, u: user.id }).then(n => n > 0) : false,
    pb.collection('courses').getFullList({
      filter: `${pb.filter('author = {:u} && status = "public"', { u: user.id })} && ${LISTED}`,
      sort: '-published_at,-created',
      expand: COURSE_EXPAND,
    }),
    pb.collection('montages').getFullList({
      filter: pb.filter('owner = {:u} && status = "public"', { u: user.id }),
      sort: '-published_at,-created',
      expand: 'owner,original_author,themes',
    }),
    pb.collection('paths').getFullList({
      filter: pb.filter('author = {:u} && status = "public"', { u: user.id }),
      sort: '-published_at,-created',
      expand: PATH_EXPAND,
    }),
  ]);

  return {
    user: toPublicUser(user),
    followers,
    following,
    isFollowing,
    tutorials: await toCourseCards(pb, courses),
    montages: montages.map(toMontageCard),
    paths: paths.map(toPathCard),
  };
});
