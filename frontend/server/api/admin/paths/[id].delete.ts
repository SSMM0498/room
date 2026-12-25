export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const pb = await adminPb();
  try {
    await pb.collection('paths').delete(id);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  await audit(pb, admin, 'path.delete', { type: 'path', id });
  return { ok: true };
});
