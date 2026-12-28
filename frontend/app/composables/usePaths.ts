import type { PathEdit, PathMember, PreSortResponse } from '#shared/types/school';

/** Client of the routes where a path is made. */
export function usePaths() {
  return {
    edit: (id: string) => $fetch<PathEdit>(`/api/paths/${id}/edit`),
    create: (body: Record<string, unknown>) => $fetch<{ id: string; slug: string }>('/api/paths', { method: 'POST', body }),
    update: (id: string, body: Record<string, unknown>) => $fetch<PathEdit>(`/api/paths/${id}`, { method: 'PATCH', body }),
    remove: (id: string) => $fetch(`/api/paths/${id}` as string, { method: 'DELETE' }),
    setStatus: (id: string, status: string, note?: string) => $fetch<PathEdit>(`/api/paths/${id}/status`, { method: 'POST', body: { status, note } }),
    submit: (id: string, visibility: 'public' | 'unlisted') => $fetch<PreSortResponse>(`/api/paths/${id}/submit`, { method: 'POST', body: { visibility } }),
    addable: (q: string, path?: string) => $fetch<PathMember[]>('/api/me/addable-courses', { query: { q: q || undefined, path } }),
  };
}
