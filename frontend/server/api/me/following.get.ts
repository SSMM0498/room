import type { PublicUser } from '#shared/types/school';

/** The authors the signed-in account follows, the last followed first. */
export default defineEventHandler(async (event): Promise<PublicUser[]> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const rows = await pb.collection('followers').getFullList({
    filter: pb.filter('user = {:u} && following.suspended != true', { u: user.id }), sort: '-created', expand: 'following', batch: 200,
  });
  return rows.filter(row => row.expand?.following).map(row => toPublicUser(row.expand!.following));
});
