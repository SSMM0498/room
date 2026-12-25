import type { AuditEntry, Page } from '#shared/types/school';

export default defineEventHandler(async (event): Promise<Page<AuditEntry>> => {
  await requireAdmin(event);
  const pb = await adminPb();
  const result = await pb.collection('audit_log').getList(intQuery(getQuery(event).page, 1, 1, 100_000), 50, {
    sort: '-created',
    expand: 'actor',
  });
  return {
    items: result.items.map(a => ({
      id: a.id,
      actor: toPublicUser(a.expand?.actor),
      action: a.action,
      target_type: a.target_type ?? '',
      target_id: a.target_id ?? '',
      details: a.details ?? null,
      created: a.created,
    })),
    page: result.page,
    perPage: result.perPage,
    totalItems: result.totalItems,
    totalPages: result.totalPages,
  };
});
