/** Moves a montage to another status, within the rules of its role. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const body = await readBody<{ status?: string; note?: string }>(event);
  let montage;
  try {
    montage = await pb.collection('montages').getOne(getRouterParam(event, 'id')!);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }
  await changeStatus(pb, user, 'montages', montage, String(body?.status ?? ''), body?.note);
  return await montageDetail(pb, montage.id, user);
});
