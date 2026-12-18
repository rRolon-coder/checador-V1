import {
  employeeDetailSchema, updateEmployeeRequestSchema, linkEmployeeAccountRequestSchema,
  bindEmployeePhoneRequestSchema, employeePhoneVersionSchema, type scheduleListResponseSchema,
  zoneListResponseSchema, assignScheduleRequestSchema, scheduleAssignmentSchema,
  scheduleAssignmentHistoryResponseSchema, assignZoneRequestSchema, zoneAssignmentSchema,
  employeeStatusHistoryResponseSchema, employeePhoneHistoryResponseSchema,
  employeeConfigurationSnapshotSchema, zoneAssignmentHistoryResponseSchema,
  type UpdateEmployeeRequest,
} from '@checador/contracts';
import { getScheduleAssignedEmployees, getSchedulesPage } from './schedules';
import { getZonesPage } from './zones';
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
    const result = await getSchedulesPage(page, 100);
    items.push(...result.items);
    if (page * result.pageSize >= result.total) return items;
  }
}

/**
 * Obtiene todas las asignaciones vigentes expuestas por el catálogo de un
 * horario. La API es paginada, por lo que el filtro de usuarios no depende de
 * una sola página de resultados.
 */
export async function listScheduleAssignedEmployeeIds(scheduleId: string) {
  const employeeIds: string[] = [];
  for (let page = 1; ; page++) {
    const result = await getScheduleAssignedEmployees(scheduleId, page, 100);
    employeeIds.push(...result.items.map((item) => item.employeeId));
    if (page * result.pageSize >= result.total) return employeeIds;
  }
}
export async function listZones() {
  const items: ReturnType<typeof zoneListResponseSchema.parse>['items'] = [];
  for (let page = 1; ; page++) {
    const result = zoneListResponseSchema.parse(await getZonesPage(page, 100));
    items.push(...result.items);
    if (page * result.pageSize >= result.total) return items;
  }
}
export async function getScheduleAssignments(id: string) {
  return scheduleAssignmentHistoryResponseSchema.parse(await apiRequest(`${root}/${id}/schedule/history`, { notifyAuthFailure: true }));
}
export async function getEmployeeStatusHistory(id: string) {
  return employeeStatusHistoryResponseSchema.parse(await apiRequest(`${root}/${id}/status`, { notifyAuthFailure: true }));
}
export async function getEmployeePhoneHistory(id: string) {
  return employeePhoneHistoryResponseSchema.parse(await apiRequest(`${root}/${id}/phones`, { notifyAuthFailure: true }));
}
export async function getEmployeeConfigurationSnapshot(id: string) {
  return employeeConfigurationSnapshotSchema.parse(await apiRequest(`${root}/${id}/configurations`, { notifyAuthFailure: true }));
}
export async function getEmployeeZoneHistory(id: string) {
  return zoneAssignmentHistoryResponseSchema.parse(await apiRequest(`${root}/${id}/zones/history`, { notifyAuthFailure: true }));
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
