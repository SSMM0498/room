/** Suspends or reinstates an account. Nobody suspends themselves. */
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const body = await readBody<{ suspended?: boolean }>(event);
  if (typeof body?.suspended !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'suspended must be a boolean' });
  if (id === admin.id) throw createError({ statusCode: 403, statusMessage: 'You cannot suspend yourself' });

  const pb = await adminPb();
  let updated;
  try {
    updated = await pb.collection('users').update(id, { suspended: body.suspended });
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  if (body.suspended) stopLiveOf(id);
  await audit(pb, admin, body.suspended ? 'user.suspend' : 'user.reinstate', { type: 'user', id });
  return { ...toSessionUser(updated), suspended: !!updated.suspended };
});
