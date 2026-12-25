import type { SessionUser } from '#shared/types/school';

/** The signed-in account, as /api/auth/* routes return it. */
export type UserModel = SessionUser;

export interface AuthResponse {
  user: SessionUser | null;
}

/** Body of the errors the account routes raise (`error.data.data`). */
export interface AccountErrorData {
  code?: 'validation' | 'invalid_credentials' | 'suspended' | 'invalid_token' | 'rate_limited' | 'reauth_required' | 'username_mismatch' | 'missing_fields' | 'failed';
  /** PocketBase validation codes by field, e.g. { username: 'validation_not_unique' }. */
  fields?: Record<string, string>;
  /** Seconds before another attempt is accepted (rate limits). */
  retryAfter?: number;
}
