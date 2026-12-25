/** Copies a readable montage into my montages, citing the original author. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  let source;
  try {
    source = await pb.collection('montages').getOne(getRouterParam(event, 'id')!);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  assertReadable(source, user, 'montage');
  await assertMontageQuota(pb, user.id);

  const copy = await pb.collection('montages').create({
    title: `${source.title} (copy)`.slice(0, 120),
    description: source.description ?? '',
    owner: user.id,
    circuit: source.circuit,
    workshop: workshopOf(source),
    status: 'draft',
    themes: source.themes ?? [],
    copied_from: source.id,
    // A copy of a copy still names the first author.
    original_author: source.original_author || source.owner,
  });
  return await montageDetail(pb, copy.id, user);
});
