import { employeeSummarySchema } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { listEmployees } from './employees';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));
afterEach(() => vi.resetAllMocks());

it('recorre todas las páginas de trabajadores, incluidos los que no tienen cuenta', async () => {
  const firstPage = Array.from({ length: 100 }, (_, index) => employeeSummarySchema.parse({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    userId: null, employeeNumber: `EMP-${index + 1}`, fullName: 'Trabajador de prueba',
    hireDate: null, status: 'ACTIVE', phoneE164: null, createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  }));
  const linked = employeeSummarySchema.parse({ ...firstPage[0],
    id: '00000000-0000-4000-8000-000000000101',
    userId: '00000000-0000-4000-8000-000000000999', employeeNumber: 'EMP-101',
  });
  vi.mocked(apiRequest)
    .mockResolvedValueOnce({ items: firstPage, page: 1, pageSize: 100, total: 101 })
    .mockResolvedValueOnce({ items: [linked], page: 2, pageSize: 100, total: 101 });
  const result = await listEmployees();
  expect(result).toHaveLength(101);
  expect(result[100]).toEqual(linked);
  expect(apiRequest).toHaveBeenNthCalledWith(2, '/api/employees?page=2&pageSize=100', { notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenCalledTimes(2);
});

it('devuelve una lista vacía cuando no hay trabajadores', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ items: [], page: 1, pageSize: 100, total: 0 });
  await expect(listEmployees()).resolves.toEqual([]);
  expect(apiRequest).toHaveBeenCalledTimes(1);
});
