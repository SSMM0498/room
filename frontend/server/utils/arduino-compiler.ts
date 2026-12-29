import { createHash } from 'node:crypto';
import PocketBase from 'pocketbase';
import type { H3Event } from 'h3';
import { ARDUINO_COMPILE_QUOTA, type ArduinoCompileResult } from '~~/shared/utils/arduino';

/**
 * Server side of the Arduino compilation: who may compile how often, the cache
 * of results, and the call to the compilation service (docker/arduino-compiler).
 * The service itself keeps nothing and is only reachable from here.
 */

const MINUTE_MS = 60_000;
const CACHE_DAYS = 30;
const CACHE_MS = CACHE_DAYS * 24 * 60 * MINUTE_MS;
const CACHE_PREFIX = 'arduino:compile:';
/** The service gives up on a sketch after 10 s; a request may also wait for its turn. */
const SERVICE_TIMEOUT_MS = 35_000;
const TOOLCHAIN_TTL_MS = 5 * MINUTE_MS;
const SESSION_TTL_MS = 10 * MINUTE_MS;

/** Failures that depend on the moment, not on the sketch: never cached. */
const TRANSIENT_CODES = new Set(['busy', 'internal', 'bad-request', 'compile-timeout', 'compile-killed']);

// ----------------------------------------------------------------- Quotas

// Compilation times of the last minute, per account or per IP address. Kept in
// memory: with several server processes each would count on its own.
const recentCompilations = new Map<string, number[]>();

export interface CompileQuota {
  allowed: boolean;
  /** Seconds to wait before the next compilation is accepted. */
  retryAfterSeconds: number;
}

