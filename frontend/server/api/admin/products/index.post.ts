export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const pb = await adminPb();
  const data = await productFields(pb, await readBody(event), true);
  const product = await pb.collection('products').create(data).catch(() => {
    throw createError({ statusCode: 409, statusMessage: 'Another product already has this name' });
  });
  await audit(pb, admin, 'product.create', { type: 'product', id: product.id }, { name: data.name });
  return { id: product.id };
});
