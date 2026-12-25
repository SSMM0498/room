import type { Order } from '#shared/types/shop';

/** The orders of the signed-in account, the last first. */
export default defineEventHandler(async (event): Promise<Order[]> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const orders = await pb.collection('orders').getFullList({ filter: pb.filter('user = {:u}', { u: user.id }), sort: '-created' });
  return orders.map(toOrder);
});
