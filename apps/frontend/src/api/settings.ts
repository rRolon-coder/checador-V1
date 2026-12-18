import {
  settingsSnapshotSchema, settingsHistoryResponseSchema,
  workforceSettingsInputSchema, workforceSettingsVersionSchema,
  rateInputSchema, rateSchema,
  type WorkforceSettingsInput,
} from '@checador/contracts';
import { apiRequest } from './client';

export const settingsKeys = {
  all: ['settings'] as const,
  current: ['settings', 'current'] as const,
  programmed: ['settings', 'programmed'] as const,
  history: ['settings', 'history'] as const,
  overtimeRate: ['settings', 'overtime-rate'] as const,
  overtimeRateHistory: ['settings', 'overtime-rate', 'history'] as const,
};

export async function getCurrentSettings() {
  return settingsSnapshotSchema.parse(await apiRequest('/api/settings/current', { notifyAuthFailure: true }));
}
export async function getProgrammedSettings() {
  return settingsHistoryResponseSchema.parse(await apiRequest('/api/settings/programmed', { notifyAuthFailure: true }));
}
export async function getSettingsHistory() {
  return settingsHistoryResponseSchema.parse(await apiRequest('/api/settings/history', { notifyAuthFailure: true }));
}
export async function initializeSettings(csrfToken: string) {
  return settingsSnapshotSchema.parse(await apiRequest('/api/settings/initialize', { method: 'POST', csrfToken, notifyAuthFailure: true }));
}
export async function saveWorkforceSettings(input: WorkforceSettingsInput, csrfToken: string) {
  return workforceSettingsVersionSchema.parse(await apiRequest('/api/settings/workforce', { method: 'POST', body: workforceSettingsInputSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
export async function getOvertimeRate() {
  const response = await apiRequest<unknown>('/api/settings/overtime-rate', { notifyAuthFailure: true });
  return response === null ? null : rateSchema.parse(response);
}
export async function getOvertimeRateHistory() {
  const response = await apiRequest<unknown>('/api/settings/overtime-rate/history', { notifyAuthFailure: true });
  if (!response || typeof response !== 'object' || !('items' in response) || !Array.isArray(response.items)) throw new Error('La respuesta del historial de tarifas no es válida.');
  return response.items.map(item => rateSchema.parse(item));
}
export async function saveOvertimeRate(input: { currency: 'MXN'; hourlyRate: string }, csrfToken: string) {
  return rateSchema.parse(await apiRequest('/api/settings/overtime-rate', { method: 'POST', body: rateInputSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
