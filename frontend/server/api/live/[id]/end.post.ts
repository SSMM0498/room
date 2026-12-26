/** Ends a live, or cancels one that was announced: its author, or an administrator who stops it. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const id = getRouterParam(event, 'id')!;
  const room = getLive(id);
  const live = room ?? await plannedLive(id);
  if (!live) throw createError({ statusCode: 404, statusMessage: 'This live is over' });
  const own = live.author.id === user.id;
  if (!own && !isAdmin(user)) throw createError({ statusCode: 403, statusMessage: 'Not your live' });
  if (room) room.end(own ? 'finished' : 'stopped');
  else await cancelPlannedLive(id, own ? 'ended' : 'stopped');
  if (!own) await audit(await adminPb(), user, 'live.stop', { type: 'live', id: live.id }, { title: live.title });
  return { ok: true };
});
