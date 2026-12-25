/** Creates a montage in My montages (draft): a circuit, or a 3D model when `workshop` is `design`. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const body = await readBody<{ title?: string; circuit?: unknown; description?: string; workshop?: unknown }>(event) ?? {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });
  const workshop = workshopNamed(body.workshop);
  const checked = validateWorkshopDocument(workshop, body.circuit);
  if ('problem' in checked) throw createError({ statusCode: 422, statusMessage: 'Invalid montage', data: { code: checked.problem } });

  const pb = await adminPb();
  await assertMontageQuota(pb, user.id);
  const created = await pb.collection('montages').create({
    title,
    description: typeof body.description === 'string' ? body.description.slice(0, 5000) : '',
    owner: user.id,
    circuit: checked.document,
    workshop,
    status: 'draft',
  });
  return await montageDetail(pb, created.id, user);
});
