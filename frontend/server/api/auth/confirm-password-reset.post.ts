import { PASSWORD_MIN_LENGTH } from '#shared/utils/account';

/** Sets a new password with the token of the e-mail link. */
export default defineEventHandler(async (event) => {
  accountRateLimit(`confirm-reset:${clientIp(event)}`, 20, 10 * 60 * 1000);
  const body = await readBody(event);
  const token = String(body?.token ?? '');
  const password = String(body?.password ?? '');
  if (!token) throw createError({ statusCode: 400, statusMessage: 'Token required', data: { code: 'invalid_token' } });
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Validation failed', data: { code: 'validation', fields: { password: 'validation_min_text_constraint' } } });
  }
  try {
    await plainPb().collection('users').confirmPasswordReset(token, password, password);
  } catch (error) {
    const fields = pbFieldErrors(error);
    if (fields.password) {
      throw createError({ statusCode: 400, statusMessage: 'Validation failed', data: { code: 'validation', fields: { password: fields.password } } });
    }
    throw createError({ statusCode: 400, statusMessage: 'Invalid or expired link', data: { code: 'invalid_token' } });
  }
  return { ok: true };
});
