import type { SiteErrorView } from '#shared/types/figures';
import type { Page } from '#shared/types/school';

/** The errors met on the site, the last seen first. `?resolved=1` for those marked as fixed. */
export default defineEventHandler(async (event): Promise<Page<SiteErrorView>> => {
  await requireAdmin(event);
  const pb = await adminPb();
  const query = getQuery(event);
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const result = await pb.collection('errors').getList(page, 20, {
    filter: query.resolved === '1' ? 'resolved = true' : 'resolved != true', sort: '-last_seen',
  });
  return { items: result.items.map(toSiteError), page: result.page, perPage: result.perPage, totalItems: result.totalItems, totalPages: result.totalPages };
});
