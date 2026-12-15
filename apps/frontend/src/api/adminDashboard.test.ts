import { afterEach, expect, it, vi } from 'vitest';
import { calendarDaySchema, reportExamples } from '@checador/contracts';
import { apiRequest } from './client';
import { getDashboardDetails, getDashboardStatistics } from './adminDashboard';
vi.mock('./client', () => ({ apiRequest: vi.fn() }));
afterEach(() => vi.resetAllMocks());
it('no solicita detalles para días sin registros ni intervenciones', async () => {
  expect(await getDashboardDetails([calendarDaySchema.parse(reportExamples.calendar)])).toEqual({});
  expect(apiRequest).not.toHaveBeenCalled();
});
it('consulta detalle efectivo y no publica un conjunto parcial si falla', async () => {
  vi.mocked(apiRequest).mockRejectedValue(new Error('Consulta fallida'));
  await expect(getDashboardDetails([calendarDaySchema.parse({ ...reportExamples.calendar, hasInterventions: true })])).rejects.toThrow('Consulta fallida');
  expect(apiRequest).toHaveBeenCalledWith(`/api/attendance/history/${reportExamples.calendar.employeeId}/2030-01-15`, { notifyAuthFailure: true });
});
it('solicita estadísticas originales de la fecha del servidor y valida la respuesta', async () => {
  vi.mocked(apiRequest).mockResolvedValue({});
  await expect(getDashboardStatistics('2030-01-15')).rejects.toThrow();
  expect(apiRequest).toHaveBeenCalledWith('/api/analytics/dashboard/statistics?from=2030-01-15&to=2030-01-15&view=ORIGINAL', { notifyAuthFailure: true });
});
