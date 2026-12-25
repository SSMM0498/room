import { looksLikeEmail } from '#shared/utils/account';

/**
 * Always answers the same, so the page cannot be used to find out which
 * addresses have an account.
 */
export default defineEventHandler(async (event) => {
  accountRateLimit(`reset:${clientIp(event)}`, 5, 10 * 60 * 1000);
  const email = String((await readBody(event))?.email ?? '').trim();
  if (!looksLikeEmail(email)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid e-mail', data: { code: 'validation', fields: { email: 'validation_is_email' } } });
  }
  try {
    await plainPb().collection('users').requestPasswordReset(email);
  } catch {
    // Unknown address or mail failure: same answer, nothing logged (no address in logs).
  }
  return { ok: true };
});
