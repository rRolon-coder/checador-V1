import { attendanceDayListResponseSchema, attendanceHistoryDetailSchema, attendanceHistoryListResponseSchema, attendanceHistoryQuerySchema, operationalDashboardSchema, type AttendanceHistoryQuery } from '@checador/contracts';
import { apiRequest } from './client';

type AttendanceHistoryItem =
  | ReturnType<typeof attendanceDayListResponseSchema.parse>['items'][number]
  | ReturnType<typeof attendanceHistoryListResponseSchema.parse>['items'][number];
type AttendanceHistoryPage = {
  items: AttendanceHistoryItem[];
  page: number;
  pageSize: number;
  total: number;
  details: Array<ReturnType<typeof attendanceHistoryDetailSchema.parse>>;
};

export async function getAttendanceTimezone() {
  const data = operationalDashboardSchema.parse(await apiRequest('/api/analytics/dashboard/operational', { notifyAuthFailure: true }));
  return data.timezone;
}

// One bounded page of days, never an unbounded download of movements.
export async function getAttendanceHistory(input: AttendanceHistoryQuery): Promise<AttendanceHistoryPage> {
  const query = attendanceHistoryQuerySchema.parse(input);
  const params = new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]));
  const path = query.employeeId ? 'history' : 'days';
  const response = await apiRequest(`/api/attendance/${path}?${params}`, { notifyAuthFailure: true });
  const page = query.employeeId ? attendanceHistoryListResponseSchema.parse(response) : attendanceDayListResponseSchema.parse(response);
  const details: Array<ReturnType<typeof attendanceHistoryDetailSchema.parse>> = [];
  // At most three concurrent requests, only for days in the requested page.
  for (let index = 0; index < page.items.length; index += 3) {
    details.push(...await Promise.all(page.items.slice(index, index + 3).map(async (day) =>
      attendanceHistoryDetailSchema.parse(await apiRequest(`/api/attendance/history/${day.employeeId}/${day.workDate}`, { notifyAuthFailure: true })))));
  }
  return { page: page.page, pageSize: page.pageSize, total: page.total, items: page.items, details };
}

/** El contrato personal aún no admite movementType; consulta todo el rango antes de filtrar. */
export async function getCompleteAttendanceHistory(input: Omit<AttendanceHistoryQuery, 'page' | 'pageSize'>) {
  const pageSize = 100;
  const first = await getAttendanceHistory({ ...input, page: 1, pageSize });
  const pages = Math.ceil(first.total / first.pageSize);
  if (pages <= 1) return first;
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, index) =>
    getAttendanceHistory({ ...input, page: index + 2, pageSize })));
  return { ...first, items: [first.items, ...rest.map(page => page.items)].flat(), details: [first.details, ...rest.map(page => page.details)].flat(), page: 1, pageSize: first.total };
}
