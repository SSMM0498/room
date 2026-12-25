import { ClientResponseError } from 'pocketbase';

/** Second step of an administrator's sign-in: the code sent by e-mail once the password was accepted. */
export default defineEventHandler(async (event) => {
  accountRateLimit(`login-code:${clientIp(event)}`, 30, 10 * 60 * 1000);

  const body = await readBody(event);
  const challenge = String(body?.challenge ?? '');
  const code = String(body?.code ?? '').replace(/\s/g, '');
  if (!challenge || !code) {
    throw createError({ statusCode: 400, statusMessage: 'Challenge and code are required.', data: { code: 'missing_fields' } });
  }
  const login = loginCodes.attempt(challenge);
  if (!login) throw createError({ statusCode: 400, statusMessage: 'Start again', data: { code: 'code_expired' } });

  const pb = await createPocketBaseInstance(event);
  try {
    const auth = await pb.collection('users').authWithOTP(login.otpId, code);
    loginCodes.close(challenge);
    loginGuard.succeeded(login.user, clientIp(event));
    return { user: toSessionUser(auth.record) };
  } catch (error) {
    if (error instanceof ClientResponseError && error.status === 400) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid code', data: { code: 'invalid_code' } });
    }
    failFromPb(error, { status: 500, message: 'Sign-in failed' });
  }
});
