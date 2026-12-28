import type { CourseDetail } from '#shared/types/school';

/** Where "watch" leads for a course and how its button reads: a course already begun resumes where it stopped. */
export function useCourseWatch(course: MaybeRefOrGetter<CourseDetail | null>) {
  const { t } = useI18n();
  const localePath = useLocalePath();

  const progress = computed(() => toValue(course)?.progress ?? null);
  const resuming = computed(() => !!progress.value && !progress.value.completed && progress.value.position > 0);
  /** Null while the course is not loaded, is locked or has nothing to play. */
  const watchUrl = computed(() => {
    const c = toValue(course);
    if (!c?.recording || c.locked) return null;
    return localePath({ path: workshopPath(c.workshop), query: { course: c.id, ...(resuming.value ? { t: progress.value!.position } : {}) } });
  });
  const watchLabel = computed(() => {
    if (resuming.value) return t('catalog.course.resume');
    return progress.value?.completed ? t('catalog.course.watchAgain') : t('catalog.course.watch');
  });
  return { resuming, watchUrl, watchLabel };
}
