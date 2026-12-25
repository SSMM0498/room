import type { CourseCard } from '#shared/types/school';

/**
 * The courses the signed-in account saved for later. The list is loaded once per
 * account and shared by every card on the page.
 */
export const useBookmarks = () => {
  const user = useAuthUser();
  const saved = useState<{ userId: string; courses: CourseCard[] } | null>('bookmarks', () => null);
  const courses = computed(() => (user.value && saved.value?.userId === user.value.id ? saved.value.courses : []));

  async function load() {
    const userId = user.value?.id;
    if (!userId || saved.value?.userId === userId) return;
    saved.value = { userId, courses: [] }; // set first, so that the other cards do not ask again
    try {
      const list = await $fetch<CourseCard[]>('/api/me/bookmarks');
      // A course saved while the list was loading stays.
      if (saved.value?.userId === userId) {
        const added = saved.value.courses.filter(c => !list.some(l => l.id === c.id));
        saved.value = { userId, courses: [...added, ...list] };
      }
    } catch {
      if (saved.value?.userId === userId) saved.value = null; // the next page tries again
    }
  }

  const isSaved = (id: string) => courses.value.some(c => c.id === id);

  /** Shown at once, and put back if the server refuses. */
  async function toggle(course: CourseCard) {
    const userId = user.value!.id;
    const before = courses.value;
    const add = !isSaved(course.id);
    saved.value = { userId, courses: add ? [course, ...before] : before.filter(c => c.id !== course.id) };
    try {
      await $fetch(`/api/courses/${course.id}/bookmark`, { method: 'PUT', body: { saved: add } });
    } catch (error) {
      saved.value = { userId, courses: before };
      throw error;
    }
  }

  return { courses, load, isSaved, toggle };
};
