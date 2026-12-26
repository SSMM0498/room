import type { LiveCard } from '#shared/types/live';

/** A live in progress or announced, and whether the reader may end it. */
export default defineEventHandler(async (event): Promise<LiveCard & { canEnd: boolean; signedIn: boolean }> => {
  const id = getRouterParam(event, 'id')!;
  const room = getLive(id);
  const live = room ? toLiveCard(room) : await plannedLive(id);
  if (!live) throw createError({ statusCode: 404, statusMessage: 'This live is over' });
  const user = await getUser(event);
  return { ...live, canEnd: isAdmin(user) || live.author.id === user?.id, signedIn: !!user };
});
