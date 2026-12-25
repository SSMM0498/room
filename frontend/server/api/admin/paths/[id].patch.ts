export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const pb = await adminPb();
  let path;
  try {
    path = await pb.collection('paths').getOne(id);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  const data = await pathFields(pb, await readBody(event) ?? {}, false);
  // As for courses, the address only follows the title while the path is a draft.
  if (data.title && data.title !== path.title && path.status === 'draft') data.slug = await uniqueSlug(pb, 'paths', String(data.title), id);
  await pb.collection('paths').update(id, data);
  await audit(pb, admin, 'path.update', { type: 'path', id }, { fields: Object.keys(data) });
  return { id };
});
