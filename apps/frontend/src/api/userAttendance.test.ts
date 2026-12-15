import { calendarDaySchema, reportExamples } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { getUserAttendance } from './userAttendance';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const first = Array.from({ length: 100 }, (_, index) => calendarDaySchema.parse({ ...reportExamples.calendar,
  employeeId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}` }));
const meta = { timezone: 'America/Mexico_City', generatedAt: '2030-01-15T18:00:00.000Z', pageSize: 100, total: 101 };

it('usa fecha del servidor y devuelve todas las páginas sin consultas por trabajador', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce(reportExamples.operational)
    .mockResolvedValueOnce({ ...meta, page: 1, items: first })
    .mockResolvedValueOnce({ ...meta, page: 2, items: [calendarDaySchema.parse(reportExamples.calendar)] });
  const data = await getUserAttendance();
  expect(data.items).toHaveLength(101);
  expect(apiRequest).toHaveBeenCalledTimes(3);
  expect(apiRequest).toHaveBeenLastCalledWith('/api/analytics/calendar?from=2030-01-15&to=2030-01-15&page=2&pageSize=100', { notifyAuthFailure: true });
});

it('rechaza el conjunto completo si falla una página posterior', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce(reportExamples.operational)
    .mockResolvedValueOnce({ ...meta, page: 1, items: first }).mockRejectedValueOnce(new Error('Fallo de página'));
  await expect(getUserAttendance()).rejects.toThrow('Fallo de página');
});
