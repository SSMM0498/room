import type { Theme } from '#shared/types/school';

export default defineEventHandler(async (): Promise<Theme[]> => {
  const pb = await adminPb();
  const themes = await pb.collection('themes').getFullList({ sort: 'order,name' });
  return themes.map(toTheme);
});
