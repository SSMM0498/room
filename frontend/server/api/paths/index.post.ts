/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated in pathFields */
const MAX_PATHS = 100;

/** Creates a draft: a Community path (verified account) or an official one (administrator). */
export default defineEventHandler(async (event) => {
  const body = await readBody<Record<string, any>>(event) ?? {};
  const kind = body.kind === 'course' ? 'course' : 'tutorial';
  const user = kind === 'course' ? await requireAdmin(event) : await requireVerified(event);
  accountRateLimit(`path:${user.id}`, 30, 3600_000);
  const pb = await adminPb();
  return await oneAtATime('paths', async () => {
    const mine = await pb.collection('paths').getList(1, 1, { filter: pb.filter('author = {:u}', { u: user.id }), fields: 'id' });
    if (!isAdmin(user) && mine.totalItems >= MAX_PATHS) throw createError({ statusCode: 429, statusMessage: `At most ${MAX_PATHS} paths per account` });
    const data = await pathFields(pb, user, body, null);
    const members = membersOf(data);
    const exclusive = await allowedExclusive(pb, user, '', wantedExclusive(body, members));
    const author = String(data.author ?? user.id);
    await checkExclusive(pb, { id: '', author }, members, exclusive);
    const path = await pb.collection('paths').create({
      access: 'free',
      order: kind === 'tutorial' ? COMMUNITY_ORDER : 0,
      ...data,
      author,
      kind,
      status: 'draft',
      slug: await uniqueSlug(pb, 'paths', String(data.title)),
    });
    await saveExclusive(pb, path.id, members, exclusive);
    if (isAdmin(user)) await audit(pb, user, 'path.create', { type: 'path', id: path.id }, { title: data.title });
    return { id: path.id, slug: path.slug as string };
  });
});
