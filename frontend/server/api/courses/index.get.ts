import type { CourseCard, Page } from '#shared/types/school';
import { LANGUAGES, LEVELS } from '#shared/types/school';

/** The public catalog: official courses and Community tutorials. */
export default defineEventHandler(async (event): Promise<Page<CourseCard>> => {
  const q = getQuery(event);
  const pb = await adminPb();
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

  const where: string[] = ['status = "public"'];
  const add = (expr: string, params: Record<string, unknown>) => where.push(pb.filter(expr, params));

  const shelf = str(q.shelf);
  if (shelf === 'official') where.push('kind = "course"');
  else if (shelf === 'community') where.push('kind = "tutorial"');

  const search = str(q.q).slice(0, 100);
  if (search) add('(title ~ {:q} || description ~ {:q})', { q: search });
  if ((LEVELS as string[]).includes(str(q.level))) add('level = {:v}', { v: str(q.level) });
  if ((LANGUAGES as string[]).includes(str(q.language))) add('language = {:v}', { v: str(q.language) });
  if (str(q.board) === 'uno') add('board = {:v}', { v: 'uno' });
  if (str(q.theme)) add('themes.slug ?= {:v}', { v: str(q.theme) });
  // A course saved without an access value is a free one.
  if (str(q.access) === 'premium') where.push('access = "premium"');
  else if (str(q.access) === 'free') where.push('access != "premium"');
  const band = durationFilter(str(q.duration));
  if (band) where.push(`(${band})`);

  const filter = where.join(' && ');
  const page = intQuery(q.page, 1, 1, 10_000);
  const perPage = intQuery(q.perPage, 12, 1, 48);
  const sort = str(q.sort) || 'recent';

  // Recency is a column. Popularity and usefulness are counted in other
  // collections, so those two sorts rank the whole (small) match in memory.
  if (sort === 'popular' || sort === 'useful') {
    const all = await pb.collection('courses').getFullList({ filter, expand: COURSE_EXPAND, batch: 200 });
    const stats = await courseStatsChunked(pb, all.map(c => c.id));
    const score = (id: string) => {
      const s = stats.get(id)!;
      return sort === 'popular' ? s.learners : s.useful - s.notUseful;
    };
    all.sort((a, b) => score(b.id) - score(a.id) || String(b.published_at).localeCompare(String(a.published_at)));
    const start = (page - 1) * perPage;
    return {
      items: all.slice(start, start + perPage).map(c => toCourseCard(c, stats.get(c.id))),
      page,
      perPage,
      totalItems: all.length,
      totalPages: Math.max(1, Math.ceil(all.length / perPage)),
    };
  }

  const result = await pb.collection('courses').getList(page, perPage, {
    filter,
    sort: '-published_at,-created',
    expand: COURSE_EXPAND,
  });
  return {
    items: await toCourseCards(pb, result.items),
    page: result.page,
    perPage: result.perPage,
    totalItems: result.totalItems,
    totalPages: Math.max(1, result.totalPages),
  };
});
