import { attendanceExamples } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { getAttendanceHistory } from './attendanceHistory';
vi.mock('./client', () => ({ apiRequest: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const day = attendanceExamples.day;
const detail = { original: { ...day, movements: [] }, effective: null, interventions: [] };
it('pagina jornadas en servidor sin descargar otras páginas y obtiene detalle efectivo', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [day], page: 2, pageSize: 10, total: 25 }).mockResolvedValueOnce(detail);
  const result = await getAttendanceHistory({ page: 2, pageSize: 10, from: '2030-01-01', to: '2030-01-31' });
  expect(result.total).toBe(25);
  expect(result.details).toHaveLength(1);
  expect(apiRequest).toHaveBeenCalledTimes(2);
  expect(vi.mocked(apiRequest).mock.calls[0]?.[0]).toContain('/api/attendance/days?');
  expect(vi.mocked(apiRequest).mock.calls[0]?.[0]).toContain('page=2');
  expect(apiRequest).toHaveBeenLastCalledWith(`/api/attendance/history/${day.employeeId}/${day.workDate}`, { notifyAuthFailure: true });
});
it('consulta history por trabajador incluyendo jornadas sin original', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [{ employeeId: day.employeeId, workDate: day.workDate, originalDayId: null, disposition: 'JUSTIFIED_ABSENCE', status: null, revision: 1, hasInterventions: true }], page: 1, pageSize: 10, total: 1 }).mockResolvedValueOnce({ original: null, effective: { employeeId: day.employeeId, workDate: day.workDate, originalDayId: null, disposition: 'JUSTIFIED_ABSENCE', status: null, revision: 1, justification: 'Justificación', latestInterventionId: null, movements: [] }, interventions: [] });
  const result = await getAttendanceHistory({ page: 1, pageSize: 10, employeeId: day.employeeId });
  expect(vi.mocked(apiRequest).mock.calls[0]?.[0]).toContain('/api/attendance/history?');
  expect(vi.mocked(apiRequest).mock.calls[0]?.[0]).toContain(`employeeId=${day.employeeId}`);
  expect(result.details[0]?.effective?.disposition).toBe('JUSTIFIED_ABSENCE');
});
it('rechaza la página completa si falla un detalle', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [day], page: 1, pageSize: 10, total: 1 }).mockRejectedValueOnce(new Error('Detalle no disponible'));
  await expect(getAttendanceHistory({ page: 1, pageSize: 10 })).rejects.toThrow('Detalle no disponible');
});
