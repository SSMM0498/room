import { isOAuthProvider, safeRedirect } from '#shared/utils/account';

/**
 * Starts a Google or GitHub sign-in: asks PocketBase for the provider's
 * authorization URL (with its state and PKCE verifier), keeps what the callback
 * needs in a signed HTTP-only cookie, and sends the browser to the provider.
 */
export default defineEventHandler(async (event) => {
  const provider = getRouterParam(event, 'provider');
  if (!isOAuthProvider(provider)) throw createError({ statusCode: 404, statusMessage: 'Unknown provider' });
  accountRateLimit(`oauth-start:${clientIp(event)}`, 30, 10 * 60 * 1000);

  const query = getQuery(event);
  const methods = await plainPb().collection('users').listAuthMethods();
  const entry = methods.oauth2?.enabled ? methods.oauth2.providers.find((p) => p.name === provider) : undefined;
  if (!entry) throw createError({ statusCode: 404, statusMessage: 'Provider not enabled' });

  const redirectUrl = `${appUrl(event)}/api/auth/oauth/callback`;
  // Short-lived cookie that carries the OAuth state to the callback.
  setCookie(event, '__room_oauth', signValue({
    provider,
    state: entry.state,
    codeVerifier: entry.codeVerifier,
    // Checked now and again at the callback: only a path of this site is kept.
    redirect: safeRedirect(query.redirect),
    language: query.lang === 'fr' ? 'fr' : 'en',
    exp: Date.now() + 10 * 60 * 1000,
  }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    // Lax, not Strict: the provider sends the browser back with a cross-site
    // navigation, which a Strict cookie would not accompany.
    sameSite: 'lax',
    path: '/api/auth/oauth',
    maxAge: 10 * 60,
  });

  return sendRedirect(event, entry.authURL + encodeURIComponent(redirectUrl), 302);
});
