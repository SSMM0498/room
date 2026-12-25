import type { PathCard } from '#shared/types/school';

export default defineEventHandler(async (): Promise<PathCard[]> => {
  const pb = await adminPb();
  const paths = await pb.collection('paths').getFullList({ filter: 'status = "public"', sort: 'order,title', expand: PATH_EXPAND });
  return paths.map(toPathCard);
});
