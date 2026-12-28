import { createHmac } from 'node:crypto';
import type PocketBase from 'pocketbase';

/**
 * Figures of audience, without a cookie and without keeping who came.
 *
 * Pages tell the server when they are opened; the visits are counted in memory
 * and added to the totals of the day (collection `visits`) every half minute. To count
 * a visitor once a day, the memory holds a keyed hash of the address, the browser
 * and the day: it is never written anywhere and is forgotten the next day. After a
 * restart, those already counted that day are counted again.
 */

const KEEP_DAYS = 400;
/** Beyond, pages and sites are counted under OTHER: addresses are sent by browsers, so they can be made up. */
const MAX_NAMES = 500;
const MAX_VISITORS = 200_000;
export const OTHER = '(other)';

/** Pages counted under their own address. What names a person or a private thing is not kept. */
const PAGES = [
  /^\/$/, /^\/(about|contact|terms|privacy|catalog|shop|shop\/cart|arduino|design|publish|settings|login|register|forgot-password|design-system|admin)$/,
  /^\/me\/(learning|creations|contents|montages|orders)$/, /^\/catalog\/(course|path|theme)\/[a-z0-9-]{1,100}$/, /^\/shop\/[a-z0-9-]{1,100}$/,
];

/** The name a page is counted under: without the language, nor what follows `?` except the use of a workshop. */
export function pageName(address: unknown): string {
  if (typeof address !== 'string' || address.length > 1000 || !address.startsWith('/')) return OTHER;
  const [path, query = ''] = address.split('#')[0]!.split('?');
  const page = path!.replace(/^\/fr(?=\/|$)/, '').replace(/\/+$/, '') || '/';
  if (/^\/(circuit|montage)\/[^/]+$/.test(page)) return '/circuit/…';
  if (/^\/profile\/[^/]+$/.test(page)) return '/profile/…';
  if (page.startsWith('/auth/')) return '/auth/…';
  if (!PAGES.some(one => one.test(page))) return OTHER;
  if (page === '/arduino' || page === '/design') {
    const use = ['live', 'course'].find(key => new URLSearchParams(query).has(key));
    if (use) return `${page}?${use}`;
  }
  return page;
}

/** The host of the site a visitor comes from, or an empty text for ours, none or an unreadable one. */
export function fromName(referrer: unknown, ours: string[]): string {
  if (typeof referrer !== 'string' || !referrer || referrer.length > 2000) return '';
  try {
    const { protocol, hostname } = new URL(referrer);
    if (!/^https?:$/.test(protocol) || !/^[a-z0-9.-]{1,100}$/.test(hostname)) return '';
    return ours.includes(hostname) ? '' : hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export const isRobot = (agent: string): boolean => !agent || /bot|crawl|spider|slurp|headless|preview|monitor|curl|wget|python|node|axios/i.test(agent);

type Kind = 'site' | 'page' | 'from';
interface Tally { views: number; visitors: number }

/** The visits of a day not yet written. Pure: the clock is given. */
export class AudienceCounter {
  private day = '';
  private readonly seen = new Set<string>();
  private readonly names = new Set<string>();
  private waiting = new Map<string, Tally & { day: string; kind: Kind; name: string }>();

  constructor(private readonly secret: string) {}

  add(visit: { address: string; agent: string; page: string; from: string }, now = Date.now()) {
    const day = new Date(now).toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.seen.clear();
      this.names.clear();
    }
    const visitor = createHmac('sha256', this.secret).update(`${day}|${visit.address}|${visit.agent}`).digest('base64url').slice(0, 16);
    this.count(visitor, 'site', '');
    this.count(visitor, 'page', visit.page);
    if (visit.from) this.count(visitor, 'from', visit.from);
  }

  private count(visitor: string, kind: Kind, wanted: string) {
    let name = wanted;
    if (kind !== 'site' && !this.names.has(`${kind}|${name}`)) {
      if (this.names.size >= MAX_NAMES) name = OTHER;
      else this.names.add(`${kind}|${name}`);
    }
    const key = `${this.day}|${kind}|${name}`;
    const tally = this.waiting.get(key) ?? { day: this.day, kind, name, views: 0, visitors: 0 };
    tally.views++;
    const once = `${visitor}|${kind}|${name}`;
    if (!this.seen.has(once) && this.seen.size < MAX_VISITORS) {
      this.seen.add(once);
      tally.visitors++;
    }
    this.waiting.set(key, tally);
  }

  /** Hands over what waits, and starts again from nothing. */
  take() {
    const rows = [...this.waiting.values()];
    this.waiting = new Map();
    return rows;
  }

  /** Puts back what could not be written. */
  giveBack(rows: ReturnType<AudienceCounter['take']>) {
    for (const row of rows) {
      const key = `${row.day}|${row.kind}|${row.name}`;
      const now = this.waiting.get(key);
      this.waiting.set(key, now ? { ...row, views: now.views + row.views, visitors: now.visitors + row.visitors } : row);
    }
  }
}

let counter: AudienceCounter | null = null;
export const audience = (): AudienceCounter => (counter ??= new AudienceCounter(`audience|${useRuntimeConfig().COOKIE_SECRET}`));

let purged = '';

/** Adds the visits that wait to the totals of the database. One call at a time (`oneAtATime`). */
export async function writeAudience(pb: PocketBase) {
  const rows = audience().take();
  while (rows.length > 0) {
    const row = rows[0]!;
    try {
      const { items } = await pb.collection('visits').getList(1, 1, {
        filter: pb.filter('day = {:day} && kind = {:kind} && name = {:name}', { day: row.day, kind: row.kind, name: row.name }), fields: 'id',
      });
      if (items[0]) await pb.collection('visits').update(items[0].id, { 'views+': row.views, 'visitors+': row.visitors });
      else await pb.collection('visits').create({ ...row });
    } catch (error) {
      audience().giveBack(rows);
      throw error;
    }
    rows.shift();
  }
  const today = new Date().toISOString().slice(0, 10);
  if (purged === today) return;
  const limit = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const old = await pb.collection('visits').getList(1, 500, { filter: pb.filter('day < {:limit}', { limit }), fields: 'id' });
  for (const row of old.items) await pb.collection('visits').delete(row.id);
  if (old.items.length < 500) purged = today;
}
