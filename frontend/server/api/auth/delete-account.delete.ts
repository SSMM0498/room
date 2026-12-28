/**
 * Deletes the account. The user types their username and password; an account
 * created with Google or GitHub, which has no known password, signs in with the
 * provider again just before. Relations cascade in PocketBase, so contents,
 * montages, attempts, progress and comments go with it. Its orders stay, for the
 * accounts of the shop; those not confirmed yet are cancelled, stock put back.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  accountRateLimit(`delete-account:${user.id}`, 5, 10 * 60 * 1000);

  const body = await readBody(event);
  if (String(body?.username ?? '') !== user.username) {
    throw createError({ statusCode: 400, statusMessage: 'Username does not match', data: { code: 'username_mismatch' } });
  }

  const admin = await adminPb();
  const byPassword = await passwordMatches(user.email, String(body?.password ?? ''));
  const linked = !byPassword && await admin.collection('_externalAuths')
    .getFirstListItem(admin.filter('collectionRef = {:c} && recordRef = {:r}', { c: user.collectionId, r: user.id }))
    .then(() => true, () => false);
  if (linked && !signedInJustNow(event, user.id)) {
    throw createError({ statusCode: 403, statusMessage: 'Sign in again first', data: { code: 'reauth_required' } });
  }
  if (!byPassword && !linked) {
    throw createError({ statusCode: 400, statusMessage: 'Wrong password', data: { code: 'invalid_credentials' } });
  }

  try {
    const waiting = await admin.collection('orders').getFullList({ filter: admin.filter('user = {:u} && status = "received"', { u: user.id }), fields: 'id' });
    for (const order of waiting) await moveOrder(admin, order.id, 'cancelled', user);
    // An official path outlives its author; those of the Community do not.
    const paths = await admin.collection('paths').getFullList({ filter: admin.filter('author = {:u} && kind = "tutorial"', { u: user.id }), fields: 'id' });
    for (const path of paths) await admin.collection('paths').delete(path.id);
    await admin.collection('users').delete(user.id);
  } catch (error) {
    console.error('Account deletion failed', error instanceof Error ? error.message : error);
    throw createError({ statusCode: 500, statusMessage: 'The account could not be deleted', data: { code: 'failed' } });
  }
  deleteCookie(event, useRuntimeConfig().COOKIE_NAME, { path: '/' });
  deleteCookie(event, FRESH_COOKIE, { path: '/api/auth' });
  return { success: true };
});
