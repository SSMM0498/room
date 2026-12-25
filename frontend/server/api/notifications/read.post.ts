/** Marks every notification of the signed-in account as read. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const rows = await pb.collection('notifications').getFullList({
    filter: pb.filter('user = {:u} && read = false', { u: user.id }), fields: 'id', batch: 200,
  });
  await Promise.all(rows.map(row => pb.collection('notifications').update(row.id, { read: true })));
  return { ok: true };
});
