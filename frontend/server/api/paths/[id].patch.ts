/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated in pathFields */

/** Edits a path. On a Community path that is online, a new text goes through the pre-sort again. */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')!;
  await requireUser(event);
  const body = await readBody<Record<string, any>>(event) ?? {};
  return await oneAtATime('paths', async () => {
    const { pb, user, path } = await loadEditablePath(event, id);
    const data = await pathFields(pb, user, body, path);
    // As for courses, the address only follows the title while the path is a draft.
    if (data.title && data.title !== path.title && path.status === 'draft') data.slug = await uniqueSlug(pb, 'paths', String(data.title), id);
    const members = membersOf({ courses: path.courses, final_project: path.final_project, ...data });
    const exclusive = await allowedExclusive(pb, user, id, wantedExclusive(body, members));
    await checkExclusive(pb, { id, author: String(data.author ?? path.author ?? '') }, members, exclusive);
    if (['title', 'description'].some(key => data[key] !== undefined && data[key] !== path[key])) {
      Object.assign(data, await reviewEdit(pb, 'paths', user, path, data));
    }
    await pb.collection('paths').update(id, data);
    await saveExclusive(pb, id, members, exclusive);
    if (isAdmin(user)) {
      await audit(pb, user, 'path.update', { type: 'path', id }, { fields: [...Object.keys(data), ...(exclusive ? ['exclusive'] : [])] });
    }
    return await reloadPathEdit(pb, id, user);
  });
});
