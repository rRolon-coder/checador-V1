import {
  scheduleListResponseSchema, scheduleHistoryResponseSchema, scheduleVersionSchema,
  scheduleSchema, createScheduleRequestSchema, createScheduleVersionRequestSchema, assignedEmployeeListResponseSchema,
  weeklySummarySchema, type CreateScheduleRequest, type CreateScheduleVersionRequest,
} from '@checador/contracts';
import { apiRequest } from './client';

// Shared prefix with the existing user editor catalogue.
export const scheduleKeys = {
  all: ['employee-management', 'schedules'] as const,
  page: (page: number) => ['employee-management', 'schedules', 'page', page] as const,
  detail: (id: string) => ['employee-management', 'schedules', 'detail', id] as const,
  versions: (id: string) => ['employee-management', 'schedules', 'versions', id] as const,
  assigned: (id: string) => ['employee-management', 'schedules', 'assigned', id] as const,
};
export async function getSchedulesPage(page: number, pageSize = 10) {
  return scheduleListResponseSchema.parse(await apiRequest(`/api/schedules?page=${page}&pageSize=${pageSize}`, { notifyAuthFailure: true }));
}
export async function getSchedule(id: string) {
  return scheduleSchema.parse(await apiRequest(`/api/schedules/${id}`, { notifyAuthFailure: true }));
}
export async function getScheduleVersions(id: string) {
  return scheduleHistoryResponseSchema.parse(await apiRequest(`/api/schedules/${id}/versions`, { notifyAuthFailure: true }));
}
export async function getScheduleAssignedCount(id: string) {
  const response = assignedEmployeeListResponseSchema.parse(await apiRequest(`/api/schedules/${id}/employees?page=1&pageSize=1`, { notifyAuthFailure: true }));
  return response.total;
}
export async function getScheduleAssignedEmployees(id: string, page = 1, pageSize = 10) {
  return assignedEmployeeListResponseSchema.parse(await apiRequest(`/api/schedules/${id}/employees?page=${page}&pageSize=${pageSize}`, { notifyAuthFailure: true }));
}
export async function saveSchedule(id: string | null, input: CreateScheduleVersionRequest, csrfToken: string) {
  const body = id ? createScheduleVersionRequestSchema.parse(input) : createScheduleRequestSchema.parse(input);
  return scheduleVersionSchema.parse(await apiRequest(id ? `/api/schedules/${id}/versions` : '/api/schedules', {
    method: 'POST', body, csrfToken, notifyAuthFailure: true,
  }));
}
export async function previewSchedule(input: CreateScheduleRequest, csrfToken: string, forVersion = false) {
  return weeklySummarySchema.parse(await apiRequest(`/api/schedules/preview${forVersion ? '?version=true' : ''}`, {
    method: 'POST', body: createScheduleRequestSchema.parse(input), csrfToken, notifyAuthFailure: true,
  }));
}
export async function deactivateSchedule(id: string, csrfToken: string) {
  return scheduleVersionSchema.parse(await apiRequest(`/api/schedules/${id}/deactivate`, { method: 'POST', csrfToken, notifyAuthFailure: true }));
}
