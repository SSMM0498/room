import type { PathEdit } from '#shared/types/school';

/** The path as its author edits it: its courses in any status, and the note of the administrators. */
export default defineEventHandler(async (event): Promise<PathEdit> => {
  const { pb, user, path } = await loadEditablePath(event, getRouterParam(event, 'id')!);
  return await toPathEdit(pb, path, user);
});
