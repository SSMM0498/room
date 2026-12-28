/** Every path, whatever its status, with the ids the editor needs. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const pb = await adminPb();
  const [items, exclusive] = await Promise.all([
    pb.collection('paths').getFullList({ sort: 'order,title', expand: PATH_EXPAND }),
    pb.collection('courses').getFullList({ filter: 'only_in != ""', fields: 'id,only_in' }),
  ]);
  return items.map(p => ({
    ...toPathCard(p),
    courseIds: (p.courses ?? []) as string[],
    finalProjectId: (p.final_project || null) as string | null,
    /** Shown in this path only. */
    exclusiveIds: exclusive.filter(c => c.only_in === p.id).map(c => c.id),
    order: (p.order ?? 0) as number,
  }));
});
