import { calendarResponseSchema, operationalDashboardSchema, type CalendarDay } from '@checador/contracts';
import { apiRequest } from './client';

export const userAttendanceQueryKey = ['users', 'attendance'] as const;
type UserAttendanceResult = { items: CalendarDay[]; operational?: ReturnType<typeof operationalDashboardSchema.parse>; localDate: string; timezone: string; generatedAt: string };

// Resolve today's date on the server, never in the browser's timezone.
// Publish the result only after all pages succeed; filters must see the whole set.
export async function getUserAttendance(): Promise<UserAttendanceResult> {
  const current = operationalDashboardSchema.parse(await apiRequest('/api/analytics/dashboard/operational', { notifyAuthFailure: true }));
  const items: CalendarDay[] = [];
  let page = 1;
  for (;;) {
    const query = new URLSearchParams({ from: current.localDate, to: current.localDate, page: String(page), pageSize: '100' });
    const result = calendarResponseSchema.parse(await apiRequest(`/api/analytics/calendar?${query}`, { notifyAuthFailure: true }));
    items.push(...result.items);
    if (page * result.pageSize >= result.total) return { items, operational: current, localDate: current.localDate, timezone: result.timezone, generatedAt: result.generatedAt };
    page += 1;
  }
}
