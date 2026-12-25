/** Every path, whatever its status, with the ids the editor needs. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const items = await (await adminPb()).collection('paths').getFullList({ sort: 'order,title', expand: 'themes' });
  return items.map(p => ({
    ...toPathCard(p),
    courseIds: (p.courses ?? []) as string[],
    finalProjectId: (p.final_project || null) as string | null,
    order: p.order ?? 0,
  }));
});
