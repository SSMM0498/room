/**
 * Pure rules of the account area, shared by the server routes and the pages so
 * both sides agree on what a valid username or redirect target is.
 */

export const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,30}$/;
export const PASSWORD_MIN_LENGTH = 8;
export const BIO_MAX_LENGTH = 1000;
export const NAME_MAX_LENGTH = 80;

export function isValidUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value);
}

/**
 * Turns anything (an e-mail local part, a provider's login) into a string that
 * satisfies the username rules, or '' when nothing usable is left.
 */
export function sanitizeUsername(value: string): string {
  const cleaned = value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_.-]+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 30);
  return cleaned;
}

/**
 * A username derived from `source` (usually the part of an e-mail before the
 * "@") that `isTaken` does not report as used. A numeric suffix makes it
 * unique; the base is shortened first so the result stays within 30 characters.
 */
export async function deriveUsername(
  source: string,
  isTaken: (candidate: string) => boolean | Promise<boolean>,
): Promise<string> {
  const local = source.includes('@') ? source.split('@')[0]! : source;
  let base = sanitizeUsername(local);
  if (base.length < 3) base = (base + 'user').slice(0, 30);
  if (!(await isTaken(base))) return base;
  for (let n = 2; n < 10_000; n++) {
    const suffix = String(n);
    const candidate = base.slice(0, 30 - suffix.length) + suffix;
    if (!(await isTaken(candidate))) return candidate;
  }
  // Practically unreachable; a random tail still gives a valid name.
  return base.slice(0, 22) + Math.random().toString(36).slice(2, 10);
}

/**
 * A redirect target is kept only when it is a path of this site. Anything that
 * a browser could read as another origin ("//evil.test", "/\evil.test",
 * "https://...", control characters) falls back to `fallback`, so a crafted
 * link cannot use the login pages as an open redirect.
 */
export function safeRedirect(target: unknown, fallback = '/'): string {
  if (typeof target !== 'string' || target.length === 0 || target.length > 512) return fallback;
  if (!target.startsWith('/')) return fallback;
  if (target.startsWith('//') || target.startsWith('/\\')) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(target)) return fallback;
  // Never send someone back to the OAuth endpoints themselves.
  if (target.startsWith('/api/')) return fallback;
  return target;
}

/** The page asked before signing in, or null: the home is not one to go back to. */
function askedPage(from?: string): string | null {
  const target = safeRedirect(from, '/');
  return /^\/(fr\/?)?$/.test(target) ? null : target;
}

/** Where a sign-in leads: "My learning", unless a page asked for the account. */
export const arrivalPath = (from?: string): string => askedPage(from) ?? '/me/learning';

/** The guide of a new account, which keeps the page they came from. */
export function welcomePath(from?: string): string {
  const target = askedPage(from);
  return target ? `/welcome?redirect=${encodeURIComponent(target)}` : '/welcome';
}

export const OAUTH_PROVIDERS = ['google', 'github'] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return typeof value === 'string' && (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

/** Loose e-mail check: the real validation is PocketBase's. */
export function looksLikeEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
