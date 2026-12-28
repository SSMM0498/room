import type { AdminQueueItem, AdminReportRow } from '#shared/types/school';

/** What waits for an administrator: contents held for review, and open reports. */
export default defineEventHandler(async (event): Promise<{ contents: AdminQueueItem[]; reports: AdminReportRow[] }> => {
  await requireAdmin(event);
  const pb = await adminPb();
  const [courses, montages, paths, reports] = await Promise.all([
    pb.collection('courses').getFullList({ filter: 'status = "review"', sort: 'updated', expand: 'author' }),
    pb.collection('montages').getFullList({ filter: 'status = "review"', sort: 'updated', expand: 'owner' }),
    pb.collection('paths').getFullList({ filter: 'status = "review"', sort: 'updated', expand: 'author' }),
    pb.collection('reports').getFullList({ filter: 'status = "open"', sort: 'created', expand: 'reporter' }),
  ]);

  const contents: AdminQueueItem[] = [
    ...courses.map(c => ({
      type: 'course' as const, id: c.id, slug: c.slug as string, title: c.title, kind: c.kind, author: toPublicUser(c.expand?.author),
      moderation_note: c.moderation_note ?? '', created: c.created,
    })),
    ...montages.map(m => ({
      type: 'montage' as const, id: m.id, slug: '', title: m.title, kind: 'montage' as const, author: toPublicUser(m.expand?.owner),
      moderation_note: m.moderation_note ?? '', created: m.created,
    })),
    ...paths.map(p => ({
      type: 'path' as const, id: p.id, slug: p.slug as string, title: p.title, kind: 'path' as const, author: toPublicUser(p.expand?.author),
      moderation_note: p.moderation_note ?? '', created: p.created,
    })),
  ].sort((a, b) => a.created.localeCompare(b.created));

  return {
    contents,
    reports: await Promise.all(reports.map(async (r): Promise<AdminReportRow> => ({
      id: r.id,
      reporter: r.reporter ? toPublicUser(r.expand?.reporter) : null,
      target_type: r.target_type,
      target_id: r.target_id,
      target_title: await reportTargetTitle(pb, r.target_type, r.target_id),
      reason: r.reason,
      status: r.status,
      created: r.created,
    }))),
  };
});

async function reportTargetTitle(pb: Awaited<ReturnType<typeof adminPb>>, type: string, id: string): Promise<string> {
  const collection = { course: 'courses', montage: 'montages', path: 'paths', comment: 'comments', user: 'users', live: 'lives' }[type];
  if (!collection) return '';
  try {
    const record = await pb.collection(collection).getOne(id);
    return String(record.title ?? record.content ?? record.username ?? '').slice(0, 140);
  } catch {
    return '';
  }
}
