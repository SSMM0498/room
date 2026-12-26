import type { TutorContent } from '#shared/types/tutor';

/** What the search field offers while someone types: at most six contents of the school. */
export default defineEventHandler(async (event): Promise<TutorContent[]> => {
  const { q, locale } = getQuery(event);
  const search = typeof q === 'string' ? q.trim().slice(0, 100) : '';
  if (search.length < 2) return [];
  accountRateLimit(`suggest:${clientIp(event)}`, 120, 60_000);
  const found = await findContents(await adminPb(), search, locale === 'fr' ? 'fr' : 'en', 2);
  return found.slice(0, 6);
});
