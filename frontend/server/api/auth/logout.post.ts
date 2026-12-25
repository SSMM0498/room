/** Ends the session, for whoever else holds its cookie too. Idempotent: signing out twice is not an error. */
export default defineEventHandler(async (event) => {
  const token = tokenOfCookies(getRequestHeader(event, 'cookie') ?? null);
  deleteCookie(event, useRuntimeConfig().COOKIE_NAME, { path: '/' });
  deleteCookie(event, FRESH_COOKIE, { path: '/api/auth' });
  if (token && await accountOfToken(token)) await revokeToken(token);
  return { message: 'Logout successful' };
});
