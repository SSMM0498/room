import type { LiveCard } from '#shared/types/live';

/** A live in progress, and whether the reader may end it. */
export default defineEventHandler(async (event): Promise<LiveCard & { canEnd: boolean; signedIn: boolean }> => {
  const room = getLive(getRouterParam(event, 'id')!);
  if (!room) throw createError({ statusCode: 404, statusMessage: 'This live is over' });
  const user = await getUser(event);
  return { ...toLiveCard(room), canEnd: isAdmin(user) || room.author.id === user?.id, signedIn: !!user };
});
