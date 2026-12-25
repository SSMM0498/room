import type { Order } from '#shared/types/shop';

/** The buyer changes their mind, as long as the order has not been confirmed. */
export default defineEventHandler(async (event): Promise<Order> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const order = await pb.collection('orders').getOne(getRouterParam(event, 'id')!).catch(() => null);
  if (order?.user !== user.id) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  if (order.status !== 'received') throw createError({ statusCode: 409, statusMessage: 'This order can no longer be cancelled' });
  return toOrder(await moveOrder(pb, order.id, 'cancelled', user));
});
