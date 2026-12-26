import type PocketBase from 'pocketbase';
import type { RecordModel } from 'pocketbase';

interface Body {
  title?: string;
  workshop?: string;
  /** ISO date: the live is only announced, for then. */
  starts?: string;
  /** The live announced before that begins now. */
  planned?: string;
}

/**
 * Prepares a live, or announces one for later. A live is listed as being on, and
 * the followers told, once the instructor's workshop is connected.
 */
export default defineEventHandler(async (event) => {
  const user = await requireVerified(event);
  const body = await readBody<Body>(event);
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 120) throw createError({ statusCode: 400, statusMessage: 'A title of 1 to 120 characters is required' });
  const starts = body?.starts === undefined ? null : plannedDate(body.starts);
  if (body?.starts !== undefined && !starts) throw createError({ statusCode: 400, statusMessage: 'The date must be in the next 90 days' });

  accountRateLimit(`live:${user.id}`, 60, 24 * 3600_000);
  const pb = await adminPb();
  const id = await oneAtATime(`lives:${user.id}`, () => (starts
    ? announce(pb, user, title, workshopNamed(body?.workshop), starts)
    : begin(pb, user, title, body ?? {})));
  setResponseStatus(event, 201);
  return { id };
});

async function announce(pb: PocketBase, user: RecordModel, title: string, workshop: string, starts: Date): Promise<string> {
  if ((await plannedLives(user.id)).length >= MAX_PLANNED_LIVES) {
    throw createError({ statusCode: 429, statusMessage: `At most ${MAX_PLANNED_LIVES} lives can be announced` });
  }
  return (await pb.collection('lives').create({ author: user.id, title, status: 'planned', workshop, starts: starts.toISOString() })).id;
}

async function begin(pb: PocketBase, user: RecordModel, title: string, body: Body): Promise<string> {
  let planned: string | null = null;
  if (body.planned !== undefined) {
    const live = typeof body.planned === 'string' ? await plannedLive(body.planned) : null;
    if (!live || live.author.id !== user.id) throw createError({ statusCode: 404, statusMessage: 'This live is no longer announced' });
    planned = live.id;
  }
  // One live at a time: a new one takes the place of one left open.
  liveOf(user.id)?.end('finished');
  const data = { title, status: 'live', workshop: workshopNamed(body.workshop) };
  const record = planned
    ? await pb.collection('lives').update(planned, data)
    : await pb.collection('lives').create({ ...data, author: user.id });
  openLive(record, user);
  return record.id;
}
