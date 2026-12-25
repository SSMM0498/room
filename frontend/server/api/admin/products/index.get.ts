import type { AdminProduct } from '#shared/types/shop';

/** Every product, drafts and archives included. */
export default defineEventHandler(async (event): Promise<AdminProduct[]> => {
  await requireAdmin(event);
  const records = await (await adminPb()).collection('products').getFullList({ sort: 'order,name', expand: 'themes' });
  return records.map(toAdminProduct);
});
