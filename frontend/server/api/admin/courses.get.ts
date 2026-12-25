/** Every course or tutorial of one kind, whatever its status (the catalog manager). `?kind=course` by default. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event);
  const kind = getQuery(event).kind === 'tutorial' ? 'tutorial' : 'course';
  const pb = await adminPb();
  const items = await pb.collection('courses').getFullList({
    filter: pb.filter('kind = {:kind}', { kind }),
    sort: '-updated',
    expand: 'author,themes',
  });
  return await toCourseCards(pb, items);
});
