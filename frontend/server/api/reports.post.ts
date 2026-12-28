import type { ReportTarget } from '#shared/types/school';

const COLLECTIONS: Record<ReportTarget, string> = {
  course: 'courses',
  montage: 'montages',
  path: 'paths',
  comment: 'comments',
  user: 'users',
  live: 'lives',
};
const MAX_OPEN_REPORTS = 20;

/** Anyone with an account may report a course, a montage, a path, a comment or a person. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  accountRateLimit(`report:${user.id}`, 30, 3600_000);
  const pb = await adminPb();
  const body = await readBody<{ target_type?: string; target_id?: string; reason?: string }>(event);

  const type = body?.target_type as ReportTarget;
  const collection = COLLECTIONS[type];
  const targetId = typeof body?.target_id === 'string' ? body.target_id : '';
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (!collection || !targetId) throw createError({ statusCode: 400, statusMessage: 'Unknown target' });
  if (!reason || reason.length > 1000) throw createError({ statusCode: 400, statusMessage: 'The reason has 1 to 1000 characters' });

  await pb.collection(collection).getOne(targetId, { fields: 'id' })
    .catch(() => { throw createError({ statusCode: 404, statusMessage: 'Target not found' }); });

  // A soft limit against floods: the moderators must be able to keep up.
  const open = await pb.collection('reports').getList(1, 1, {
    filter: pb.filter('reporter = {:u} && status = "open"', { u: user.id }),
    fields: 'id',
  });
  if (open.totalItems >= MAX_OPEN_REPORTS) {
    throw createError({ statusCode: 429, statusMessage: 'Too many open reports' });
  }

  await pb.collection('reports').create({
    reporter: user.id, target_type: type, target_id: targetId, reason, status: 'open',
  });
  return { ok: true };
});
