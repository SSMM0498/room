export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const pb = await adminPb();
  const body = await readBody(event) ?? {};
  return oneAtATime('paths', async () => {
    const data = await pathFields(pb, body, true);
    const members = membersOf(data);
    const exclusive = wantedExclusive(body, members);
    await checkExclusive(pb, '', members, exclusive);
    const path = await pb.collection('paths').create({
      ...data,
      slug: await uniqueSlug(pb, 'paths', String(data.title)),
      author: admin.id,
    });
    await saveExclusive(pb, path.id, members, exclusive);
    await audit(pb, admin, 'path.create', { type: 'path', id: path.id }, { title: data.title });
    return { id: path.id, slug: path.slug };
  });
});
