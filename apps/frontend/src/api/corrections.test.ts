import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { completeAttendance, correctAttendance, invalidateAttendance, justifyAttendance, revokeJustification } from './corrections';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const detail = { original: null, effective: null, interventions: [] };
const base = { employeeId: '00000000-0000-4000-8000-000000000001', workDate: '2030-01-15', reason: 'Ajuste administrativo documentado', expectedRevision: 3 };

it.each([
  ['JUSTIFY', justifyAttendance, '/api/attendance/interventions/justify', { ...base, scope: 'DAY' }],
  ['INVALIDATE', invalidateAttendance, '/api/attendance/interventions/invalidate', { ...base, scope: 'DAY' }],
])('envía %s con CSRF y valida el detalle devuelto', async (_action, call, path, input) => {
  vi.mocked(apiRequest).mockResolvedValueOnce(detail);
  await call(input as never, 'csrf-token');
  expect(apiRequest).toHaveBeenCalledWith(path, { method: 'POST', body: input, csrfToken: 'csrf-token', notifyAuthFailure: true });
});

it('permite completar un movimiento MEAL_START respaldado por el contrato', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce(detail);
  const input = { ...base, scope: 'DAY' as const, movements: [{ type: 'MEAL_START' as const, effectiveAt: '2030-01-15T19:00:00.000Z', reason: null }] };
  await completeAttendance(input, 'csrf-token');
  expect(apiRequest).toHaveBeenCalledWith('/api/attendance/interventions/complete', { method: 'POST', body: input, csrfToken: 'csrf-token', notifyAuthFailure: true });
});

it('permite corregir un movimiento MEAL_END respaldado por el contrato', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce(detail);
  const input = { ...base, movementId: '00000000-0000-4000-8000-000000000002', changes: { type: 'MEAL_END' as const } };
  await correctAttendance(input, 'csrf-token');
  expect(apiRequest).toHaveBeenCalledWith('/api/attendance/interventions/correct', { method: 'POST', body: input, csrfToken: 'csrf-token', notifyAuthFailure: true });
});

it('envía una revocación con el identificador de la justificación y la revisión esperada', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce(detail);
  const input = { ...base, justificationId: '00000000-0000-4000-8000-000000000003' };

  await revokeJustification(input, 'csrf-token');

  expect(apiRequest).toHaveBeenCalledWith('/api/attendance/interventions/revoke-justification', {
    method: 'POST', body: input, csrfToken: 'csrf-token', notifyAuthFailure: true,
  });
});

it('propaga un error de conflicto de la operación de corrección', async () => {
  const conflict = new Error('conflicto');
  vi.mocked(apiRequest).mockRejectedValueOnce(conflict);
  const input = { ...base, movementId: '00000000-0000-4000-8000-000000000002', changes: { type: 'CHECK_IN' as const } };

  await expect(correctAttendance(input, 'csrf-token')).rejects.toBe(conflict);
});
