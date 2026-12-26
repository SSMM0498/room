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
  id: room.id, title: room.title, author: room.author, started: new Date(room.startedAt).toISOString(), viewers: room.viewers, workshop: room.workshop,
});

export const openLives = (): LiveCard[] =>
  [...rooms.values()].filter(room => room.isOpen).sort((a, b) => b.viewers - a.viewers || b.startedAt - a.startedAt).map(toLiveCard);

export function openLive(record: RecordModel, author: RecordModel): LiveRoom {
  const room = new LiveRoom({
    id: record.id,
    title: record.title,
    author: toPublicUser(author),
    workshop: workshopOf(record),
    onOpen: () => { void announceLive(record, author.id); },
    onEnd: (reason, peak) => {
      rooms.delete(record.id);
      void adminPb()
        .then(pb => pb.collection('lives').update(record.id, { status: reason === 'stopped' ? 'stopped' : 'ended', ended: new Date().toISOString(), peak }))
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
    await notify(pb, rows.map(row => row.user), { type: 'live', actor: author, title: record.title, link: `${workshopOf(record) === 'design' ? '/design' : '/arduino'}?live=${record.id}` });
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
