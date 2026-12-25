/** Confirms the address with the token of the e-mail link. No session needed (the link may open on another device). */
export default defineEventHandler(async (event) => {
  accountRateLimit(`confirm-verification:${clientIp(event)}`, 20, 10 * 60 * 1000);
  const token = String((await readBody(event))?.token ?? '');
  if (!token) throw createError({ statusCode: 400, statusMessage: 'Token required', data: { code: 'invalid_token' } });
  try {
    await plainPb().collection('users').confirmVerification(token);
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid or expired link', data: { code: 'invalid_token' } });
  }
  return { ok: true };
});
