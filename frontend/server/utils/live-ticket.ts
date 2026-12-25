import { randomBytes } from 'node:crypto';
import type { RecordModel } from 'pocketbase';

/**
 * Tickets for the WebSocket of a live.
 *
 * Online, the pages and the lives are on two hosts, and the session cookie is
 * only sent to the host of the pages. The browser therefore asks for a ticket
 * there (`live/[id]/ticket`), then shows it when it opens the WebSocket. A
 * ticket is good for one live, once, for a short time.
 */
const TTL_MS = 30_000;
const MAX_TICKETS = 10_000;
const tickets = new Map<string, { token: string; live: string; until: number }>();

export function createLiveTicket(live: string, token: string): string {
  const now = Date.now();
  for (const [key, ticket] of tickets) if (ticket.until <= now) tickets.delete(key);
  if (tickets.size >= MAX_TICKETS) throw createError({ statusCode: 503, statusMessage: 'Too many connections' });
  const key = randomBytes(32).toString('base64url');
  tickets.set(key, { token, live, until: now + TTL_MS });
  return key;
}

/** The account behind a ticket, which is spent. */
export async function userOfTicket(live: string, key: string): Promise<RecordModel | null> {
  const ticket = tickets.get(key);
  tickets.delete(key);
  if (!ticket || ticket.live !== live || ticket.until <= Date.now()) return null;
  return await accountOfToken(ticket.token);
}
