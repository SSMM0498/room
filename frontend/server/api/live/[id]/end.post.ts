/** Ends a live: its author, or an administrator who stops it. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const room = getLive(getRouterParam(event, 'id')!);
  if (!room) throw createError({ statusCode: 404, statusMessage: 'This live is over' });
  const own = room.author.id === user.id;
  if (!own && !isAdmin(user)) throw createError({ statusCode: 403, statusMessage: 'Not your live' });
  room.end(own ? 'finished' : 'stopped');
  if (!own) await audit(await adminPb(), user, 'live.stop', { type: 'live', id: room.id }, { title: room.title });
  return { ok: true };
});
