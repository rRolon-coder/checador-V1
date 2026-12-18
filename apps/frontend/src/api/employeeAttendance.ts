import { attendanceHistoryDetailSchema, attendanceStateSchema, overtimeBalanceSchema, personalStateSchema, webMovementSchema, webReceiptSchema, type PublicUser, type AttendanceState, type WebMovement, type WebReceipt, type AttendanceMovementType } from '@checador/contracts';
import { apiRequest, ApiClientError } from './client';
import { findEmployeeForUser } from './employees';

export async function getOwnAttendanceState(user: Pick<PublicUser, 'id' | 'roles'>) {
  let query = '';
  // ADMIN takes precedence in backend attendance scope. Resolve only this account's
  // link for combined roles; pure EMPLOYEE never accesses administrative catalogs.
  if (user.roles.includes('ADMIN')) {
    const employee = await findEmployeeForUser(user.id);
    if (!employee) throw new ApiClientError(403, { requestId: 'local', code: 'EMPLOYEE_ACCOUNT_NOT_LINKED', message: 'Esta cuenta no tiene un trabajador vinculado.' });
    query = `?employeeId=${employee.id}`;
    return attendanceStateSchema.parse(await apiRequest(`/api/attendance/state${query}`, { notifyAuthFailure: true }));
  }
  if (user.roles.includes('EMPLOYEE')) return getPersonalAttendanceState();
  return attendanceStateSchema.parse(await apiRequest(`/api/attendance/state${query}`, { notifyAuthFailure: true }));
}

export async function getPersonalAttendanceState() {
  return personalStateSchema.parse(await apiRequest('/api/attendance/me/state', { notifyAuthFailure: true }));
}

export async function getOwnOvertime() {
  return overtimeBalanceSchema.parse(await apiRequest('/api/attendance/me/overtime', { notifyAuthFailure: true }));
}

export function createWebMovementAttempt(type: AttendanceMovementType, location: WebMovement['location'], reason?: string): WebMovementAttempt {
  const idempotencyKey = globalThis.crypto?.randomUUID?.();
  if (!idempotencyKey) throw new Error('Este navegador no puede generar una clave segura para el registro de asistencia.');
  const input = webMovementSchema.parse({ type, location, ...(reason === undefined ? {} : { reason }) });
  return { idempotencyKey, input };
}

export type WebMovementAttempt = { idempotencyKey: string; input: WebMovement };

export async function registerOwnMovement(attempt: WebMovementAttempt, csrfToken: string): Promise<WebReceipt> {
  return webReceiptSchema.parse(await apiRequest('/api/attendance/me/movements', {
    method: 'POST', body: webMovementSchema.parse(attempt.input), csrfToken, idempotencyKey: attempt.idempotencyKey, notifyAuthFailure: true,
  }));
}

export async function getOwnDayHistory(state: AttendanceState) {
  try {
    return attendanceHistoryDetailSchema.parse(await apiRequest(`/api/attendance/history/${state.employeeId}/${state.workDate}`, { notifyAuthFailure: true }));
  } catch (error) {
    // No original day can still have an administrative projection. Always ask;
    // only this specific 404 means no ordinary or administrative history exists.
    if (!state.dayId && error instanceof ApiClientError && error.status === 404 && error.response.code === 'ATTENDANCE_HISTORY_NOT_FOUND') return null;
    throw error;
  }
}
