/** Marks an error as fixed, or opens it again. It opens by itself when it comes back. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const body = await readBody<{ resolved?: unknown } | null>(event);
  if (typeof body?.resolved !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'resolved must be true or false' });
  const pb = await adminPb();
  await pb.collection('errors').update(getRouterParam(event, 'id')!, { resolved: body.resolved })
    .catch(() => { throw createError({ statusCode: 404, statusMessage: 'Not found' }); });
  return { ok: true };
});
