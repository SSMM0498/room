import type { Audience, AudienceRow } from '#shared/types/figures';

/** Visits of the last 7, 30 or 90 days. The visitors of several days are added up: someone who comes twice counts twice. */
export default defineEventHandler(async (event): Promise<Audience> => {
  await requireAdmin(event);
  const pb = await adminPb();
  const asked = Number(getQuery(event).days);
  const length = [7, 30, 90].includes(asked) ? asked : 30;
  const days = Array.from({ length }, (_, i) => new Date(Date.now() - (length - 1 - i) * 86_400_000).toISOString().slice(0, 10));
  const rows = await pb.collection('visits').getFullList({ filter: pb.filter('day >= {:day}', { day: days[0] }) });

  const sum = (kind: string): AudienceRow[] => {
    const totals = new Map<string, AudienceRow>();
    for (const row of rows) {
      if (row.kind !== kind) continue;
      const total = totals.get(row.name) ?? { name: row.name, views: 0, visitors: 0 };
      total.views += row.views;
      total.visitors += row.visitors;
      totals.set(row.name, total);
    }
    return [...totals.values()].sort((a, b) => b.views - a.views).slice(0, 15);
  };
  const site = new Map(rows.filter(row => row.kind === 'site').map(row => [row.day, row]));
  return {
    days: days.map(day => ({ day, views: site.get(day)?.views ?? 0, visitors: site.get(day)?.visitors ?? 0 })),
    pages: sum('page'),
    from: sum('from'),
  };
});
