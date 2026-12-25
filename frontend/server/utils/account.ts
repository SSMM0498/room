import { createHmac, timingSafeEqual } from 'node:crypto';
import PocketBase, { ClientResponseError } from 'pocketbase';
import { isError, type H3Event } from 'h3';
import { useRuntimeConfig } from '#imports';

/**
 * Helpers of the account routes (server/api/auth/**, server/api/me/export).
 */

/** A client with no session, for calls PocketBase accepts anonymously. */
export function plainPb(): PocketBase {
  const config = useRuntimeConfig();
  if (!config.POCKETBASE_URL) throw createError({ statusCode: 500, statusMessage: 'POCKETBASE_URL is not defined.' });
  const pb = new PocketBase(config.POCKETBASE_URL);
  pb.autoCancellation(false);
  return pb;
}

/** Public address of the app, used in the OAuth redirect (it must match the provider's settings). */
export function appUrl(event: H3Event): string {
  const config = useRuntimeConfig();
  const configured = String(config.APP_URL || '').replace(/\/+$/, '');
  return configured || getRequestURL(event).origin;
}

// --- Rate limits ------------------------------------------------------------------
// In memory: enough to slow guessing and mail flooding on one server. A restart
// resets them, and several instances would each count on their own.

const hits = new Map<string, { times: number[]; windowMs: number }>();

/** Counts a hit on `key`; throws 429 once `max` hits fall within `windowMs`. */
export function accountRateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key)?.times ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= max) {
    const retryAfter = Math.ceil((windowMs - (now - recent[0]!)) / 1000);
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts', data: { code: 'rate_limited', retryAfter } });
  }
  recent.push(now);
  hits.set(key, { times: recent, windowMs });
  // Keep the map from growing without bound.
  if (hits.size > 5000) {
    for (const [k, one] of hits) if (one.times.every((at) => now - at >= one.windowMs)) hits.delete(k);
  }
}

export const clientIp = (event: H3Event): string => getRequestIP(event, { xForwardedFor: true }) || 'unknown';

// --- PocketBase errors -------------------------------------------------------------

/**
 * Field errors of a PocketBase validation failure as { field: code }, where the
 * code is PocketBase's (e.g. "validation_not_unique"); the pages translate it.
 */
export function pbFieldErrors(error: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (error instanceof ClientResponseError) {
    const data = (error.response?.data ?? {}) as Record<string, { code?: string }>;
    for (const [field, detail] of Object.entries(data)) out[field] = detail?.code || 'invalid';
  }
  return out;
}

/** Throws the HTTP error matching a PocketBase failure; never exposes its message. */
export function failFromPb(error: unknown, fallback: { status: number; message: string; code?: string }): never {
  // An HTTP error raised by our own code passes through unchanged.
  if (isError(error)) throw error;
  const fields = pbFieldErrors(error);
  if (Object.keys(fields).length) {
    throw createError({ statusCode: 400, statusMessage: 'Validation failed', data: { code: 'validation', fields } });
  }
  if (error instanceof ClientResponseError && error.status === 429) {
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts', data: { code: 'rate_limited' } });
  }
  throw createError({ statusCode: fallback.status, statusMessage: fallback.message, data: { code: fallback.code ?? 'failed' } });
}

// --- Signed state cookie (OAuth) -----------------------------------------------------

function signature(payload: string): string {
  const config = useRuntimeConfig();
  return createHmac('sha256', String(config.COOKIE_SECRET)).update(payload).digest('base64url');
}

/** `payload.signature`: tamper-proof, not secret (the cookie is HTTP-only anyway). */
export function signValue(value: object): string {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${payload}.${signature(payload)}`;
}

export function readSignedValue<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  const [payload, mac] = raw.split('.');
  if (!payload || !mac) return null;
  const expected = Buffer.from(signature(payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()) as T;
  } catch {
    return null;
  }
}

// --- Proof of a recent sign-in with a provider -----------------------------------------

/** Set when someone comes back from Google or GitHub: it stands for the password they do not have. */
export const FRESH_COOKIE = '__room_fresh';
const FRESH_MS = 10 * 60_000;

export function rememberFreshSignIn(event: H3Event, user: string) {
  setCookie(event, FRESH_COOKIE, signValue({ fresh: user, exp: Date.now() + FRESH_MS }), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/auth', maxAge: FRESH_MS / 1000,
  });
}

export function signedInJustNow(event: H3Event, user: string): boolean {
  const proof = readSignedValue<{ fresh?: string; exp?: number }>(getCookie(event, FRESH_COOKIE));
  return proof?.fresh === user && (proof.exp ?? 0) > Date.now();
}

/** True when the password is the account's current one. Consumes a login attempt. */
export async function passwordMatches(email: string, password: string): Promise<boolean> {
  try {
    await plainPb().collection('users').authWithPassword(email, password);
    return true;
  } catch {
    return false;
  }
}
