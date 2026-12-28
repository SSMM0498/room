import { CONTENT_STATUSES } from '#shared/types/school';
import type { AdminMetrics, ContentStatus } from '#shared/types/school';

/** Figures of the administration home: signups, active learners, courses started and completed. */
export default defineEventHandler(async (event): Promise<AdminMetrics> => {
  await requireAdmin(event);
  const pb = await adminPb();
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().replace('T', ' ');
  const count = async (collection: string, filter = '', params: Record<string, unknown> = {}) =>
    (await pb.collection(collection).getList(1, 1, { filter: filter ? pb.filter(filter, params) : '', fields: 'id' })).totalItems;
  const active = async (days: number) => {
    const rows = await pb.collection('progress').getFullList({ filter: pb.filter('updated >= {:d}', { d: ago(days) }), fields: 'user' });
    return new Set(rows.map(r => r.user)).size;
  };

  const [total, last7, last30, active7, active30, started, completed] = await Promise.all([
    count('users'),
    count('users', 'created >= {:d}', { d: ago(7) }),
    count('users', 'created >= {:d}', { d: ago(30) }),
    active(7),
    active(30),
    count('progress'),
    count('progress', 'completed = true'),
  ]);

  const contentByStatus = Object.fromEntries(CONTENT_STATUSES.map(s => [s, 0])) as Record<ContentStatus, number>;
  for (const status of CONTENT_STATUSES) {
    const [courses, montages, paths] = await Promise.all([
      count('courses', 'status = {:s}', { s: status }),
      count('montages', 'status = {:s}', { s: status }),
      count('paths', 'status = {:s}', { s: status }),
    ]);
    contentByStatus[status] = courses + montages + paths;
  }

  return {
    signups: { total, last7, last30 },
    activeLearners: { last7: active7, last30: active30 },
    coursesStarted: started,
    coursesCompleted: completed,
    contentByStatus,
  };
});
