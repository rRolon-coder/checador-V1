import { attendanceHistoryDetailSchema, dashboardStatisticsSchema, type CalendarDay } from '@checador/contracts';
import { apiRequest } from './client';

export async function getDashboardStatistics(date: string) {
  const query = new URLSearchParams({ from: date, to: date, view: 'ORIGINAL' });
  return dashboardStatisticsSchema.parse(await apiRequest(`/api/analytics/dashboard/statistics?${query}`, { notifyAuthFailure: true }));
}

export async function getDashboardDetails(days: CalendarDay[]) {
  const result: Record<string, ReturnType<typeof attendanceHistoryDetailSchema.parse>> = {};
  const recorded = days.filter(day => day.originalDayId || day.hasInterventions);
  for (let index = 0; index < recorded.length; index += 3) {
    const batch = await Promise.all(recorded.slice(index, index + 3).map(async day => ({
      id: day.employeeId, detail: attendanceHistoryDetailSchema.parse(await apiRequest(`/api/attendance/history/${day.employeeId}/${day.localDate}`, { notifyAuthFailure: true })),
    })));
    for (const item of batch) result[item.id] = item.detail;
  }
  return result;
}
