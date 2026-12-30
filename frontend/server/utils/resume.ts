/** What a learner goes on with, on "My learning" (tests/school/resume.test.ts). */

export interface ResumeStep {
  course: string;
  /** Its path, by id, among those the learner is in. */
  path: string | null;
}

/**
 * The courses to go on with, the last one first: those started, and after a completed
 * course the next one of its path. `recent` are the courses of the learner, the last first.
 */
export function resumeSteps(
  recent: { id: string; completed: boolean }[],
  paths: { id: string; courses: string[]; next: string | null }[],
): ResumeStep[] {
  const steps = new Map<string, ResumeStep>();
  const started = new Set(recent.filter(one => !one.completed).map(one => one.id));
  // Only the last course opened in a path says where the learner is in it.
  const last = new Map(paths.map(path => [path.id, recent.find(one => path.courses.includes(one.id))?.id]));
  for (const { id, completed } of recent) {
    if (!completed) {
      steps.set(id, { course: id, path: paths.find(path => path.courses.includes(id))?.id ?? null });
      continue;
    }
    for (const { id: path, next } of paths) {
      if (last.get(path) === id && next && !started.has(next) && !steps.has(next)) steps.set(next, { course: next, path });
    }
  }
  return [...steps.values()];
}
