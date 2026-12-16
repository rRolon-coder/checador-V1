import {
  employeeDetailSchema, updateEmployeeRequestSchema, linkEmployeeAccountRequestSchema,
  bindEmployeePhoneRequestSchema, employeePhoneVersionSchema, scheduleListResponseSchema,
  zoneListResponseSchema, assignScheduleRequestSchema, scheduleAssignmentSchema,
  scheduleAssignmentHistoryResponseSchema, assignZoneRequestSchema, zoneAssignmentSchema,
  type UpdateEmployeeRequest,
} from '@checador/contracts';
import { apiRequest } from './client';

const root = '/api/employees';
export async function getEmployee(id: string) {
  return employeeDetailSchema.parse(await apiRequest(`${root}/${id}`, { notifyAuthFailure: true }));
}
export async function updateEmployee(id: string, input: UpdateEmployeeRequest, csrfToken: string) {
  return employeeDetailSchema.parse(await apiRequest(`${root}/${id}`, { method: 'PATCH', body: updateEmployeeRequestSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
export async function linkEmployee(id: string, userId: string, csrfToken: string) {
  return employeeDetailSchema.parse(await apiRequest(`${root}/${id}/account`, { method: 'PUT', body: linkEmployeeAccountRequestSchema.parse({ userId }), csrfToken, notifyAuthFailure: true }));
}
export async function setEmployeePhone(id: string, phone: string, csrfToken: string) {
  return employeePhoneVersionSchema.parse(await apiRequest(`${root}/${id}/phones${phone ? '' : '/current'}`, {
    method: phone ? 'POST' : 'DELETE', ...(phone ? { body: bindEmployeePhoneRequestSchema.parse({ phone }) } : {}), csrfToken, notifyAuthFailure: true,
  }));
}
export async function listSchedules() {
  const items: ReturnType<typeof scheduleListResponseSchema.parse>['items'] = [];
  for (let page = 1; ; page++) {
    const result = scheduleListResponseSchema.parse(await apiRequest(`/api/schedules?page=${page}&pageSize=100`, { notifyAuthFailure: true }));
    items.push(...result.items);
    if (page * result.pageSize >= result.total) return items;
  }
}
export async function listZones() {
  const items: ReturnType<typeof zoneListResponseSchema.parse>['items'] = [];
  for (let page = 1; ; page++) {
    const result = zoneListResponseSchema.parse(await apiRequest(`/api/zones?page=${page}&pageSize=100`, { notifyAuthFailure: true }));
    items.push(...result.items);
    if (page * result.pageSize >= result.total) return items;
  }
}
export async function getScheduleAssignments(id: string) {
  return scheduleAssignmentHistoryResponseSchema.parse(await apiRequest(`${root}/${id}/schedule/history`, { notifyAuthFailure: true }));
}
export async function setEmployeeSchedule(id: string, scheduleId: string, csrfToken: string) {
  return scheduleAssignmentSchema.parse(await apiRequest(`${root}/${id}/schedule`, {
    method: scheduleId ? 'POST' : 'DELETE', ...(scheduleId ? { body: assignScheduleRequestSchema.parse({ scheduleId }) } : {}), csrfToken, notifyAuthFailure: true,
  }));
}
export async function setEmployeeZone(id: string, zoneId: string, grant: boolean, csrfToken: string) {
  return zoneAssignmentSchema.parse(await apiRequest(`${root}/${id}/zones${grant ? '' : `/${zoneId}`}`, {
    method: grant ? 'POST' : 'DELETE', ...(grant ? { body: assignZoneRequestSchema.parse({ zoneId }) } : {}), csrfToken, notifyAuthFailure: true,
  }));
}