export function consumeCompileQuota(key: string, limit: number, now = Date.now()): CompileQuota {
  const recent = (recentCompilations.get(key) ?? []).filter(at => now - at < MINUTE_MS);
  if (recent.length >= limit) {
    recentCompilations.set(key, recent);
    return { allowed: false, retryAfterSeconds: Math.ceil((recent[0]! + MINUTE_MS - now) / 1000) };
  }
  recent.push(now);
  recentCompilations.set(key, recent);

  if (recentCompilations.size > 10_000) {
    for (const [other, times] of recentCompilations) {
      if (times.every(at => now - at >= MINUTE_MS)) recentCompilations.delete(other);
    }
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

// Sessions PocketBase has confirmed recently, by hash of their token.
const confirmedSessions = new Map<string, { userId: string; until: number }>();

/**
 * Who is compiling: a signed-in account (20 per minute) or a visitor, counted
 * by IP address (10 per minute).
 *
 * The session cookie alone proves nothing, since its token can be forged; it
 * only counts as an account once PocketBase has accepted it. The check uses its
 * own client, so that a failure here never signs the user out.
 */
export async function compileQuotaIdentity(event: H3Event): Promise<{ key: string; limit: number }> {
  const config = useRuntimeConfig();
  const visitor = {
    key: `ip:${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}`,
    limit: ARDUINO_COMPILE_QUOTA.visitor,
  };

  const cookie = config.COOKIE_NAME ? getCookie(event, config.COOKIE_NAME) : undefined;
  if (!cookie || !config.POCKETBASE_URL) return visitor;

  try {
    const pb = new PocketBase(config.POCKETBASE_URL);
    pb.authStore.loadFromCookie(cookie);
    if (!pb.authStore.token || !pb.authStore.isValid) return visitor;

    const tokenHash = createHash('sha256').update(pb.authStore.token).digest('hex');
    const now = Date.now();
    const known = confirmedSessions.get(tokenHash);
    if (known && known.until > now) {
      return { key: `user:${known.userId}`, limit: ARDUINO_COMPILE_QUOTA.account };
    }

    const { record } = await pb.collection('users').authRefresh();
    if (confirmedSessions.size > 10_000) confirmedSessions.clear();
    confirmedSessions.set(tokenHash, { userId: record.id, until: now + SESSION_TTL_MS });
    return { key: `user:${record.id}`, limit: ARDUINO_COMPILE_QUOTA.account };
  } catch {
    return visitor;
  }
}

// ------------------------------------------------------------------ Cache

interface CachedCompilation {
  at: number;
  result: ArduinoCompileResult;
}

let lastPurgeAt = 0;
/** The cache is on the disk of the server, and visitors fill it: about 500 MB at the very most. */
const MAX_ENTRIES = 4000;
const MAX_ENTRY_BYTES = 128 * 1024;
let entries: Promise<Set<string>> | null = null;

/** Makes room for one more entry: the oldest go first (those of before the last restart in no particular order). */
async function makeRoom(key: string): Promise<void> {
  const storage = useStorage('data');
  const known = await (entries ??= storage.getKeys(CACHE_PREFIX).then(keys => new Set(keys)));
  known.delete(key);
  known.add(key);
  for (const oldest of known) {
    if (known.size <= MAX_ENTRIES) break;
    known.delete(oldest);
    await storage.removeItem(oldest);
  }
}

/** To raise when the service gives something else for a program run line by line (docker/arduino-compiler/debug.go). */
const DEBUG_FORMAT = 'debug-2';

/** Fingerprint of a compilation: the board, the toolchain version and the sketch, and whether it is to be run line by line. */
export function compileCacheKey(board: string, toolchain: string, code: string, debug = false): string {
  return createHash('sha256').update(`${board}\n${toolchain}\n${debug ? `${DEBUG_FORMAT}\n` : ''}${code}`).digest('hex');
}

export async function readCompileCache(key: string): Promise<ArduinoCompileResult | null> {
  const storage = useStorage('data');
  const entry = await storage.getItem<CachedCompilation>(CACHE_PREFIX + key);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_MS) {
    await storage.removeItem(CACHE_PREFIX + key);
    return null;
  }
  return entry.result;
}

/** Successes and compilation errors are both kept for 30 days. */
export async function writeCompileCache(key: string, result: ArduinoCompileResult): Promise<void> {
  if (!result.ok && result.errors.some(error => TRANSIENT_CODES.has(error.code))) return;
  if (JSON.stringify(result).length > MAX_ENTRY_BYTES) return;
  const storage = useStorage('data');
  await makeRoom(CACHE_PREFIX + key);
  await storage.setItem<CachedCompilation>(CACHE_PREFIX + key, { at: Date.now(), result });

  // Entries nobody asks for again are never read, hence never expire on their
  // own: sweep them once a day.
  const now = Date.now();
  if (now - lastPurgeAt > 24 * 60 * MINUTE_MS) {
    lastPurgeAt = now;
    void purgeCompileCache(now);
  }
}

async function purgeCompileCache(now: number): Promise<void> {
  const storage = useStorage('data');
  for (const key of await storage.getKeys(CACHE_PREFIX)) {
    const entry = await storage.getItem<CachedCompilation>(key);
    if (!entry || now - entry.at > CACHE_MS) await storage.removeItem(key);
  }
}

// ---------------------------------------------------------------- Service

let toolchain: { id: string; until: number } | null = null;

function serviceUrl(): string {
  return String(useRuntimeConfig().ARDUINO_COMPILER_URL).replace(/\/+$/, '');
}

/**
 * Identifier of the toolchain the service runs (arduino-cli, core and library
 * versions). It is part of the cache key: a new toolchain invalidates the cache.
 */
export async function compilerToolchain(): Promise<string> {
  const now = Date.now();
  if (toolchain && toolchain.until > now) return toolchain.id;
  try {
    const answer = await $fetch<{ toolchain: string }>(`${serviceUrl()}/version`, { timeout: 5000 });
    toolchain = { id: answer.toolchain, until: now + TOOLCHAIN_TTL_MS };
    return answer.toolchain;
  } catch (error) {
    // Service down: the last known toolchain still lets the cache answer.
    if (toolchain) return toolchain.id;
    throw error;
  }
}

export async function callCompilerService(board: string, code: string, debug = false): Promise<ArduinoCompileResult> {
  return await $fetch<ArduinoCompileResult>(`${serviceUrl()}/compile`, {
    method: 'POST',
    body: { board, code, ...(debug ? { debug } : {}) },
    timeout: SERVICE_TIMEOUT_MS,
  });
}

/** Compiles a sketch, or takes the result of the same one from the cache. Throws when the service cannot be reached. */
export async function compileSketch(board: string, code: string, debug = false) {
  const key = compileCacheKey(board, await compilerToolchain(), code, debug);
  const cached = await readCompileCache(key);
  if (cached) return { ...cached, cached: true };

  const result = await callCompilerService(board, code, debug);
  // A service of before the runs line by line ignores the request: its answer is not the one to keep.
  if (!debug || !result.ok || result.debug) await writeCompileCache(key, result);
  return { ...result, cached: false };
}
