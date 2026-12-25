export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const id = getRouterParam(event, 'id')!;
  let record;
  try {
    record = await pb.collection('attempts').getOne(id, { fields: 'id,owner' });
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  if (record.owner !== user.id) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  await pb.collection('attempts').delete(id);
  return { ok: true };
});
