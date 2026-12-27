import type { PathCard } from '#shared/types/school';

/** The public paths; takes the filters of the catalog (`?theme=`, `?q=`…). */
export default defineEventHandler(async (event): Promise<PathCard[]> => {
  const pb = await adminPb();
  const filter = pathFilter(pb, getQuery(event));
  if (filter === null) return [];
  const paths = await pb.collection('paths').getFullList({ filter, sort: 'order,title', expand: PATH_EXPAND });
  return paths.map(toPathCard);
});
