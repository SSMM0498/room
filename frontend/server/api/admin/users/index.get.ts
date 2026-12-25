import type { AdminUserRow, Page } from '#shared/types/school';

export default defineEventHandler(async (event): Promise<Page<AdminUserRow>> => {
  await requireAdmin(event);
  const query = getQuery(event);
  const pb = await adminPb();
  const q = String(query.q ?? '').trim();
  const result = await pb.collection('users').getList(intQuery(query.page, 1, 1, 100_000), 30, {
    filter: q ? pb.filter('username ~ {:q} || email ~ {:q} || name ~ {:q}', { q }) : '',
    sort: '-created',
  });
  return {
    items: result.items.map(u => ({ ...toSessionUser(u), suspended: !!u.suspended })),
    page: result.page,
    perPage: result.perPage,
    totalItems: result.totalItems,
    totalPages: result.totalPages,
  };
});
