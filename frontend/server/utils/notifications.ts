import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';
import type { NotificationType, NotificationView } from '#shared/types/notifications';

/** The collections of what is published. */
export type Publishable = 'courses' | 'montages' | 'paths';

interface Notice {
  type: NotificationType;
  /** Who did it; never told about their own action. */
  actor?: string;
  title?: string;
  detail?: string;
  /** A page of the site, without the language. */
  link: string;
}

/**
 * Tells accounts that something happened. It never fails: the action it follows is
 * already done, and matters more than its announcement.
 */
export async function notify(pb: PocketBase, to: string | string[], notice: Notice) {
  const targets = [...new Set([to].flat())].filter(id => id && id !== notice.actor);
  const results = await Promise.allSettled(targets.map(user => pb.collection('notifications').create({
    user,
    actor: notice.actor ?? '',
    type: notice.type,
    title: (notice.title ?? '').slice(0, 200),
    detail: (notice.detail ?? '').slice(0, 200),
    link: notice.link,
    read: false,
  })));
  for (const result of results) {
    if (result.status === 'rejected') console.error('[notifications]', result.reason instanceof Error ? result.reason.message : result.reason);
  }
}

/** The same, to every administrator. */
export async function notifyAdmins(pb: PocketBase, notice: Notice) {
  const admins = await pb.collection('users').getFullList({ filter: 'role = "admin" && suspended != true', fields: 'id' }).catch(() => []);
  await notify(pb, admins.map(admin => admin.id), notice);
}

export const contentLink = (collection: Publishable, record: RecordModel): string =>
  collection === 'montages' ? `/circuit/${record.id}` : `/catalog/${collection === 'paths' ? 'path' : 'course'}/${record.slug}`;

/** A course, a montage or a path has just become public: its author's followers hear about it, once. */
export async function announcePublication(pb: PocketBase, collection: Publishable, record: RecordModel) {
  const author: string = record.author ?? record.owner;
  const rows = await pb.collection('followers')
    .getFullList({ filter: pb.filter('following = {:id}', { id: author }), fields: 'user' })
    .catch(() => []);
  await notify(pb, rows.map(row => row.user), { type: 'course', actor: author, title: record.title, link: contentLink(collection, record) });
}

/** The page of a live, for those who follow it. */
export const liveLink = (record: RecordModel): string => `${workshopOf(record) === 'design' ? '/design' : '/arduino'}?live=${record.id}`;

/** A live is over: its news leads nowhere any more. What is missed here, the backend deletes after a day. */
export async function forgetLiveNews(pb: PocketBase, record: RecordModel) {
  const rows = await pb.collection('notifications').getFullList({
    filter: pb.filter('type = "live" && link = {:link}', { link: liveLink(record) }), fields: 'id', batch: 500,
  });
  await Promise.allSettled(rows.map(row => pb.collection('notifications').delete(row.id)));
}

/** Expects the record expanded with `actor`. */
export function toNotification(record: RecordModel): NotificationView {
  return {
    id: record.id,
    type: record.type,
    actor: record.actor ? toPublicUser(record.expand?.actor) : null,
    title: record.title ?? '',
    detail: record.detail ?? '',
    link: record.link ?? '',
    read: !!record.read,
    created: record.created,
  };
}
