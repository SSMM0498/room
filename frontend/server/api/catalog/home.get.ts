import type { CourseCard, PathCard } from '#shared/types/school';

export interface CatalogHome {
  featured: CourseCard[];
  paths: PathCard[];
  community: CourseCard[];
  tryCourse: CourseCard | null;
}

/** What the home page shows: a few of each shelf, and one course to try without an account. */
export default defineEventHandler(async (): Promise<CatalogHome> => {
  const pb = await adminPb();
  const list = (filter: string, sort: string, perPage: number, expand = COURSE_EXPAND) =>
    pb.collection('courses').getList(1, perPage, { filter, sort, expand }).then(r => r.items);

  const [featured, paths, communityFeatured, communityRecent, free] = await Promise.all([
    list('status = "public" && kind = "course" && featured = true', '-published_at,-created', 6),
    pb.collection('paths').getList(1, 6, { filter: 'status = "public"', sort: '-featured,order,title', expand: PATH_EXPAND }),
    list('status = "public" && kind = "tutorial" && featured = true', '-published_at,-created', 6),
    list('status = "public" && kind = "tutorial"', '-published_at,-created', 6),
    list('status = "public" && kind = "course" && access != "premium"', '-featured,-published_at,-created', 1),
  ]);

  // Featured tutorials first, completed with the most recent ones.
  const seen = new Set(communityFeatured.map(c => c.id));
  const community = [...communityFeatured, ...communityRecent.filter(c => !seen.has(c.id))].slice(0, 6);

  const cards = await toCourseCards(pb, [...featured, ...community, ...free]);
  return {
    featured: cards.slice(0, featured.length),
    paths: paths.items.map(toPathCard),
    community: cards.slice(featured.length, featured.length + community.length),
    tryCourse: free.length ? cards[cards.length - 1]! : null,
  };
});
