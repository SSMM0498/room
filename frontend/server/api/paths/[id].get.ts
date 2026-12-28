import type { RecordModel } from 'pocketbase';
import type { PathDetail } from '#shared/types/school';
import type { ProgressState } from '../../utils/progress';

/** The page of a path, found by its address: here `id` is the slug. */
export default defineEventHandler(async (event): Promise<PathDetail> => {
  const pb = await adminPb();
  const user = await getUser(event);
  const path = await pb.collection('paths')
    .getFirstListItem(pb.filter('slug = {:s}', { s: getRouterParam(event, 'id')! }), {
      expand: 'author,themes,courses,courses.author,courses.themes,final_project,final_project.author,final_project.themes',
    })
    .catch(() => null);
  if (!path || !canRead(path, user)) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  // The expansion does not promise the order of the field: follow the field.
  const ids: string[] = path.courses ?? [];
  const expanded = new Map((path.expand?.courses ?? []).map((c: RecordModel) => [c.id, c] as const));
  const final = path.expand?.final_project;
  const records = [
    ...ids.map(id => expanded.get(id)).filter(c => !!c && shownIn(path, c as RecordModel, user)),
    ...(final && shownIn(path, final as RecordModel, user) ? [final] : []),
  ] as RecordModel[];

  const cards = await toCourseCards(pb, records);
  const progress = new Map<string, ProgressState>();
  if (user && records.length) {
    const filter = records.map((_, i) => `course = {:c${i}}`).join(' || ');
    const params = Object.fromEntries(records.map((c, i) => [`c${i}`, c.id]));
    const rows = await pb.collection('progress').getFullList({
      filter: pb.filter(`user = {:u} && (${filter})`, { u: user.id, ...params }),
    });
    rows.forEach(r => progress.set(r.course, toProgressState(r)));
  }
  const locks = pathLocks(path, records, new Set([...progress].filter(([, state]) => state.completed).map(([id]) => id)), user);
  const titles = new Map(records.map(c => [c.id, c.title as string]));
  const marked = cards.map((card, i) => ({
    ...card,
    ...pathMark(
      { duration: card.duration, checkpoints: parseCheckpoints(records[i]!.checkpoints) },
      progress.get(card.id) ?? emptyProgress(),
    ),
    lockedBy: titles.get(locks.get(card.id) ?? '') ?? null,
  }));
  const hasFinal = !!final && cards.length > 0 && cards[cards.length - 1]!.id === final.id;
  const courses = hasFinal ? marked.slice(0, -1) : marked;

  return {
    ...toPathCard(path),
    courses,
    finalProject: hasFinal ? marked[marked.length - 1]! : null,
    courseCount: marked.length,
    canEdit: isAdmin(user) || (pathKind(path) === 'tutorial' && isOwner(path, user)),
    completedCount: marked.filter(c => c.completed).length,
  };
});
