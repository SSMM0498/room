/** Every theme with its administrative fields. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const items = await (await adminPb()).collection('themes').getFullList({ sort: 'order,name' });
  return items.map(t => ({
    id: t.id, slug: t.slug, name: t.name, name_fr: t.name_fr ?? '', description: t.description ?? '', order: t.order ?? 0,
  }));
});
