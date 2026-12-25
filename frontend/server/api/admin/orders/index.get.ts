import type { AdminOrder } from '#shared/types/shop';
import type { Page } from '#shared/types/school';

/** The orders, the last first. */
export default defineEventHandler(async (event): Promise<Page<AdminOrder>> => {
  await requireAdmin(event);
  const page = await (await adminPb()).collection('orders')
    .getList(intQuery(getQuery(event).page, 1, 1, 10_000), 20, { sort: '-created', expand: 'user' });
  return { ...page, items: page.items.map(toAdminOrder) };
});
