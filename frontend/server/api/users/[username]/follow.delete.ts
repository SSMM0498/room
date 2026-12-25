export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  const pb = await adminPb();
  const target = await findUserByUsername(pb, getRouterParam(event, 'username')!);
  const filter = pb.filter('user = {:u} && following = {:t}', { u: me.id, t: target.id });
  const existing = await pb.collection('followers').getFirstListItem(filter).catch(() => null);
  if (existing) await pb.collection('followers').delete(existing.id);
  return { isFollowing: false };
});
