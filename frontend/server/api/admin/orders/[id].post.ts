import type { AdminOrder, OrderStatus } from '#shared/types/shop';

/** Moves an order on: confirmed, shipped, delivered or cancelled. */
export default defineEventHandler(async (event): Promise<AdminOrder> => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const body = await readBody<{ status?: OrderStatus }>(event);
  const pb = await adminPb();
  const order = await pb.collection('orders').getOne(id).catch(() => {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  });
  const updated = await moveOrder(pb, id, body?.status as OrderStatus, admin);
  await audit(pb, admin, 'order.status', { type: 'order', id }, { from: order.status, to: updated.status });
  return toAdminOrder(updated);
});
