/**
 * Closes a report: resolved or dismissed. With `action: 'remove'` the reported
 * content is also removed (a comment is hidden, an account suspended).
 */
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event);
  const id = getRouterParam(event, 'id')!;
  const body = await readBody<{ status?: string; action?: string }>(event);
  if (body?.status !== 'resolved' && body?.status !== 'dismissed') {
    throw createError({ statusCode: 400, statusMessage: 'status must be resolved or dismissed' });
  }
  const pb = await adminPb();
  let report;
  try {
    report = await pb.collection('reports').getOne(id);
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  let removed = false;
  if (body.action === 'remove') {
    try {
      if (report.target_type === 'course') await pb.collection('courses').update(report.target_id, { status: 'removed' });
      else if (report.target_type === 'montage') await pb.collection('montages').update(report.target_id, { status: 'removed' });
      else if (report.target_type === 'comment') await pb.collection('comments').update(report.target_id, { removed: true });
      else if (report.target_type === 'user') {
        if (report.target_id === admin.id) throw createError({ statusCode: 403, statusMessage: 'You cannot suspend yourself' });
        await pb.collection('users').update(report.target_id, { suspended: true });
        stopLiveOf(report.target_id);
      } else if (report.target_type === 'live') {
        // Over already: its replay, if there is one, is a course and is reported as such.
        const room = getLive(report.target_id);
        if (room) room.end('stopped');
        else if (await plannedLive(report.target_id)) await cancelPlannedLive(report.target_id, 'stopped');
      }
      removed = true;
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode) throw error;
      // The target is already gone: the report can still be closed.
    }
  }
  if (removed && (report.target_type === 'course' || report.target_type === 'montage')) {
    const target = await pb.collection(`${report.target_type}s`).getOne(report.target_id).catch(() => null);
    if (target) {
      await notify(pb, target.author ?? target.owner, {
        type: 'removed', title: target.title, link: report.target_type === 'course' ? '/me/contents' : '/me/montages',
      });
    }
  }
  await pb.collection('reports').update(id, { status: body.status, resolved_by: admin.id });
  await audit(pb, admin, `report.${body.status}`, { type: report.target_type, id: report.target_id }, { report: id, removed });
  return { ok: true, removed };
});
