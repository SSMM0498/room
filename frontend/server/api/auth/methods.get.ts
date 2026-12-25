import { OAUTH_PROVIDERS } from '#shared/utils/account';

/** Which sign-in providers are switched on, so the pages show only those buttons. */
export default defineEventHandler(async () => {
  try {
    const methods = await plainPb().collection('users').listAuthMethods();
    const enabled = methods.oauth2?.enabled ? methods.oauth2.providers.map((p) => p.name) : [];
    return { providers: OAUTH_PROVIDERS.filter((name) => enabled.includes(name)) };
  } catch {
    return { providers: [] as string[] };
  }
});
