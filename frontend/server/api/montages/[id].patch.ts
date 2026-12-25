/* eslint-disable @typescript-eslint/no-explicit-any -- untrusted JSON is validated field by field */
import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';

/** Edits a montage: its owner only. When it is online, a new text or program goes through the pre-sort again. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const id = getRouterParam(event, 'id')!;
  const body = await readBody<Record<string, any>>(event) ?? {};
  // The status is read once the body is here: the content may have been published meanwhile.
  return await oneAtATime(`montages:${id}`, () => edit(pb, user, id, body));
});

async function edit(pb: PocketBase, user: RecordModel, id: string, body: Record<string, any>) {
  const montage = await loadOwnedMontage(pb, id, user);
  const data: Record<string, any> = {};
  if (typeof body.title === 'string') {
    const title = body.title.trim();
    if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });
    data.title = title;
  }
  if (typeof body.description === 'string') data.description = body.description.slice(0, 5000);
  if (body.circuit !== undefined) {
    const checked = validateWorkshopDocument(workshopOf(montage), body.circuit);
    if ('problem' in checked) throw createError({ statusCode: 422, statusMessage: 'Invalid montage', data: { code: checked.problem } });
    data.circuit = checked.document;
  }
  if (body.themes !== undefined) data.themes = await checkedThemes(pb, body.themes);
  // What the pre-sort reads of the document: the program, or the names given in a 3D model.
  const code = (circuit: any) => workshopOf(montage) === 'design' ? designTexts(circuit).join('\n') : circuit?.code?.text;
  if ((data.title ?? montage.title) !== montage.title || (data.description ?? montage.description) !== montage.description
    || (data.circuit && code(data.circuit) !== code(montage.circuit))) {
    Object.assign(data, await reviewEdit(pb, 'montages', user, montage, data));
  }
  if (Object.keys(data).length) await pb.collection('montages').update(montage.id, data);
  return await montageDetail(pb, montage.id, user);
}
