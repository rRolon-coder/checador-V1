import { rateSchema, settingsSnapshotSchema, workforceSettingsVersionSchema, type WorkforceSettingsInput } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { getCurrentSettings, getOvertimeRate, getOvertimeRateHistory, getProgrammedSettings, getSettingsHistory, initializeSettings, saveOvertimeRate, saveWorkforceSettings } from './settings';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

const csrf = 'a'.repeat(64);
const workforce = workforceSettingsVersionSchema.parse({
  id: '00000000-0000-4000-8000-000000000701', version: 1, effectiveFromDate: '2030-01-16', recordedAt: '2030-01-15T18:00:00.000Z', actorId: null, contentHash: 'a'.repeat(64),
  entryLateMinutes: 10, exitEarlyMinutes: 5, cutoffGraceMinutes: 30, mealReturnToleranceMinutes: 0, weeklyOrdinaryLimitMinutes: 2400,
  weeklyOvertimeLimitMinutes: 480, overtimeStartWindowMinutes: 15, overtimeAvailableReminderMinutes: 10, overtimeLimitReminderMinutes: 10,
  overtimeAvailableReminderEnabled: true, overtimeLimitReminderEnabled: false, mealStartReminderEnabled: true, mealReturnReminderEnabled: true,
  checkOutReminderEnabled: false, mealReturnReminderMinutes: 5, checkOutReminderMinutes: 10,
});
const snapshot = settingsSnapshotSchema.parse({ at: '2030-01-15T18:00:00.000Z', workforce, whatsapp: null });
const input: WorkforceSettingsInput = {
  entryLateMinutes: 15, exitEarlyMinutes: 5, cutoffGraceMinutes: 30, weeklyOrdinaryLimitMinutes: 2400, weeklyOvertimeLimitMinutes: null,
  mealReturnToleranceMinutes: 0, overtimeStartWindowMinutes: 15, overtimeAvailableReminderMinutes: 10, overtimeLimitReminderMinutes: 10,
  overtimeAvailableReminderEnabled: true, overtimeLimitReminderEnabled: false, mealStartReminderEnabled: true, mealReturnReminderEnabled: true,
  checkOutReminderEnabled: false, mealReturnReminderMinutes: 5, checkOutReminderMinutes: 10,
};

afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

it('consulta configuración vigente, programada e historial en sus endpoints', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce(snapshot).mockResolvedValueOnce({ workforce: [workforce], whatsapp: [] }).mockResolvedValueOnce({ workforce: [workforce], whatsapp: [] });
  await expect(getCurrentSettings()).resolves.toEqual(snapshot);
  await expect(getProgrammedSettings()).resolves.toEqual({ workforce: [workforce], whatsapp: [] });
  await expect(getSettingsHistory()).resolves.toEqual({ workforce: [workforce], whatsapp: [] });
  expect(apiRequest).toHaveBeenNthCalledWith(1, '/api/settings/current', { notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(2, '/api/settings/programmed', { notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(3, '/api/settings/history', { notifyAuthFailure: true });
});

it('inicializa la configuración con POST y CSRF', async () => {
  vi.mocked(apiRequest).mockResolvedValue(snapshot);
  await initializeSettings(csrf);
  expect(apiRequest).toHaveBeenCalledWith('/api/settings/initialize', { method: 'POST', csrfToken: csrf, notifyAuthFailure: true });
});

it('valida y envía la configuración laboral completa', async () => {
  vi.mocked(apiRequest).mockResolvedValue(workforce);
  await saveWorkforceSettings(input, csrf);
  expect(apiRequest).toHaveBeenCalledWith('/api/settings/workforce', { method: 'POST', body: input, csrfToken: csrf, notifyAuthFailure: true });
});

it('consulta una tarifa nula sin convertirla en una tarifa ficticia', async () => {
  vi.mocked(apiRequest).mockResolvedValue(null);
  await expect(getOvertimeRate()).resolves.toBeNull();
  expect(apiRequest).toHaveBeenCalledWith('/api/settings/overtime-rate', { notifyAuthFailure: true });
});

it('consulta y guarda tarifas con MXN y conserva la precisión decimal', async () => {
  const rate = rateSchema.parse({ id: '00000000-0000-4000-8000-000000000702', currency: 'MXN', hourlyRate: '125.50', effectiveFromDate: '2030-01-16' });
  vi.mocked(apiRequest).mockResolvedValueOnce(rate).mockResolvedValueOnce(rate);
  await expect(getOvertimeRate()).resolves.toEqual(rate);
  await saveOvertimeRate({ currency: 'MXN', hourlyRate: '125.50' }, csrf);
  expect(apiRequest).toHaveBeenNthCalledWith(2, '/api/settings/overtime-rate', { method: 'POST', body: { currency: 'MXN', hourlyRate: '125.50' }, csrfToken: csrf, notifyAuthFailure: true });
});

it('consulta el historial de tarifas y rechaza una forma de respuesta inválida', async () => {
  const rate = rateSchema.parse({ id: '00000000-0000-4000-8000-000000000703', currency: 'MXN', hourlyRate: '100.00', effectiveFromDate: '2030-01-01' });
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [rate] });
  await expect(getOvertimeRateHistory()).resolves.toEqual([rate]);
  expect(apiRequest).toHaveBeenCalledWith('/api/settings/overtime-rate/history', { notifyAuthFailure: true });
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [{ ...rate, hourlyRate: '0.00' }] });
  await expect(getOvertimeRateHistory()).rejects.toThrow();
});
