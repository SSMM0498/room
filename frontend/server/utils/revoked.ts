import { createHash } from 'node:crypto';

/**
 * The sessions that were signed out before their end. PocketBase only knows how to
 * end all the sessions of an account at once, so the site keeps this list, on the
 * disk too: a restart must not bring a session back.
 */
const PREFIX = 'revoked:';
const DEFAULT_MS = 8 * 24 * 3600_000;
let loading: Promise<Map<string, number>> | null = null;

const keyOf = (token: string) => createHash('sha256').update(token).digest('hex');

/** When the token stops being accepted anyway, from its own content. */
export function tokenEnd(token: string, now = Date.now()): number {
  try {
    const { exp } = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString());
    if (Number.isFinite(exp)) return exp * 1000;
  } catch {
    // Not a token we can read: kept for longer than any session lasts.
  }
  return now + DEFAULT_MS;
}

async function load(): Promise<Map<string, number>> {
  const storage = useStorage('data');
  const list = new Map<string, number>();
  for (const key of await storage.getKeys(PREFIX)) {
    const until = Number(await storage.getItem(key));
    if (until > Date.now()) list.set(key.slice(PREFIX.length), until);
    else await storage.removeItem(key);
  }
  return list;
}

const list = () => (loading ??= load().catch((error) => {
  loading = null;
  throw error;
}));

export const isRevoked = async (token: string): Promise<boolean> => (await list()).has(keyOf(token));

/** To call with a token the database has accepted, so that nobody fills the list with invented ones. */
export async function revokeToken(token: string) {
  const revoked = await list();
  const now = Date.now();
  for (const [key, until] of revoked) {
    if (until > now) continue;
    revoked.delete(key);
    await useStorage('data').removeItem(PREFIX + key);
  }
  const until = tokenEnd(token, now);
  revoked.set(keyOf(token), until);
  await useStorage('data').setItem(PREFIX + keyOf(token), until);
}
