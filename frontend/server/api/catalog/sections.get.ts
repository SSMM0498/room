import type { CourseCard, MontageCard, PathCard, Theme } from '#shared/types/school';
import { LEVELS, MONTAGES_PER_PAGE } from '#shared/types/school';

export interface CatalogShelf {
  theme: Theme;
  courses: CourseCard[];
}

export interface CatalogSections {
  featured: CourseCard[];
  latest: CourseCard[];
  /** Every match of a search or a filter; absent when there is neither. */
  results?: CourseCard[];
  paths: PathCard[];
  /** The first page of the montages of the Community, and how many there are. */
  montages: MontageCard[];
  montageCount: number;
  shelves: CatalogShelf[];
}

/**
 * The catalog, laid out as shelves: a "featured" row, a "latest" row, the
 * paths, the montages of the Community, then one row per theme. The themes are built from a single page of public courses
 * grouped by theme, so twenty themes cost one query, not twenty.
 *
 * With `?q=` or a filter, the same shelves hold only the matching courses, and one list of
 * all the matches takes the place of the featured and latest rows.
 */
export default defineEventHandler(async (event): Promise<CatalogSections> => {
  const pb = await adminPb();
  const q = getQuery(event);
  const str = (key: string) => (typeof q[key] === 'string' ? (q[key] as string).trim() : '');
  const search = str('q').slice(0, 100);
  const theme = str('theme');
  const sort = str('sort');
  const filtered = ['q', 'shelf', 'workshop', 'level', 'theme', 'language', 'access', 'duration', 'sort'].some(key => str(key));

  // Paths and montages have fewer fields than courses: they leave the board when
  // it is filtered by one they do not have, or by the shelf they are not on.
  const common = ['status = "public"', search && courseSearchFilter(pb, search), theme && pb.filter('themes.slug ?= {:theme}', { theme })];
  const withPaths = str('shelf') !== 'community' && !['workshop', 'language', 'duration'].some(key => str(key));
  const withMontages = str('shelf') !== 'official' && !['level', 'language', 'access', 'duration'].some(key => str(key));
  const pathFilter = [
    ...common,
    (LEVELS as string[]).includes(str('level')) && pb.filter('level = {:v}', { v: str('level') }),
    str('access') === 'premium' ? 'access = "premium"' : str('access') === 'free' && 'access != "premium"',
  ].filter(Boolean).join(' && ');

  const [themes, records, paths, montages] = await Promise.all([
    pb.collection('themes').getFullList({ sort: 'order,name' }),
    pb.collection('courses').getList(1, 200, {
      filter: courseFilter(pb, q),
      sort: '-featured,-published_at,-created',
      expand: COURSE_EXPAND,
    }),
    !withPaths ? [] : pb.collection('paths').getFullList({
      filter: pathFilter,
      sort: 'order,title',
      expand: PATH_EXPAND,
    }),
    !withMontages ? null : pb.collection('montages').getList(1, MONTAGES_PER_PAGE, {
      filter: [...common, workshopFilter(str('workshop'))].filter(Boolean).join(' && '),
      sort: MONTAGE_SORT,
      expand: MONTAGE_EXPAND,
    }),
  ]);
  const extras = { paths: paths.map(toPathCard), montages: (montages?.items ?? []).map(toMontageCard), montageCount: montages?.totalItems ?? 0 };

  const cards = await toCourseCards(pb, records.items);
  // Without a sort, the featured courses come first, then the recent ones.
  if (sort === 'popular') cards.sort((a, b) => b.stats.learners - a.stats.learners);
  if (sort === 'useful') cards.sort((a, b) => (b.stats.useful - b.stats.notUseful) - (a.stats.useful - a.stats.notUseful));

  const featured = cards.filter(card => card.featured).slice(0, 12);
  const date = (card: CourseCard) => card.published_at ?? card.created;
  const latest = [...cards].sort((a, b) => date(b).localeCompare(date(a))).slice(0, 12);

  const shelves = themes
    .map(record => ({
      theme: toTheme(record),
      courses: cards.filter(card => card.themes.some(t => t.id === record.id)).slice(0, 12),
    }))
    .filter(shelf => shelf.courses.length > 0);

  if (filtered) return { featured: [], latest: [], results: cards, ...extras, shelves };

  return { featured, latest, ...extras, shelves };
});
