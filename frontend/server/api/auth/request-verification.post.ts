const RESEND_INTERVAL_MS = 60_000;
const lastSent = new Map<string, number>();

/** Sends the verification e-mail again, at most once a minute per account. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  if (user.verified) return { ok: true, alreadyVerified: true };

  const now = Date.now();
  const previous = lastSent.get(user.id);
  if (previous && now - previous < RESEND_INTERVAL_MS) {
    const retryAfter = Math.ceil((RESEND_INTERVAL_MS - (now - previous)) / 1000);
    throw createError({ statusCode: 429, statusMessage: 'Too many requests', data: { code: 'rate_limited', retryAfter } });
  }
  lastSent.set(user.id, now);

  try {
    await plainPb().collection('users').requestVerification(user.email);
  } catch (error) {
    // Let the user retry at once: nothing was sent.
    lastSent.delete(user.id);
    failFromPb(error, { status: 502, message: 'The e-mail could not be sent' });
  }
  return { ok: true, alreadyVerified: false };
});
