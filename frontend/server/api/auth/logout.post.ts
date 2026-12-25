/** Ends the session. Idempotent: signing out twice is not an error. */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  deleteCookie(event, config.COOKIE_NAME, { path: '/' });
  return { message: 'Logout successful' };
});
