import type { AdminOrder, AdminProduct, OrderStatus } from '#shared/types/shop';
import type { Audience, SiteErrorView } from '#shared/types/figures';
import type {
  AdminMetrics, AdminQueueItem, AdminReportRow, AdminUserRow, AuditEntry, CourseCard, Page, PathCard, Theme,
} from '#shared/types/school';

export interface AdminTheme extends Theme {
  description: string;
  order: number;
}

export interface AdminPath extends PathCard {
  courseIds: string[];
  finalProjectId: string | null;
  /** The courses shown in this path only. */
  exclusiveIds: string[];
  order: number;
}

/** Client of the administration routes. */
export function useAdmin() {
  const post = <T>(url: string, body?: Record<string, unknown>) => $fetch<T>(url, { method: 'POST', body });
  const patch = <T>(url: string, body: Record<string, unknown>) => $fetch<T>(url, { method: 'PATCH', body });
  return {
    metrics: () => $fetch<AdminMetrics>('/api/admin/metrics'),
    audience: (days: number) => $fetch<Audience>('/api/admin/audience', { query: { days } }),
    errors: (page: number, resolved: boolean) => $fetch<Page<SiteErrorView>>('/api/admin/errors', { query: { page, resolved: resolved ? 1 : undefined } }),
    resolveError: (id: string, resolved: boolean) => post(`/api/admin/errors/${id}`, { resolved }),
    queue: () => $fetch<{ contents: AdminQueueItem[]; reports: AdminReportRow[] }>('/api/admin/queue'),
    moveContent: (item: Pick<AdminQueueItem, 'type' | 'id'>, status: string, note?: string) =>
      post(`/api/${item.type === 'course' ? 'courses' : 'montages'}/${item.id}/status`, { status, note }),
    closeReport: (id: string, status: 'resolved' | 'dismissed', action?: 'remove') =>
      post(`/api/admin/reports/${id}`, { status, action }),
    users: (query: { q?: string; page?: number }) => $fetch<Page<AdminUserRow>>('/api/admin/users', { query }),
    setRole: (id: string, role: string) => post<AdminUserRow>(`/api/admin/users/${id}/role`, { role }),
    setSuspended: (id: string, suspended: boolean) => post<AdminUserRow>(`/api/admin/users/${id}/suspend`, { suspended }),
    themes: () => $fetch<AdminTheme[]>('/api/admin/themes'),
    createTheme: (body: Record<string, unknown>) => post('/api/admin/themes', body),
    updateTheme: (id: string, body: Record<string, unknown>) => patch(`/api/admin/themes/${id}`, body),
    deleteTheme: (id: string) => $fetch(`/api/admin/themes/${id}`, { method: 'DELETE' }),
    courses: (kind: 'course' | 'tutorial' = 'course') => $fetch<CourseCard[]>('/api/admin/courses', { query: { kind } }),
    updateCourse: (id: string, body: Record<string, unknown>) => patch(`/api/courses/${id}`, body),
    paths: () => $fetch<AdminPath[]>('/api/admin/paths'),
    createPath: (body: Record<string, unknown>) => post<{ id: string }>('/api/admin/paths', body),
    updatePath: (id: string, body: Record<string, unknown>) => patch(`/api/admin/paths/${id}`, body),
    deletePath: (id: string) => $fetch(`/api/admin/paths/${id}`, { method: 'DELETE' }),
    feature: (type: 'course' | 'montage' | 'path', id: string, featured: boolean) =>
      post('/api/admin/featured', { type, id, featured }),
    products: () => $fetch<AdminProduct[]>('/api/admin/products'),
    createProduct: (body: Record<string, unknown>) => post<{ id: string }>('/api/admin/products', body),
    updateProduct: (id: string, body: Record<string, unknown>) => patch(`/api/admin/products/${id}`, body),
    orders: (page: number) => $fetch<Page<AdminOrder>>('/api/admin/orders', { query: { page } }),
    moveOrder: (id: string, status: OrderStatus) => post<AdminOrder>(`/api/admin/orders/${id}`, { status }),
    audit: (page: number) => $fetch<Page<AuditEntry>>('/api/admin/audit', { query: { page } }),
  };
}
