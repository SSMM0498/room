import type { LiveCard } from '#shared/types/live';

/**
 * The lives in progress, the most followed first, then those announced, the
 * next one first: for a signed-in account, its own and those of the authors it
 * follows. `?mine=1`: only those the caller has announced.
 */
export default defineEventHandler(async (event): Promise<LiveCard[]> => {
  if (getQuery(event).mine) return await plannedLives((await requireUser(event)).id);
  // The lives in progress are in memory: they show even when the database does not answer.
  const planned = getUser(event).then(user => plannedLives(user?.id, 'followed')).catch(() => []);
  return [...openLives(), ...await planned];
});
