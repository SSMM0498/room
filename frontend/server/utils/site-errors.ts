import { createHash } from 'node:crypto';
import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type { SiteErrorSource, SiteErrorView } from '#shared/types/figures';

/**
 * The errors met on the site, gathered by text (collection `errors`): how many
 * times, where, since when. They wait in memory and are written every half minute,
 * so that a page in a loop costs one write. What could name someone is taken out.
 */

export interface SiteErrorReport { source: SiteErrorSource; message: string; stack: string; place: string; browser: string }

/** Different errors held at the same time; reports are sent by browsers, so they can be made up. */
const MAX_WAITING = 100;
/** Different errors kept: the oldest are forgotten first. */
const MAX_KEPT = 1000;

/** Without e-mail addresses, tokens, nor what follows `?` in an address. */
export function withoutPersonal(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<email>')
    .replace(/((?:https?:\/|\.{0,2})\/[^\s?"'<>()]*)\?[^\s"'<>)]*/g, '$1')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<token>');
}

/** Two errors are the same when their texts only differ by numbers, identifiers and addresses. */
export function fingerprint(source: SiteErrorSource, message: string): string {
  const shape = message.replace(/https?:\/\/\S+/g, '<url>').replace(/\b(?=\w*\d)\w{8,}\b/g, '<id>').replace(/\d+/g, '0');
  return createHash('sha256').update(`${source}|${shape}`).digest('hex').slice(0, 32);
}

const text = (value: unknown, max: number): string => (typeof value === 'string' ? withoutPersonal(value.slice(0, max * 2)).slice(0, max) : '');

/** A report as it may be kept, or null when it says nothing. */
export function checkReport(source: SiteErrorSource, raw: unknown, agent = ''): SiteErrorReport | null {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const message = text(body.message, 500).trim();
  if (!message) return null;
  return { source, message, stack: text(body.stack, 4000), place: text(body.place, 200).split('?')[0]!, browser: browserName(agent) };
}

/** Enough to try again with the same browser, not enough to recognise someone. */
export function browserName(agent: string): string {
  const system = /iPhone|iPad/.exec(agent)?.[0] ?? (/Android/.test(agent) ? 'Android' : /Windows/.test(agent) ? 'Windows' : /Mac OS/.test(agent) ? 'macOS' : /Linux/.test(agent) ? 'Linux' : '');
  const found = /(Edg|OPR|Firefox|FxiOS|CriOS|Chrome)\/(\d+)/.exec(agent.replace(/Chrome(?=.*(?:Edg|OPR)\/)/, '')) ?? /(Version)\/(\d+).*Safari/.exec(agent);
  const names: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', FxiOS: 'Firefox', CriOS: 'Chrome', Version: 'Safari' };
  return [found && `${names[found[1]!] ?? found[1]} ${found[2]}`, system].filter(Boolean).join(' · ');
}

const waiting = new Map<string, SiteErrorReport & { count: number; at: string }>();

export function reportError(report: SiteErrorReport | null) {
  if (!report) return;
  const key = fingerprint(report.source, report.message);
  const known = waiting.get(key);
  if (!known && waiting.size >= MAX_WAITING) return;
  waiting.set(key, { ...report, count: (known?.count ?? 0) + 1, at: new Date().toISOString() });
}

/** Writes the errors that wait. One call at a time (`oneAtATime`). */
export async function writeErrors(pb: PocketBase) {
  let added = false;
  for (const [key, { count, at, ...report }] of [...waiting]) {
    const { items: [known] } = await pb.collection('errors').getList(1, 1, { filter: pb.filter('fingerprint = {:key}', { key }) });
    // One that comes back after it was marked as fixed is open again.
    if (known) await pb.collection('errors').update(known.id, { ...report, 'count+': count, last_seen: at, resolved: false });
    else await pb.collection('errors').create({ ...report, fingerprint: key, count, last_seen: at, resolved: false });
    added ||= !known;
    const now = waiting.get(key)!;
    if (now.count > count) now.count -= count;
    else waiting.delete(key);
    // Browsers can send anything: only the errors of the server are worth a message.
    if ((!known || known.resolved) && report.source === 'server') {
      await notifyAdmins(pb, { type: 'error', title: report.message, link: '/admin?tab=errors' });
    }
  }
  if (!added) return;
  const kept = await pb.collection('errors').getList(1, 1, { fields: 'id' });
  if (kept.totalItems <= MAX_KEPT) return;
  const oldest = await pb.collection('errors').getList(1, Math.min(200, kept.totalItems - MAX_KEPT), { sort: 'last_seen', fields: 'id' });
  for (const row of oldest.items) await pb.collection('errors').delete(row.id);
}

export const toSiteError = (record: RecordModel): SiteErrorView => ({
  id: record.id,
  source: record.source,
  message: record.message,
  stack: record.stack ?? '',
  place: record.place ?? '',
  browser: record.browser ?? '',
  count: record.count,
  firstSeen: record.created,
  lastSeen: record.last_seen,
  resolved: !!record.resolved,
});
