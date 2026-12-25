import type { CourseCard, Theme } from '#shared/types/school';

export interface CatalogShelf {
  theme: Theme;
  courses: CourseCard[];
}

export interface CatalogSections {
  featured: CourseCard[];
  latest: CourseCard[];
  shelves: CatalogShelf[];
}

/**
 * The catalog, laid out as shelves: a "featured" row, a "latest" row, then one
 * row per theme. Everything is built from a single page of public courses
 * grouped by theme, so twenty themes cost one query, not twenty.
 */
export default defineEventHandler(async (): Promise<CatalogSections> => {
  const pb = await adminPb();
  const [themes, records] = await Promise.all([
    pb.collection('themes').getFullList({ sort: 'order,name' }),
    pb.collection('courses').getList(1, 200, {
      filter: 'status = "public"',
      sort: '-featured,-published_at,-created',
      expand: COURSE_EXPAND,
    }),
  ]);

  const cards = await toCourseCards(pb, records.items);
  const byId = new Map(cards.map(card => [card.id, card]));

  const featured = cards.filter(card => card.featured).slice(0, 12);
  const date = (card: CourseCard) => card.published_at ?? card.created;
  const latest = [...cards].sort((a, b) => date(b).localeCompare(date(a))).slice(0, 12);

  const shelves = themes
    .map((theme) => {
      const courses = records.items
        .filter(record => (record.themes as string[] | undefined)?.includes(theme.id))
        .map(record => byId.get(record.id))
        .filter((card): card is CourseCard => !!card)
        .slice(0, 12);
      return { theme: toTheme(theme), courses };
    })
    .filter(shelf => shelf.courses.length > 0);

  return { featured, latest, shelves };
});
