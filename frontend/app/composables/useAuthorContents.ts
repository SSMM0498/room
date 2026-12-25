import type { AuthorContents, CourseEdit, PreSortResponse } from '#shared/types/school';

/** Client of the author routes: dashboard, wizard state, status changes and submission. */
export function useAuthorContents() {
  return {
    contents: () => $fetch<AuthorContents>('/api/me/contents'),
    edit: (id: string) => $fetch<CourseEdit>(`/api/courses/${id}/edit`),
    create: (body: Record<string, unknown>) => $fetch<{ id: string; slug: string }>('/api/courses', { method: 'POST', body }),
    update: (id: string, body: Record<string, unknown>) => $fetch<CourseEdit>(`/api/courses/${id}`, { method: 'PATCH', body }),
    remove: (id: string) => $fetch(`/api/courses/${id}`, { method: 'DELETE' }),
    setStatus: (id: string, status: string, note?: string) =>
      $fetch<CourseEdit>(`/api/courses/${id}/status`, { method: 'POST', body: { status, note } }),
    submit: (id: string, visibility: 'public' | 'unlisted') =>
      $fetch<PreSortResponse>(`/api/courses/${id}/submit`, { method: 'POST', body: { visibility } }),
  };
}
