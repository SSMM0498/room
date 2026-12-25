/**
 * Deletes the account. The user types their username and password (an account
 * created with Google or GitHub, which has no known password, may leave it
 * empty). Relations cascade in PocketBase, so contents, montages, attempts,
 * progress and comments go with it.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  accountRateLimit(`delete-account:${user.id}`, 5, 10 * 60 * 1000);

  const body = await readBody(event);
  if (String(body?.username ?? '') !== user.username) {
    throw createError({ statusCode: 400, statusMessage: 'Username does not match', data: { code: 'username_mismatch' } });
  }

  const admin = await adminPb();
  const linked = await admin.collection('_externalAuths')
    .getFirstListItem(admin.filter('collectionRef = {:c} && recordRef = {:r}', { c: user.collectionId, r: user.id }))
    .then(() => true, () => false);
  if (!linked && !(await passwordMatches(user.email, String(body?.password ?? '')))) {
    throw createError({ statusCode: 400, statusMessage: 'Wrong password', data: { code: 'invalid_credentials' } });
  }

  try {
    await admin.collection('users').delete(user.id);
  } catch (error) {
    console.error('Account deletion failed', error instanceof Error ? error.message : error);
    throw createError({ statusCode: 500, statusMessage: 'The account could not be deleted', data: { code: 'failed' } });
  }
  deleteCookie(event, useRuntimeConfig().COOKIE_NAME, { path: '/' });
  return { success: true };
});
