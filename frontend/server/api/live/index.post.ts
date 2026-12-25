/** Prepares a live. It is listed, and the followers told, once the instructor's workshop is connected. */
export default defineEventHandler(async (event) => {
  const user = await requireVerified(event);
  const body = await readBody<{ title?: string; workshop?: string }>(event);
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });

  accountRateLimit(`live:${user.id}`, 60, 24 * 3600_000);

  // One live at a time: a new one takes the place of one left open.
  liveOf(user.id)?.end('finished');
  const pb = await adminPb();
  const record = await pb.collection('lives').create({ author: user.id, title, status: 'live', workshop: workshopNamed(body?.workshop) });
  openLive(record, user);
  setResponseStatus(event, 201);
  return { id: record.id };
});
