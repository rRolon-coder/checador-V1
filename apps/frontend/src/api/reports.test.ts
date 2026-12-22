import { reportExamples, reportListResponseSchema, type ReportListQuery, type ReportType } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import type * as Client from './client';
import { apiRequest } from './client';
import { getReport, validateReportFilters } from './reports';

vi.mock('./client', async importOriginal => ({ ...await importOriginal<typeof Client>(), apiRequest: vi.fn() }));

const types: ReportType[] = ['ATTENDANCE', 'PUNCTUALITY', 'TEMPORARY_EXITS', 'INCIDENTS', 'INTERVENTIONS', 'MEALS', 'OVERTIME', 'WEEKLY_SUMMARY', 'OVERTIME_ESTIMATES'];
const baseQuery: ReportListQuery = { page: 2, pageSize: 20, from: '2030-01-01', to: '2030-01-31', employeeId: '00000000-0000-4000-8000-000000000101', view: 'ORIGINAL' };

function responseFor(type: ReportType) {
  return reportListResponseSchema.parse({
    page: baseQuery.page, pageSize: baseQuery.pageSize, total: 1, reportType: type, view: baseQuery.view,
    from: baseQuery.from, to: baseQuery.to, timezone: 'America/Mexico_City', generatedAt: '2030-01-31T18:00:00.000Z',
    items: [{ ...reportExamples.reportRow, rowId: `${type}:row-1`, reportType: type }],
  });
}

afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

it.each(types)('consulta %s con su endpoint y parámetros comunes del contrato', async type => {
  const response = responseFor(type);
  vi.mocked(apiRequest).mockResolvedValue(response);

  await expect(getReport(type, baseQuery)).resolves.toEqual(response);
  const [path, options] = vi.mocked(apiRequest).mock.calls[0] ?? [];
  expect(path).toBe(`/api/analytics/reports/${type}?page=2&pageSize=20&from=2030-01-01&to=2030-01-31&employeeId=00000000-0000-4000-8000-000000000101&view=ORIGINAL`);
  expect(options).toEqual({ notifyAuthFailure: true });
});

it('omite filtros opcionales no seleccionados y conserva la paginación', async () => {
  const response = responseFor('ATTENDANCE');
  vi.mocked(apiRequest).mockResolvedValue(response);
  await getReport('ATTENDANCE', { page: 1, pageSize: 20, from: '2030-01-01', to: '2030-01-31', view: 'EFFECTIVE' });
  const path = vi.mocked(apiRequest).mock.calls[0]?.[0];
  expect(path).toBe('/api/analytics/reports/ATTENDANCE?page=1&pageSize=20&from=2030-01-01&to=2030-01-31&view=EFFECTIVE');
  expect(path).not.toContain('employeeId=');
  expect(path).not.toContain('scheduleId=');
  expect(path).not.toContain('undefined');
});

it('rechaza consultas inválidas antes de llamar al backend', async () => {
  vi.mocked(apiRequest).mockResolvedValue(responseFor('ATTENDANCE'));
  await expect(getReport('ATTENDANCE', { ...baseQuery, from: '2030-02-01', to: '2030-01-01' })).rejects.toThrow();
  expect(apiRequest).not.toHaveBeenCalled();
});

it('valida rangos de filtros y no convierte una respuesta inválida en resultados', async () => {
  expect(validateReportFilters({ from: '2030-01-01', to: '2030-01-31', view: 'EFFECTIVE' }).success).toBe(true);
  const invalid = validateReportFilters({ from: '2030-02-01', to: '2030-01-31', view: 'EFFECTIVE' });
  expect(invalid.success).toBe(false);
  vi.mocked(apiRequest).mockResolvedValue({ unexpected: true });
  await expect(getReport('ATTENDANCE', baseQuery)).rejects.toThrow();
});

it('propaga errores de red sin presentarlos como una consulta exitosa', async () => {
  const error = new TypeError('network failure');
  vi.mocked(apiRequest).mockRejectedValue(error);
  await expect(getReport('ATTENDANCE', baseQuery)).rejects.toBe(error);
});
