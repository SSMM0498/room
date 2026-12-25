import type { MontageCard, Page } from '#shared/types/school';
import { MONTAGES_PER_PAGE } from '#shared/types/school';

/**
 * `?scope=mine`: my montages, as a list. `?scope=community`: the public ones,
 * featured first then recent, filtered by `q` (words) and `theme` (id or slug).
 * `workshop` keeps those of one workshop (`arduino` or `design`).
 */
export default defineEventHandler(async (event): Promise<MontageCard[] | Page<MontageCard>> => {
  const query = getQuery(event);
  const pb = await adminPb();

  // The montages made before the 3D workshop have no workshop: they are Arduino ones.
  const ofWorkshop = query.workshop === 'design' ? 'workshop = "design"' : query.workshop === 'arduino' ? 'workshop != "design"' : '';

  if (query.scope === 'mine') {
    const user = await requireUser(event);
    const items = await pb.collection('montages').getFullList({
      filter: pb.filter(`owner = {:u} && status != "removed"${ofWorkshop && ` && ${ofWorkshop}`}`, { u: user.id }),
      sort: '-updated',
      expand: MONTAGE_EXPAND,
    });
    return items.map(toMontageCard);
  }

  const filters = ['status = "public"'];
  if (ofWorkshop) filters.push(ofWorkshop);
  const params: Record<string, string> = {};
  const q = String(query.q ?? '').trim().slice(0, 100);
  if (q) filters.push(courseSearchFilter(pb, q));
  const theme = String(query.theme ?? '').trim();
  if (theme) {
    filters.push('(themes.id ?= {:theme} || themes.slug ?= {:theme})');
    params.theme = theme;
  }
  const perPage = MONTAGES_PER_PAGE;
  const result = await pb.collection('montages').getList(intQuery(query.page, 1, 1, 10_000), perPage, {
    filter: pb.filter(filters.join(' && '), params),
    sort: MONTAGE_SORT,
    expand: MONTAGE_EXPAND,
  });
  return {
    items: result.items.map(toMontageCard),
    page: result.page,
    perPage: result.perPage,
    totalItems: result.totalItems,
    totalPages: result.totalPages,
  };
});
