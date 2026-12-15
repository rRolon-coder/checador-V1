import { attendanceDayListResponseSchema, attendanceHistoryDetailSchema, attendanceHistoryListResponseSchema, attendanceHistoryQuerySchema, operationalDashboardSchema, type AttendanceHistoryQuery } from '@checador/contracts';
import { apiRequest } from './client';

export async function getAttendanceTimezone() {
  const data = operationalDashboardSchema.parse(await apiRequest('/api/analytics/dashboard/operational', { notifyAuthFailure: true }));
  return data.timezone;
}

// One bounded page of days, never an unbounded download of movements.
export async function getAttendanceHistory(input: AttendanceHistoryQuery) {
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
  return { ...page, details };
}
