import type { MontageCard, Page } from '#shared/types/school';

/**
 * `?scope=mine`: my montages, as a list. `?scope=community`: the public ones,
 * featured first then recent, filtered by `q` (title) and `theme` (id or slug).
 */
export default defineEventHandler(async (event): Promise<MontageCard[] | Page<MontageCard>> => {
  const query = getQuery(event);
  const pb = await adminPb();
  const expand = 'owner,original_author,themes';

  if (query.scope === 'mine') {
    const user = await requireUser(event);
    const items = await pb.collection('montages').getFullList({
      filter: pb.filter('owner = {:u} && status != "removed"', { u: user.id }),
      sort: '-updated',
      expand,
    });
    return items.map(toMontageCard);
  }

  const filters = ['status = "public"'];
  const params: Record<string, string> = {};
  const q = String(query.q ?? '').trim();
  if (q) {
    filters.push('title ~ {:q}');
    params.q = q;
  }
  const theme = String(query.theme ?? '').trim();
  if (theme) {
    filters.push('(themes.id ?= {:theme} || themes.slug ?= {:theme})');
    params.theme = theme;
  }
  const perPage = 24;
  const result = await pb.collection('montages').getList(intQuery(query.page, 1, 1, 10_000), perPage, {
    filter: pb.filter(filters.join(' && '), params),
    sort: '-featured,-published_at',
    expand,
  });
  return {
    items: result.items.map(toMontageCard),
    page: result.page,
    perPage: result.perPage,
    totalItems: result.totalItems,
    totalPages: result.totalPages,
  };
});
