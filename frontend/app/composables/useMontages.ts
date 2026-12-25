import type { MontageCard, MontageDetail, Page, PreSortResponse } from '#shared/types/school';

/** Client of the montage routes: My montages, the Community, copy and publish. */
export function useMontages() {
  return {
    mine: () => $fetch<MontageCard[]>('/api/montages', { query: { scope: 'mine' } }),
    community: (query: { q?: string; theme?: string; workshop?: string; page?: number } = {}) =>
      $fetch<Page<MontageCard>>('/api/montages', { query: { scope: 'community', ...query } }),
    get: (id: string) => $fetch<MontageDetail>(`/api/montages/${id}`),
    rename: (id: string, title: string) => $fetch<MontageDetail>(`/api/montages/${id}`, { method: 'PATCH', body: { title } }),
    remove: (id: string) => $fetch(`/api/montages/${id}`, { method: 'DELETE' }),
    copy: (id: string) => $fetch<MontageDetail>(`/api/montages/${id}/copy`, { method: 'POST' }),
    publish: (id: string, body: { visibility: 'public' | 'unlisted'; description?: string; themes?: string[] }) =>
      $fetch<PreSortResponse>(`/api/montages/${id}/publish`, { method: 'POST', body }),
    setStatus: (id: string, status: string) =>
      $fetch<MontageDetail>(`/api/montages/${id}/status`, { method: 'POST', body: { status } }),
  };
}
