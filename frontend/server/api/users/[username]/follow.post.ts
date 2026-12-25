export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  accountRateLimit(`follow:${me.id}`, 100, 3600_000);
  const pb = await adminPb();
  const target = await findUserByUsername(pb, getRouterParam(event, 'username')!);
  if (target.id === me.id) throw createError({ statusCode: 400, statusMessage: 'You cannot follow yourself' });

  // The pair is unique in the database: following twice is not an error.
  const filter = pb.filter('user = {:u} && following = {:t}', { u: me.id, t: target.id });
  const existing = await pb.collection('followers').getFirstListItem(filter).catch(() => null);
  if (!existing) {
    await pb.collection('followers').create({ user: me.id, following: target.id });
    // Unfollowing then following again is not news.
    const told = await pb.collection('notifications')
      .getFirstListItem(pb.filter('user = {:t} && actor = {:u} && type = "follow"', { t: target.id, u: me.id }))
      .catch(() => null);
    if (!told) await notify(pb, target.id, { type: 'follow', actor: me.id, link: `/profile/${me.username}` });
  }
  return { isFollowing: true };
});
