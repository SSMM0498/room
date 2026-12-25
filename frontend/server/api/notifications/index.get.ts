import type { NotificationList } from '#shared/types/notifications';

/** The last notifications of the signed-in account, and how many are unread. */
export default defineEventHandler(async (event): Promise<NotificationList> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const mine = pb.filter('user = {:u}', { u: user.id });
  const [last, unread] = await Promise.all([
    pb.collection('notifications').getList(1, 30, { filter: mine, sort: '-created', expand: 'actor', skipTotal: true }),
    pb.collection('notifications').getList(1, 1, { filter: `${mine} && read = false`, fields: 'id' }),
  ]);
  return { items: last.items.map(toNotification), unread: unread.totalItems };
});
