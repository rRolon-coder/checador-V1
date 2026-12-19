import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { getOvertimeBalances, getOvertimeEstimates, getOvertimePeriods } from './overtimeAdmin';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

describe('overtime admin API', () => {
  beforeEach(() => vi.clearAllMocks());

  it('consulta balances con paginación y trabajador opcional', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
    await getOvertimeBalances({ page: 1, pageSize: 10, employeeId: '00000000-0000-4000-8000-000000000001' });
    expect(apiRequest).toHaveBeenCalledWith('/api/overtime/balances?page=1&pageSize=10&employeeId=00000000-0000-4000-8000-000000000001', { notifyAuthFailure: true });
  });

  it('envía fechas y estado sólo a periodos y estimaciones', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ page: 1, pageSize: 10, total: 0, items: [] });
    const filters = { page: 1, pageSize: 10, from: '2026-12-01', to: '2026-12-18', status: 'ACTIVE' as const };
    await getOvertimePeriods(filters);
    await getOvertimeEstimates(filters);
    expect(apiRequest).toHaveBeenNthCalledWith(1, '/api/overtime/periods?page=1&pageSize=10&from=2026-12-01&to=2026-12-18&status=ACTIVE', { notifyAuthFailure: true });
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/api/overtime/estimates?page=1&pageSize=10&from=2026-12-01&to=2026-12-18&status=ACTIVE', { notifyAuthFailure: true });
  });
});
