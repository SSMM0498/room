import type { RecordModel } from 'pocketbase';
import PocketBase from 'pocketbase';
import type { LiveCard } from '#shared/types/live';
import { LiveRoom } from './live-room';

/**
 * The lives in progress. They are kept in the memory of this server: with several
 * instances of the site, everyone in a live must reach the same one.
 */
const holder = globalThis as typeof globalThis & { __roomLives?: Map<string, LiveRoom> };
const rooms = holder.__roomLives ??= new Map<string, LiveRoom>();

export const getLive = (id: string): LiveRoom | null => rooms.get(id) ?? null;

export const liveOf = (userId: string): LiveRoom | null => [...rooms.values()].find(room => room.author.id === userId) ?? null;

export const toLiveCard = (room: LiveRoom): LiveCard => ({
  id: room.id, title: room.title, author: room.author, started: new Date(room.startedAt).toISOString(), starts: null, viewers: room.viewers, workshop: room.workshop,
});

export const openLives = (): LiveCard[] =>
  [...rooms.values()].filter(room => room.isOpen).sort((a, b) => b.viewers - a.viewers || b.startedAt - a.startedAt).map(toLiveCard);

/** Lives one account may have announced at once, and how far ahead. */
export const MAX_PLANNED_LIVES = 10;
const PLANNED_AHEAD_MS = 90 * 24 * 3600_000;
/** An instructor may be late: an announced live is listed this long after its time. */
const PLANNED_LATE_MS = 3600_000;

/** The date of a live to announce, or null when it is not one to come. */
export function plannedDate(value: unknown, now = Date.now()): Date | null {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return at > now && at <= now + PLANNED_AHEAD_MS ? new Date(at) : null;
}

const PLANNED = 'status = "planned" && starts > {:since} && author.suspended != true';
const plannedSince = () => new Date(Date.now() - PLANNED_LATE_MS);

const toPlannedCard = (record: RecordModel): LiveCard => ({
  id: record.id, title: record.title, author: toPublicUser(record.expand?.author), started: null,
  starts: new Date(record.starts).toISOString(), viewers: 0, workshop: workshopOf(record),
});

/** Whose announced lives are asked for: `{:account}`'s own, or also those of the authors it follows. */
const WHOSE = {
  own: 'author = {:account}',
  followed: '(author = {:account} || author.followers_via_following.user ?= {:account})',
};

/** The lives announced, the next one first: everyone's, or those that concern one account. */
export async function plannedLives(account?: string, whose: keyof typeof WHOSE = 'own'): Promise<LiveCard[]> {
  const pb = await adminPb();
  const { items } = await pb.collection('lives').getList(1, 20, {
    filter: pb.filter(account ? `${PLANNED} && ${WHOSE[whose]}` : PLANNED, { since: plannedSince(), account: account ?? '' }),
    sort: 'starts',
    expand: 'author',
  });
  return items.map(toPlannedCard);
}

export async function plannedLive(id: string): Promise<LiveCard | null> {
  const pb = await adminPb();
  const { items } = await pb.collection('lives').getList(1, 1, {
    filter: pb.filter(`${PLANNED} && id = {:id}`, { since: plannedSince(), id }), expand: 'author',
  });
  return items[0] ? toPlannedCard(items[0]) : null;
}

export async function cancelPlannedLive(id: string, status: 'ended' | 'stopped') {
  await (await adminPb()).collection('lives').update(id, { status, ended: new Date().toISOString() });
}

export function openLive(record: RecordModel, author: RecordModel): LiveRoom {
  let announced = Promise.resolve();
  const room = new LiveRoom({
    id: record.id,
    title: record.title,
    author: toPublicUser(author),
    workshop: workshopOf(record),
    onOpen: () => { announced = announceLive(record, author.id); },
    onEnd: (reason, peak) => {
      rooms.delete(record.id);
      void adminPb()
        .then(pb => pb.collection('lives').update(record.id, { status: reason === 'stopped' ? 'stopped' : 'ended', ended: new Date().toISOString(), peak }))
        .catch(error => console.error('[live]', error instanceof Error ? error.message : error));
      // A live may end while its followers are still being told.
      void announced
        .then(async () => forgetLiveNews(await adminPb(), record))
        .catch(error => console.error('[live]', error instanceof Error ? error.message : error));
    },
  });
  rooms.set(record.id, room);
  return room;
}

/** An account that may no longer publish: its live ends, and it leaves the ones it follows. */
export function stopLiveOf(userId: string) {
  liveOf(userId)?.end('stopped');
  for (const room of rooms.values()) room.suspend(userId);
}

async function announceLive(record: RecordModel, author: string) {
  try {
    // Beyond a few a day, a live starts without telling the followers.
    accountRateLimit(`live-news:${author}`, 5, 24 * 3600_000);
    const pb = await adminPb();
    const rows = await pb.collection('followers').getFullList({ filter: pb.filter('following = {:id}', { id: author }), fields: 'user' });
    await notify(pb, rows.map(row => row.user), { type: 'live', actor: author, title: record.title, link: liveLink(record) });
  } catch (error) {
    console.error('[live]', error instanceof Error ? error.message : error);
  }
}

/** The session token held by the cookies of a request; it proves nothing until `accountOfToken` has checked it. */
export function tokenOfCookies(header: string | null): string | null {
  const config = useRuntimeConfig();
  const name = `${config.COOKIE_NAME}=`;
  const raw = header?.split(/;\s*/).find(part => part.startsWith(name))?.slice(name.length);
  if (!raw) return null;
  const session = new PocketBase(config.POCKETBASE_URL);
  try {
    session.authStore.loadFromCookie(decodeURIComponent(raw));
  } catch {
    return null;
  }
  return session.authStore.token || null;
}

/** The account behind a WebSocket, from the cookies it was opened with. */
export async function userOfCookies(header: string | null): Promise<RecordModel | null> {
  const token = tokenOfCookies(header);
  return token ? await accountOfToken(token) : null;
}

/** The ids of the authors an account follows. */
export async function followedBy(account?: string): Promise<Set<string>> {
  if (!account) return new Set();
  const pb = await adminPb();
  const rows = await pb.collection('followers').getFullList({ filter: pb.filter('user = {:account}', { account }), fields: 'following', batch: 500 });
  return new Set(rows.map(row => String(row.following)));
}
