import type { SessionUser } from '#shared/types/school';
import type { AccountErrorData, AuthResponse, LoginResponse } from '~~/types/api';

/** The error payload of a failed account call, whatever shape it arrived in. */
export const accountErrorData = (error: unknown): AccountErrorData =>
  ((error as { data?: { data?: AccountErrorData } } | null)?.data?.data ?? {}) as AccountErrorData;

export const useAuth = () => {
  const authUser = useAuthUser();
  // The global i18n instance, not useI18n(): this also runs outside components
  // (the auth plugin, route middleware).
  const { locale, setLocale } = useNuxtApp().$i18n;

  const setUser = (user: SessionUser | null) => {
    authUser.value = user;
  };

  /**
   * Signs in with an e-mail or a username; the UI follows the language saved on the account.
   * With a `challenge` in the answer, nobody is signed in yet: see `confirmLogin`.
   */
  const login = async (credentials: { identity: string; password: string }) => {
    const response = await $fetch<LoginResponse>('/api/auth/login', { method: 'POST', body: credentials });
    if (response.user) {
      announceArrival();
      setUser(response.user);
    }
    return response;
  };

  /** Second step for an administrator: the code received by e-mail. */
  const confirmLogin = async (challenge: string, code: string) => {
    const response = await $fetch<AuthResponse>('/api/auth/login-code', { method: 'POST', body: { challenge, code } });
    announceArrival();
    setUser(response.user);
    return response.user;
  };

  /** Creates the account (language = current UI language) and signs in at once. */
  const register = async (details: { email: string; username: string; password: string }) => {
    const response = await $fetch<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: { ...details, language: locale.value },
    });
    announceArrival();
    setUser(response.user);
    return response.user;
  };

  const logout = async () => {
    try {
      await $fetch('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      // The local state is cleared in any case.
      console.warn('Logout request failed, but clearing local state:', error);
    } finally {
      setUser(null);
    }
  };

  /**
   * Re-reads the account from the server (role, verification and suspension
   * change behind the persisted copy). Only a 401 signs the user out locally:
   * a server that is momentarily unreachable must not.
   */
  const checkAuth = async (): Promise<SessionUser | null> => {
    try {
      const response = await $fetch<AuthResponse>('/api/auth/me');
      setUser(response.user);
      return response.user;
    } catch (error) {
      const failure = error as { statusCode?: number; response?: { status?: number } };
      const status = failure?.statusCode ?? failure?.response?.status;
      if (status === 401 || status === 403 || status === 404) setUser(null);
      return authUser.value;
    }
  };

  const updateProfile = async (data: Partial<Pick<SessionUser, 'name' | 'username' | 'bio' | 'language' | 'face'>>) => {
    const response = await $fetch<AuthResponse>('/api/auth/profile', { method: 'PATCH', body: data });
    setUser(response.user);
    return response.user;
  };

  const changePassword = async (passwords: { oldPassword: string; newPassword: string }) => {
    const response = await $fetch<AuthResponse>('/api/auth/change-password', { method: 'POST', body: passwords });
    setUser(response.user);
  };

  const requestEmailChange = (newEmail: string) =>
    $fetch<{ ok: boolean }>('/api/auth/request-email-change', { method: 'POST', body: { newEmail } });

  const resendVerification = () =>
    $fetch<{ ok: boolean; alreadyVerified: boolean }>('/api/auth/request-verification', { method: 'POST' });

  /** Deletes the account for good, then goes home. */
  const deleteAccount = async (confirmation: { username: string; password: string }) => {
    await $fetch('/api/auth/delete-account', { method: 'DELETE', body: confirmation });
    setUser(null);
    await navigateTo('/');
  };

  /** Moves the UI to the account's language, if it chose one and the UI is in another. */
  const followAccountLanguage = async (user: SessionUser | null) => {
    if (user?.language && user.language !== locale.value) await setLocale(user.language);
  };

  return {
    setUser,
    checkAuth,
    login,
    confirmLogin,
    register,
    logout,
    updateProfile,
    changePassword,
    requestEmailChange,
    resendVerification,
    deleteAccount,
    followAccountLanguage,
  };
};

/** Turns the error of an account call into sentences for the current language. */
export const useAccountErrors = () => {
  const { t, te } = useI18n();

  const fieldMessage = (field: string, code: string): string => {
    if (code === 'validation_not_unique' && te(`auth.taken.${field}`)) return t(`auth.taken.${field}`);
    return te(`auth.field_errors.${code}`) ? t(`auth.field_errors.${code}`) : t('auth.field_errors.invalid');
  };

  /** { field: sentence } for the fields a validation error names. */
  const fieldErrors = (error: unknown): Record<string, string> => {
    const fields = accountErrorData(error).fields ?? {};
    return Object.fromEntries(Object.entries(fields).map(([field, code]) => [field, fieldMessage(field, code)]));
  };

  /** One sentence for the whole failure (never the server's own text). */
  const message = (error: unknown): string => {
    const { code, retryAfter } = accountErrorData(error);
    if (code && te(`auth.errors.${code}`)) {
      return t(`auth.errors.${code}`) + (code === 'rate_limited' && retryAfter ? ` (${retryAfter} s)` : '');
    }
    return t('auth.errors.generic');
  };

  return { fieldMessage, fieldErrors, message };
};
