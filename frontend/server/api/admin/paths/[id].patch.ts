export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const pb = await adminPb();
  const body = await readBody(event) ?? {};
  return oneAtATime('paths', async () => {
    let path;
    try {
      path = await pb.collection('paths').getOne(id);
    } catch {
      throw createError({ statusCode: 404, statusMessage: 'Not found' });
    }
    const data = await pathFields(pb, body, false);
    // As for courses, the address only follows the title while the path is a draft.
    if (data.title && data.title !== path.title && path.status === 'draft') data.slug = await uniqueSlug(pb, 'paths', String(data.title), id);
    const members = membersOf({ courses: path.courses, final_project: path.final_project, ...data });
    const exclusive = wantedExclusive(body, members);
    await checkExclusive(pb, id, members, exclusive);
    await pb.collection('paths').update(id, data);
    await saveExclusive(pb, id, members, exclusive);
    await audit(pb, admin, 'path.update', { type: 'path', id }, { fields: [...Object.keys(data), ...(exclusive ? ['exclusive'] : [])] });
    return { id };
  });
});
