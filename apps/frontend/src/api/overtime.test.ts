import { authorizationSchema, overtimeBalanceSchema } from '@checador/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { getEmployeeOvertime, getEmployeeOvertimeAuthorizationHistory, setEmployeeOvertimeAuthorization } from './overtime';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

const employeeId = '00000000-0000-4000-8000-000000000101';
const csrfToken = 'a'.repeat(64);
const authorization = authorizationSchema.parse({
  id: '00000000-0000-4000-8000-000000000201', employeeId, overtimeEnabled: true,
  effectiveFrom: '2030-01-15T00:00:00.000Z', actorId: '00000000-0000-4000-8000-000000000001', version: 2,
});
const balance = overtimeBalanceSchema.parse({
  employeeId, authorized: true, weekStart: '2030-01-14', weekEnd: '2030-01-20', dailyLimitMinutes: 240,
  weeklyLimitMinutes: 480, weeklyConsumedMinutes: 120, weeklyRemainingMinutes: 360, availableTodayMinutes: 120,
  canStart: true, restriction: null, status: 'NOT_STARTED', startWindowOpensAt: null, startWindowClosesAt: null,
  startedAt: null, authorizedUntil: null, recognizedMinutes: null,
});

describe('overtime employee API', () => {
  beforeEach(() => vi.clearAllMocks());

  it('consulta el balance del trabajador por employeeId y valida la respuesta', async () => {
    vi.mocked(apiRequest).mockResolvedValue(balance);

    await expect(getEmployeeOvertime(employeeId)).resolves.toEqual(balance);
    expect(apiRequest).toHaveBeenCalledWith(`/api/employees/${employeeId}/overtime`, { notifyAuthFailure: true });
  });

  it('consulta el historial de autorización del trabajador', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [authorization] });

    await expect(getEmployeeOvertimeAuthorizationHistory(employeeId)).resolves.toEqual({ items: [authorization] });
    expect(apiRequest).toHaveBeenCalledWith(`/api/employees/${employeeId}/overtime/authorization/history`, { notifyAuthFailure: true });
  });

  it('envía la autorización con el identificador del trabajador y CSRF', async () => {
    vi.mocked(apiRequest).mockResolvedValue(authorization);

    await expect(setEmployeeOvertimeAuthorization(employeeId, true, csrfToken)).resolves.toEqual(authorization);
    expect(apiRequest).toHaveBeenCalledWith(`/api/employees/${employeeId}/overtime/authorization`, {
      method: 'PUT', body: { overtimeEnabled: true }, csrfToken, notifyAuthFailure: true,
    });
  });

  it('rechaza respuestas de balance que no cumplen el contrato', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ ...balance, dailyLimitMinutes: '240' });

    await expect(getEmployeeOvertime(employeeId)).rejects.toThrow();
  });

  it('propaga el error de autorización sin confirmar un cambio', async () => {
    const error = new Error('Servicio no disponible');
    vi.mocked(apiRequest).mockRejectedValue(error);

    await expect(setEmployeeOvertimeAuthorization(employeeId, false, csrfToken)).rejects.toBe(error);
  });
});
