import { attendanceHistoryDetailSchema, attendanceStateSchema, type PublicUser, type AttendanceState } from '@checador/contracts';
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
  }
  return attendanceStateSchema.parse(await apiRequest(`/api/attendance/state${query}`, { notifyAuthFailure: true }));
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
