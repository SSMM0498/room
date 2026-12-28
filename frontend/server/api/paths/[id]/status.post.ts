/** Moves a path to another status, within the rules of its role. */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!;
  await requireUser(event);
  const body = await readBody<{ status?: string; note?: string }>(event);
  return await oneAtATime('paths', async () => {
    const { pb, user, path } = await loadEditablePath(event, id);
    await changeStatus(pb, user, 'paths', path, String(body?.status ?? ''), body?.note);
    return await reloadPathEdit(pb, id, user);
  });
});
