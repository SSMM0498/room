/** Edits a product. Its address stays, and past orders keep the price they were made at. */
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const pb = await adminPb();
  const data = await productFields(pb, await readBody(event), false);
  await inTurn(() => pb.collection('products').update(id, data)).catch(() => {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  });
  await audit(pb, admin, 'product.update', { type: 'product', id }, { fields: Object.keys(data) });
  return { id };
});
