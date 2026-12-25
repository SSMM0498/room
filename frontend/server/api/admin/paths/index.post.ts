export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const pb = await adminPb();
  const data = await pathFields(pb, await readBody(event) ?? {}, true);
  const path = await pb.collection('paths').create({
    ...data,
    slug: await uniqueSlug(pb, 'paths', String(data.title)),
    author: admin.id,
  });
  await audit(pb, admin, 'path.create', { type: 'path', id: path.id }, { title: data.title });
  return { id: path.id, slug: path.slug };
});
