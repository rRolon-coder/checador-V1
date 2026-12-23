import { attendanceExamples, overtimeBalanceSchema, personalStateSchema } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import type * as Client from './client';
import { apiRequest, ApiClientError } from './client';
import { findEmployeeForUser } from './employees';
import { createWebMovementAttempt, getOwnAttendanceState, getOwnDayHistory, registerOwnMovement } from './employeeAttendance';
vi.mock('./client', async importOriginal => ({ ...await importOriginal<typeof Client>(), apiRequest: vi.fn() }));
vi.mock('./employees', () => ({ findEmployeeForUser: vi.fn() }));
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });
const state = { ...attendanceExamples.state, availableMovements: [...attendanceExamples.state.availableMovements] };
const personalState = personalStateSchema.parse({ ...state, overtime: overtimeBalanceSchema.parse({ employeeId: state.employeeId, authorized: false, weekStart: '2030-01-14', weekEnd: '2030-01-20', dailyLimitMinutes: 240, weeklyLimitMinutes: null, weeklyConsumedMinutes: 0, weeklyRemainingMinutes: 0, availableTodayMinutes: 0, canStart: false, restriction: null, status: 'NOT_STARTED', startWindowOpensAt: null, startWindowClosesAt: null, startedAt: null, authorizedUntil: null, recognizedMinutes: null }), meal: { scheduled: false, scheduledStartAt: null, scheduledEndAt: null, startedAt: null, returnedAt: null, scheduledMinutes: 0, returnToleranceMinutes: 0, actualMinutes: null, deductibleMinutes: null, lateMinutes: null, excessMinutes: null, grossMinutes: null, permissionMinutes: null, netMinutes: null, incidents: [] }, nextStateChangeAt: null, employeeStatus: 'ACTIVE', scheduledStartAt: null, scheduledEndAt: null, serverTime: '2030-01-15T15:00:00.000Z', restriction: null });
it('EMPLOYEE consulta sólo el estado propio sin identificador ni catálogo', async () => {
  vi.mocked(apiRequest).mockResolvedValue(personalState);
  expect(await getOwnAttendanceState({ id: 'own-user', roles: ['EMPLOYEE'] })).toEqual(personalState);
  expect(apiRequest).toHaveBeenCalledWith('/api/attendance/me/state', { notifyAuthFailure: true });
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
it('envía el mismo cuerpo y la misma clave de idempotencia al registrar un movimiento web', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ movement: { id: '00000000-0000-4000-8000-000000000501', type: 'CHECK_IN', effectiveAt: '2030-01-15T15:00:00.000Z', classification: null, zoneName: 'Oficina' }, operationalState: 'WORKING', availableMovements: ['CHECK_OUT'] });
  const attempt = { idempotencyKey: '00000000-0000-4000-8000-000000000999', input: { type: 'CHECK_IN' as const, location: { latitude: 19, longitude: -103, accuracyMeters: 8 } } };
  await registerOwnMovement(attempt, 'csrf-token');
  expect(apiRequest).toHaveBeenCalledWith('/api/attendance/me/movements', expect.objectContaining({ method: 'POST', body: attempt.input, csrfToken: 'csrf-token', idempotencyKey: attempt.idempotencyKey }));
});

it('crea un intento con una ubicación válida y una clave UUID nueva', () => {
  vi.stubGlobal('crypto', { randomUUID: vi.fn()
    .mockReturnValueOnce('00000000-0000-4000-8000-000000000999')
    .mockReturnValueOnce('00000000-0000-4000-8000-000000001000') });
  const attempt = createWebMovementAttempt('CHECK_IN', { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 8 });
  const nextAttempt = createWebMovementAttempt('CHECK_IN', { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 8 });
  expect(attempt).toEqual({
    idempotencyKey: '00000000-0000-4000-8000-000000000999',
    input: { type: 'CHECK_IN', location: { latitude: 19.4326, longitude: -99.1332, accuracyMeters: 8 } },
  });
  expect(nextAttempt.idempotencyKey).not.toBe(attempt.idempotencyKey);
});

it.each([
  ['latitude fuera de rango', { latitude: 91, longitude: -103, accuracyMeters: 8 }],
  ['longitud fuera de rango', { latitude: 19, longitude: -181, accuracyMeters: 8 }],
  ['precisión no positiva', { latitude: 19, longitude: -103, accuracyMeters: 0 }],
])('rechaza %s antes de crear el cuerpo de asistencia', (_label, location) => {
  vi.stubGlobal('crypto', { randomUUID: vi.fn().mockReturnValue('00000000-0000-4000-8000-000000000999') });
  expect(() => createWebMovementAttempt('CHECK_IN', location)).toThrow();
  expect(apiRequest).not.toHaveBeenCalled();
});

it('exige motivo únicamente para una salida temporal', () => {
  vi.stubGlobal('crypto', { randomUUID: vi.fn().mockReturnValue('00000000-0000-4000-8000-000000000999') });
  const location = { latitude: 19, longitude: -103, accuracyMeters: 8 };
  expect(() => createWebMovementAttempt('TEMPORARY_EXIT', location)).toThrow();
  expect(createWebMovementAttempt('TEMPORARY_EXIT', location, 'Asunto personal').input).toEqual({
    type: 'TEMPORARY_EXIT', reason: 'Asunto personal', location,
  });
  expect(() => createWebMovementAttempt('CHECK_IN', location, 'No corresponde')).toThrow();
});

it('rechaza un motivo de salida temporal que supera el máximo del contrato', () => {
  vi.stubGlobal('crypto', { randomUUID: vi.fn().mockReturnValue('00000000-0000-4000-8000-000000000999') });
  const location = { latitude: 19, longitude: -103, accuracyMeters: 8 };
  expect(() => createWebMovementAttempt('TEMPORARY_EXIT', location, 'a'.repeat(501))).toThrow();
  expect(apiRequest).not.toHaveBeenCalled();
});

it('no confirma una operación cuando la respuesta no cumple el recibo del contrato', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ movement: { id: 'not-an-uuid' } });
  const attempt = { idempotencyKey: '00000000-0000-4000-8000-000000000999', input: { type: 'CHECK_IN' as const, location: { latitude: 19, longitude: -103, accuracyMeters: 8 } } };
  await expect(registerOwnMovement(attempt, 'a'.repeat(64))).rejects.toThrow();
});
