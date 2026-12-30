import type { ResumeItem } from '#shared/types/school';

/** The workshop that plays a course, at the instant the learner stopped. */
export const useResumeUrl = () => {
  const localePath = useLocalePath();
  return ({ id, workshop, progress }: Pick<ResumeItem, 'id' | 'workshop' | 'progress'>) =>
    localePath({ path: workshopPath(workshop), query: { course: id, ...(progress?.position ? { t: progress.position } : {}) } });
};
