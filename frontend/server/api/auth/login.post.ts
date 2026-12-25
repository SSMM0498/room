import { ClientResponseError } from 'pocketbase';

/** Signs in with an e-mail or a username. */
export default defineEventHandler(async (event) => {
  accountRateLimit(`login:${clientIp(event)}`, 30, 10 * 60 * 1000);

  const body = await readBody(event);
  const identity = String(body?.identity ?? body?.email ?? '').trim();
  const password = String(body?.password ?? '');
  if (!identity || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Identity and password are required.', data: { code: 'missing_fields' } });
  }

  const pb = await createPocketBaseInstance(event);
  try {
    const auth = await pb.collection('users').authWithPassword(identity, password);
    return { user: toSessionUser(auth.record) };
  } catch (error) {
    if (error instanceof ClientResponseError && error.status === 400) {
      // PocketBase gives one answer for a wrong password and a suspended account
      // (the auth rule). Telling them apart is a deliberate choice of the spec:
      // a suspended person must learn why, at the cost of confirming that the
      // account exists. The login rate limit above bounds the probing.
      const admin = await adminPb();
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
