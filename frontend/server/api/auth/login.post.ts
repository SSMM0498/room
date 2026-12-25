import { ClientResponseError } from 'pocketbase';

/**
 * Signs in with an e-mail or a username. An administrator gets no session yet, but a
 * `challenge` to send back with the code received by e-mail (login-code.post.ts).
 */
export default defineEventHandler(async (event) => {
  accountRateLimit(`login:${clientIp(event)}`, 30, 10 * 60 * 1000);

  const body = await readBody(event);
  const identity = String(body?.identity ?? body?.email ?? '').trim();
  const password = String(body?.password ?? '');
  if (!identity || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Identity and password are required.', data: { code: 'missing_fields' } });
  }

  const admin = await adminPb();
  // The same account whether it is named by its e-mail or its username.
  const named = await admin.collection('users')
    .getFirstListItem(admin.filter('email = {:id} || username = {:id}', { id: identity }), { fields: 'id' })
    .catch(() => null);
  const account = named?.id ?? `?${identity.toLowerCase().slice(0, 200)}`;
  const ip = clientIp(event);
  const retryAfter = loginGuard.wait(account, ip);
  if (retryAfter) {
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts', data: { code: 'rate_limited', retryAfter } });
  }
  loginGuard.attempt(account);

  try {
    // Checked on a client of its own: the browser gets the session only at the end.
    const session = plainPb();
    const auth = await session.collection('users').authWithPassword(identity, password);
    if (isAdmin(auth.record)) {
      accountRateLimit(`admin-code:${account}`, 5, 15 * 60 * 1000);
      const { otpId } = await session.collection('users').requestOTP(auth.record.email);
      return { user: null, challenge: loginCodes.open({ user: auth.record.id, otpId }) };
    }
    const pb = await createPocketBaseInstance(event);
    pb.authStore.save(auth.token, auth.record);
    loginGuard.succeeded(account, ip);
    return { user: toSessionUser(auth.record) };
  } catch (error) {
    if (error instanceof ClientResponseError && error.status === 400) {
      // PocketBase gives one answer for a wrong password and a suspended account
      // (the auth rule). Telling them apart is a deliberate choice of the spec:
      // a suspended person must learn why, at the cost of confirming that the
      // account exists. The login rate limit above bounds the probing.
      const match = await admin.collection('users')
        .getFirstListItem(admin.filter('(email = {:id} || username = {:id}) && suspended = true', { id: identity }))
        .catch(() => null);
      if (match) {
        throw createError({ statusCode: 403, statusMessage: 'Account suspended', data: { code: 'suspended' } });
      }
      throw createError({ statusCode: 400, statusMessage: 'Invalid credentials', data: { code: 'invalid_credentials' } });
    }
    failFromPb(error, { status: 500, message: 'Sign-in failed' });
  }
});
