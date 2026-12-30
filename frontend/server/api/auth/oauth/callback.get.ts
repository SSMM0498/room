import PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import { arrivalPath, deriveUsername, isOAuthProvider, safeRedirect, welcomePath } from '#shared/utils/account';

interface OAuthState {
  provider: string;
  state: string;
  codeVerifier: string;
  redirect: string;
  language: 'en' | 'fr';
  exp: number;
}

/**
 * Where the provider sends the browser back. Checks the state, has PocketBase
 * exchange the code, signs the user in with the session cookie and sends them
 * to the page that asked for the account (a local path only) or to "My
 * learning", through the guide when the account is new.
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const query = getQuery(event);
  const saved = readSignedValue<OAuthState>(getCookie(event, '__room_oauth'));
  deleteCookie(event, '__room_oauth', { path: '/api/auth/oauth' });

  const failTo = (reason: string) => sendRedirect(event, `/login?error=${encodeURIComponent(reason)}`, 302);

  const code = typeof query.code === 'string' ? query.code : '';
  const state = typeof query.state === 'string' ? query.state : '';
  if (query.error || !code || !state) return failTo('oauth_cancelled');
  if (!saved || saved.exp < Date.now() || saved.state !== state || !isOAuthProvider(saved.provider)) {
    return failTo('oauth_failed');
  }
  const language = saved.language === 'fr' ? 'fr' : 'en';
  const loginPath = language === 'fr' ? '/fr/login' : '/login';
  const fail = (reason: string) => sendRedirect(event, `${loginPath}?error=${encodeURIComponent(reason)}`, 302);

  const admin = await adminPb();
  // The users collection refuses sign-ups from ordinary clients, and PocketBase
  // creates an OAuth account with the caller's own rights. The code is therefore
  // exchanged on a throwaway client that carries the superuser token; it is
  // never given to the browser, which only receives the user's own session.
  const exchange = new PocketBase(config.POCKETBASE_URL);
  exchange.autoCancellation(false);
  exchange.authStore.save(admin.authStore.token, admin.authStore.record);

  let auth;
  try {
    auth = await exchange.collection('users').authWithOAuth2Code(
      saved.provider,
      code,
      saved.codeVerifier,
      `${appUrl(event)}/api/auth/oauth/callback`,
      {
        language,
        emailVisibility: false,
        // The provider vouches for the address. A placeholder username keeps the
        // required field satisfied; it is replaced just below for new accounts.
        verified: true,
        username: `user${Math.random().toString(36).slice(2, 12)}`,
      },
    );
  } catch (error) {
    console.warn('OAuth sign-in failed', error instanceof Error ? error.message : 'unknown error');
    return fail('oauth_failed');
  }

  let record: RecordModel = auth.record;
  if (record.suspended) return fail('suspended');

  if (auth.meta?.isNew) {
    // Prefer the provider's own login, then the e-mail local part.
    const source = String(auth.meta.username || '') || String(record.email || auth.meta.email || '');
    const username = await deriveUsername(source, async (candidate) => {
      const found = await admin.collection('users')
        .getFirstListItem(admin.filter('username = {:u}', { u: candidate }))
        .catch(() => null);
      return !!found && found.id !== record.id;
    });
    try {
      record = await admin.collection('users').update(record.id, { username });
    } catch (error) {
      console.warn('OAuth username could not be set', error instanceof Error ? error.message : 'unknown error');
    }
  }

  // Hand the session to the browser through the normal cookie.
  const pb = await createPocketBaseInstance(event);
  pb.authStore.save(auth.token, record);
  rememberFreshSignIn(event, record.id);

  const inLanguage = (path: string) => (language === 'fr' && !path.startsWith('/fr') ? `/fr${path === '/' ? '' : path}` : path);
  const target = inLanguage(safeRedirect(saved.redirect, '/'));
  // A new account goes through the guide first, which leads back to that page.
  return sendRedirect(event, inLanguage(auth.meta?.isNew ? welcomePath(target) : arrivalPath(target)), 302);
});
