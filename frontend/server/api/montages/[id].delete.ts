/** Deletes a montage: its owner only (an administrator sets it to removed instead). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const montage = await loadOwnedMontage(pb, getRouterParam(event, 'id')!, user);
  await pb.collection('montages').delete(montage.id);
  return { ok: true };
});
