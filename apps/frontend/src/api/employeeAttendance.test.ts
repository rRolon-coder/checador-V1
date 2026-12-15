import { attendanceExamples } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import type * as Client from './client';
import { apiRequest, ApiClientError } from './client';
import { findEmployeeForUser } from './employees';
import { getOwnAttendanceState, getOwnDayHistory } from './employeeAttendance';
vi.mock('./client', async importOriginal => ({ ...await importOriginal<typeof Client>(), apiRequest: vi.fn() }));
vi.mock('./employees', () => ({ findEmployeeForUser: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const state = { ...attendanceExamples.state, availableMovements: [...attendanceExamples.state.availableMovements] };
it('EMPLOYEE consulta sólo el estado propio sin identificador ni catálogo', async () => {
  vi.mocked(apiRequest).mockResolvedValue(state);
  expect(await getOwnAttendanceState({ id: 'own-user', roles: ['EMPLOYEE'] })).toEqual(state);
  expect(apiRequest).toHaveBeenCalledWith('/api/attendance/state', { notifyAuthFailure: true });
  expect(findEmployeeForUser).not.toHaveBeenCalled();
});
it('no trata falta de vínculo combinado como falta de asistencia', async () => {
  vi.mocked(findEmployeeForUser).mockResolvedValue(null);
  await expect(getOwnAttendanceState({ id: 'own-user', roles: ['ADMIN', 'EMPLOYEE'] })).rejects.toMatchObject({ response: { code: 'EMPLOYEE_ACCOUNT_NOT_LINKED' } });
  expect(findEmployeeForUser).toHaveBeenCalledWith('own-user');
  expect(apiRequest).not.toHaveBeenCalled();
});
it('consulta proyección aunque no haya jornada ordinaria y acepta sólo el 404 esperado', async () => {
  vi.mocked(apiRequest).mockRejectedValue(new ApiClientError(404, { requestId: 'test', code: 'ATTENDANCE_HISTORY_NOT_FOUND', message: 'Sin historial' }));
  expect(await getOwnDayHistory({ ...state, dayId: null })).toBeNull();
  expect(apiRequest).toHaveBeenCalledWith(`/api/attendance/history/${state.employeeId}/${state.workDate}`, { notifyAuthFailure: true });
  await expect(getOwnDayHistory(state)).rejects.toMatchObject({ status: 404 });
});
it('no oculta errores de acceso como historial vacío', async () => {
  vi.mocked(apiRequest).mockRejectedValue(new ApiClientError(403, { requestId: 'test', code: 'EMPLOYEE_ACCESS_INACTIVE', message: 'Sin acceso' }));
  await expect(getOwnDayHistory({ ...state, dayId: null })).rejects.toMatchObject({ status: 403 });
});
