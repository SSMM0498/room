/** The learner's attempts on a course: visible to their author only (spec, "Essais"). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  const pb = await adminPb();
  const course = await readableCourse(pb, getRouterParam(event, 'id')!, user);
  const records = await pb.collection('attempts').getFullList({
    filter: pb.filter('owner = {:owner} && course = {:course}', { owner: user.id, course: course.id }),
    sort: 'at',
  });
  return records.map(toAttemptView);
});
