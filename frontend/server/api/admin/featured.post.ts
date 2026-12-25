/** Features or un-features a course, a montage or a path on the home page and catalogs. */
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const body = await readBody<{ type?: string; id?: string; featured?: boolean }>(event);
  const collection = ({ course: 'courses', montage: 'montages', path: 'paths' } as Record<string, string>)[String(body?.type)];
  if (!collection || typeof body?.id !== 'string' || typeof body.featured !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'type, id and featured are required' });
  }
  const pb = await adminPb();
  try {
    await pb.collection(collection).update(body.id, { featured: body.featured });
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  await audit(pb, admin, body.featured ? 'feature' : 'unfeature', { type: body.type!, id: body.id });
  return { ok: true };
});
