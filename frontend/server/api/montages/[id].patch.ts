/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
/** Edits a montage: its owner only. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const montage = await loadOwnedMontage(pb, getRouterParam(event, 'id')!, user);
  const body = await readBody<Record<string, any>>(event) ?? {};

  const data: Record<string, unknown> = {};
  if (typeof body.title === 'string') {
    const title = body.title.trim();
    if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });
    data.title = title;
  }
  if (typeof body.description === 'string') data.description = body.description.slice(0, 5000);
  if (body.circuit !== undefined) {
    const problem = validateMontageDocument(body.circuit);
    if (problem) throw createError({ statusCode: 422, statusMessage: 'Invalid montage', data: { code: problem } });
    data.circuit = body.circuit;
  }
  if (body.themes !== undefined) data.themes = await checkedThemes(pb, body.themes);
  if (Object.keys(data).length) await pb.collection('montages').update(montage.id, data);
  return await montageDetail(pb, montage.id, user);
});
