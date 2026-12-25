/**
 * Confirms the new address. PocketBase asks for the password and then rotates
 * the account's token key, which invalidates every session: the cookie is
 * cleared and the page sends the user to sign in again.
 */
export default defineEventHandler(async (event) => {
  accountRateLimit(`confirm-email:${clientIp(event)}`, 10, 10 * 60 * 1000);
  const body = await readBody(event);
  const token = String(body?.token ?? '');
  const password = String(body?.password ?? '');
  if (!token || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Token and password required', data: { code: 'missing_fields' } });
  }
  try {
    await plainPb().collection('users').confirmEmailChange(token, password);
  } catch (error) {
    const fields = pbFieldErrors(error);
    if (fields.password) {
      throw createError({ statusCode: 400, statusMessage: 'Wrong password', data: { code: 'invalid_credentials' } });
    }
    throw createError({ statusCode: 400, statusMessage: 'Invalid or expired link', data: { code: 'invalid_token' } });
  }
  deleteCookie(event, useRuntimeConfig().COOKIE_NAME, { path: '/' });
  return { ok: true };
});
