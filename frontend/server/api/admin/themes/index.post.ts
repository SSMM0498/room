export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const pb = await adminPb();
  const data = themeFields(await readBody(event) ?? {}, true);
  const theme = await pb.collection('themes').create(data).catch(() => {
    throw createError({ statusCode: 409, statusMessage: 'This address is already used by another theme' });
  });
  await audit(pb, admin, 'theme.create', { type: 'theme', id: theme.id }, data);
  return { id: theme.id };
});
