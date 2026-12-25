import { PASSWORD_MIN_LENGTH } from '#shared/utils/account';

/**
 * Changes the password after checking the old one. PocketBase invalidates all
 * sessions when the password changes, so the session client signs in again
 * with the new one to keep this browser connected.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  accountRateLimit(`change-password:${user.id}`, 10, 10 * 60 * 1000);

  const body = await readBody(event);
  const oldPassword = String(body?.oldPassword ?? '');
  const newPassword = String(body?.newPassword ?? '');
  if (newPassword.length < PASSWORD_MIN_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Validation failed', data: { code: 'validation', fields: { newPassword: 'validation_min_text_constraint' } } });
  }
  if (!(await passwordMatches(user.email, oldPassword))) {
    throw createError({ statusCode: 400, statusMessage: 'Wrong password', data: { code: 'invalid_credentials' } });
  }

  const admin = await adminPb();
  await admin.collection('users').update(user.id, { password: newPassword, passwordConfirm: newPassword });

  const pb = await createPocketBaseInstance(event);
  const auth = await pb.collection('users').authWithPassword(user.email, newPassword);
  return { user: toSessionUser(auth.record) };
});
