import { randomBytes } from 'node:crypto';

/** Makes an account an administrator or a learner. Nobody changes their own role. */
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const body = await readBody<{ role?: string }>(event);
  if (body?.role !== 'admin' && body?.role !== 'learner') throw createError({ statusCode: 400, statusMessage: 'Unknown role' });
  if (id === admin.id) throw createError({ statusCode: 403, statusMessage: 'You cannot change your own role' });

  const pb = await adminPb();
  let user;
  try {
    user = await pb.collection('users').getOne(id);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  // A new administrator signs in again, this time with a code: the sessions open until now end.
  const promoted = body.role === 'admin' && user.role !== 'admin';
  const updated = await pb.collection('users').update(id, { role: body.role, ...(promoted ? { tokenKey: randomBytes(25).toString('hex') } : {}) });
  await audit(pb, admin, 'user.role', { type: 'user', id }, { from: user.role || 'learner', to: body.role });
  return { ...toSessionUser(updated), suspended: !!updated.suspended };
});
