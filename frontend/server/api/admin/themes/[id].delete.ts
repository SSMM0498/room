export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const pb = await adminPb();
  try {
    await pb.collection('themes').delete(id);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  await audit(pb, admin, 'theme.delete', { type: 'theme', id });
  return { ok: true };
});
