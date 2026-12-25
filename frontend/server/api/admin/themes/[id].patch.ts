export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const pb = await adminPb();
  const data = themeFields(await readBody(event) ?? {}, false);
  try {
    await pb.collection('themes').update(id, data);
  } catch (error) {
    if ((error as { status?: number }).status === 404) throw createError({ statusCode: 404, statusMessage: 'Not found' });
    throw createError({ statusCode: 409, statusMessage: 'This address is already used by another theme' });
  }
  await audit(pb, admin, 'theme.update', { type: 'theme', id }, data);
  return { id };
});
