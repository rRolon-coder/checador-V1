import {
  createScheduleRequestSchema,
  createScheduleVersionRequestSchema,
  scheduleHistoryResponseSchema,
  scheduleSchema,
  scheduleVersionSchema,
  weeklySummarySchema,
} from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { deactivateSchedule, getSchedule, getScheduleAssignedCount, getScheduleAssignedEmployees, getScheduleVersions, getSchedulesPage, previewSchedule, saveSchedule } from './schedules';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

const csrf = 'a'.repeat(64);
const days = createScheduleRequestSchema.parse({
  name: 'Oficina',
  days: [
    { weekday: 1, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: '14:00', mealEndTime: '15:00' },
    { weekday: 2, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: null, mealEndTime: null },
    { weekday: 3, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
    { weekday: 4, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
    { weekday: 5, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
    { weekday: 6, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
    { weekday: 7, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
  ],
});
const version = scheduleVersionSchema.parse({
  id: '00000000-0000-4000-8000-000000000901', scheduleId: '00000000-0000-4000-8000-000000000902', version: 1,
  name: days.name, enabled: true, effectiveFromDate: '2030-01-16', recordedAt: '2030-01-15T18:00:00.000Z', actorId: null,
  contentHash: 'b'.repeat(64), days: days.days,
});
const schedule = scheduleSchema.parse({ id: version.scheduleId, createdAt: version.recordedAt, currentVersion: version });
const versionInput = createScheduleVersionRequestSchema.parse({ ...days, enabled: true });
const summary = weeklySummarySchema.parse({ workdayCount: 2, restDayCount: 5, restWeekdays: [3, 4, 5, 6, 7], weeklyGrossMinutes: 1080, weeklyMealMinutes: 60, weeklyOrdinaryMinutes: 1020, weeklyLimitMinutes: 2400, exceedsWeeklyLimit: false });

afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

it('consulta listado, detalle, versiones y trabajadores asignados con sus rutas', async () => {
  const assigned = { employeeId: '00000000-0000-4000-8000-000000000903', employeeNumber: 'EMP-001', fullName: 'Ana Pérez', assignmentId: '00000000-0000-4000-8000-000000000904' };
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [schedule], page: 2, pageSize: 10, total: 11 }).mockResolvedValueOnce(schedule).mockResolvedValueOnce({ items: [version] }).mockResolvedValueOnce({ items: [assigned], page: 1, pageSize: 1, total: 1 }).mockResolvedValueOnce({ items: [assigned], page: 1, pageSize: 10, total: 1 });

  await expect(getSchedulesPage(2)).resolves.toMatchObject({ items: [schedule], page: 2 });
  await expect(getSchedule(schedule.id)).resolves.toEqual(schedule);
  await expect(getScheduleVersions(schedule.id)).resolves.toEqual({ items: [version] });
  await expect(getScheduleAssignedCount(schedule.id)).resolves.toBe(1);
  await expect(getScheduleAssignedEmployees(schedule.id)).resolves.toEqual({ items: [assigned], page: 1, pageSize: 10, total: 1 });
  expect(apiRequest).toHaveBeenNthCalledWith(1, '/api/schedules?page=2&pageSize=10', { notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(4, `/api/schedules/${schedule.id}/employees?page=1&pageSize=1`, { notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(5, `/api/schedules/${schedule.id}/employees?page=1&pageSize=10`, { notifyAuthFailure: true });
});

it('crea un horario y crea una versión con payloads y CSRF correctos', async () => {
  vi.mocked(apiRequest).mockResolvedValue(version);
  await expect(saveSchedule(null, versionInput, csrf)).resolves.toEqual(version);
  expect(apiRequest).toHaveBeenCalledWith('/api/schedules', { method: 'POST', body: days, csrfToken: csrf, notifyAuthFailure: true });
  await saveSchedule(schedule.id, versionInput, csrf);
  expect(apiRequest).toHaveBeenLastCalledWith(`/api/schedules/${schedule.id}/versions`, { method: 'POST', body: versionInput, csrfToken: csrf, notifyAuthFailure: true });
});

it('envía la vista previa con los datos del horario y distingue una versión', async () => {
  vi.mocked(apiRequest).mockResolvedValue(summary);
  await expect(previewSchedule(days, csrf)).resolves.toEqual(summary);
  expect(apiRequest).toHaveBeenCalledWith('/api/schedules/preview', { method: 'POST', body: days, csrfToken: csrf, notifyAuthFailure: true });
  await previewSchedule(days, csrf, true);
  expect(apiRequest).toHaveBeenLastCalledWith('/api/schedules/preview?version=true', { method: 'POST', body: days, csrfToken: csrf, notifyAuthFailure: true });
});

it('deshabilita un horario sin eliminar sus versiones', async () => {
  const disabled = { ...version, id: '00000000-0000-4000-8000-000000000905', version: 2, enabled: false };
  vi.mocked(apiRequest).mockResolvedValue(disabled);
  await expect(deactivateSchedule(schedule.id, csrf)).resolves.toEqual(disabled);
  expect(apiRequest).toHaveBeenCalledWith(`/api/schedules/${schedule.id}/deactivate`, { method: 'POST', csrfToken: csrf, notifyAuthFailure: true });
});

it('rechaza respuestas inválidas y propaga errores de comunicación', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [{ ...schedule, id: 'not-a-uuid' }], page: 1, pageSize: 10, total: 1 }).mockRejectedValueOnce(new Error('sin conexión'));
  await expect(getSchedulesPage(1)).rejects.toThrow();
  await expect(getSchedule(schedule.id)).rejects.toThrow('sin conexión');
});

it('conserva la respuesta de historial validada por el contrato', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ items: [version] });
  const response = await getScheduleVersions(schedule.id);
  expect(scheduleHistoryResponseSchema.parse(response).items[0]?.scheduleId).toBe(schedule.id);
});
