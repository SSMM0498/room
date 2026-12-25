import type { SessionUser } from '#shared/types/school';

/** The signed-in account (persisted, refreshed from /api/auth/me at start), or null. */
export const useAuthUser = () => {
  const config = useRuntimeConfig();
  const auth_key = config.public.APP_NAME + "_user";
  return usePersistedState<SessionUser | null>(auth_key, null);
};
