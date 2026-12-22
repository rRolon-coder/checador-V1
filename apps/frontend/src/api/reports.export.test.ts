import { reportExamples, reportListResponseSchema, type ReportFilters, type ReportRow } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import type * as Client from './client';
import { apiRequest } from './client';
import { getAllReportRows } from './reports';

vi.mock('./client', async importOriginal => ({ ...await importOriginal<typeof Client>(), apiRequest: vi.fn() }));

const filters: ReportFilters = { from: '2030-01-01', to: '2030-01-31', employeeId: '00000000-0000-4000-8000-000000000101', view: 'EFFECTIVE' };

function row(index: number, overrides: Partial<ReportRow> = {}): ReportRow {
  return {
    ...reportExamples.reportRow,
    rowId: `row-${index}`,
    employeeName: `Trabajador ${String(index).padStart(3, '0')}`,
    workDate: `2030-01-${String((index % 28) + 1).padStart(2, '0')}`,
    ...overrides,
  };
}

function response(page: number, items: ReportRow[], total: number) {
  return reportListResponseSchema.parse({
    page, pageSize: 100, total, reportType: 'ATTENDANCE', view: 'EFFECTIVE', from: filters.from, to: filters.to,
    timezone: 'America/Mexico_City', generatedAt: '2030-01-31T18:00:00.000Z', items,
  });
}

afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

it('recupera un reporte de una sola página con pageSize 100', async () => {
  vi.mocked(apiRequest).mockResolvedValue(response(1, [row(1)], 1));
  const result = await getAllReportRows('ATTENDANCE', filters);
  expect(result.items).toHaveLength(1);
  expect(vi.mocked(apiRequest)).toHaveBeenCalledWith(expect.stringContaining('/api/analytics/reports/ATTENDANCE?page=1&pageSize=100'), { notifyAuthFailure: true });
});

it('recupera todas las páginas, conserva filtros y ordena los registros', async () => {
  const allRows = Array.from({ length: 250 }, (_, index) => row(index + 1));
  vi.mocked(apiRequest).mockImplementation(async path => {
    const page = Number(new URL(path, 'http://test').searchParams.get('page'));
    return response(page, allRows.slice((page - 1) * 100, page * 100), allRows.length);
  });

  const result = await getAllReportRows('ATTENDANCE', filters);
  expect(result.items).toHaveLength(250);
  expect(vi.mocked(apiRequest)).toHaveBeenCalledTimes(3);
  for (const [path] of vi.mocked(apiRequest).mock.calls) {
    const url = new URL(path, 'http://test');
    expect(url.searchParams.get('pageSize')).toBe('100');
    expect(url.searchParams.get('employeeId')).toBe(filters.employeeId);
    expect(url.searchParams.get('from')).toBe(filters.from);
    expect(url.searchParams.get('to')).toBe(filters.to);
  }
  expect(result.items[0]?.rowId).toBe('row-1');
  expect(result.items.at(-1)?.rowId).toBe('row-250');
});

it('rechaza registros duplicados y no devuelve un resultado parcial', async () => {
  vi.mocked(apiRequest).mockImplementation(async path => {
    const page = Number(new URL(path, 'http://test').searchParams.get('page'));
    return page === 1 ? response(1, Array.from({ length: 100 }, (_, index) => row(index + 1)), 101) : response(2, [row(1)], 101);
  });
  await expect(getAllReportRows('ATTENDANCE', filters)).rejects.toThrow('registros duplicados');
});

it('rechaza inconsistencias de total o paginación', async () => {
  vi.mocked(apiRequest).mockImplementation(async path => {
    const page = Number(new URL(path, 'http://test').searchParams.get('page'));
    return page === 1 ? response(1, Array.from({ length: 100 }, (_, index) => row(index + 1)), 101) : response(2, [row(101)], 102);
  });
  await expect(getAllReportRows('ATTENDANCE', filters)).rejects.toThrow('resultados cambiaron');
});

it('propaga el error de una página intermedia y no completa la exportación', async () => {
  vi.mocked(apiRequest).mockImplementation(async path => {
    const page = Number(new URL(path, 'http://test').searchParams.get('page'));
    if (page === 2) throw new TypeError('network failure');
    return response(page, page === 1 ? Array.from({ length: 100 }, (_, index) => row(index + 1)) : [row(201)], 201);
  });
  await expect(getAllReportRows('ATTENDANCE', filters)).rejects.toThrow('network failure');
});

it('devuelve una respuesta vacía válida sin solicitar páginas adicionales', async () => {
  vi.mocked(apiRequest).mockResolvedValue(response(1, [], 0));
  const result = await getAllReportRows('ATTENDANCE', filters);
  expect(result.items).toEqual([]);
  expect(apiRequest).toHaveBeenCalledTimes(1);
});
