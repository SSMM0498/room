import type { PathMember } from '#shared/types/school';

/** The courses the caller can put in a path (`?path=<id>` when it exists): their own first, then the catalog. `?q=` to search. */
export default defineEventHandler(async (event): Promise<PathMember[]> => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const query = getQuery(event);
  const search = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '';
  const path = typeof query.path === 'string' ? query.path : '';
  // What is kept for another path cannot join this one.
  const free = pb.filter('(only_in = "" || only_in = {:p})', { p: path || '-' });
  const list = (filter: string, sort: string) => pb.collection('courses').getList(1, 30, {
    filter: [addableFilter(pb, user), free, filter, search && courseSearchFilter(pb, search)].filter(Boolean).join(' && '),
    sort, expand: 'author', skipTotal: true,
  }).then(page => page.items);
  const [mine, others] = await Promise.all([
    list(pb.filter('author = {:u}', { u: user.id }), '-updated'),
    list(pb.filter('author != {:u}', { u: user.id }), '-featured,-published_at,-created'),
  ]);
  return [...mine, ...others].slice(0, 40).map(course => toPathMember(course, user));
});
