/** Deletes a path; its courses stay, and those it kept for itself go back to the catalog. */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!;
  return await oneAtATime('paths', async () => {
    const { pb, user, path } = await loadEditablePath(event, id);
    await pb.collection('paths').delete(id);
    if (isAdmin(user)) await audit(pb, user, 'path.delete', { type: 'path', id }, { title: path.title, author: path.author });
    return { ok: true };
  });
});
