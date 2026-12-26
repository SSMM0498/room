/** Says whether an answer of the tutor helped. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const body = await readBody<{ useful?: unknown }>(event);
  if (typeof body?.useful !== 'boolean') throw createError({ statusCode: 400, statusMessage: 'useful must be true or false' });
  const pb = await adminPb();
  const exchange = await pb.collection('tutor_exchanges')
    .getFirstListItem(pb.filter('id = {:id} && user = {:user}', { id: getRouterParam(event, 'id') ?? '', user: user.id })).catch(() => null);
  if (!exchange) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  await pb.collection('tutor_exchanges').update(exchange.id, { useful: body.useful ? 'yes' : 'no' });
  return { ok: true };
});
