import {
  settingsSnapshotSchema, settingsHistoryResponseSchema,
  workforceSettingsInputSchema, whatsappSettingsInputSchema,
  workforceSettingsVersionSchema, whatsappSettingsVersionSchema,
  type WorkforceSettingsInput, type WhatsappSettingsInput,
} from '@checador/contracts';
import { apiRequest } from './client';

export const settingsKeys = {
  all: ['settings'] as const,
  current: ['settings', 'current'] as const,
  programmed: ['settings', 'programmed'] as const,
  history: ['settings', 'history'] as const,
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
export async function saveWhatsappSettings(input: WhatsappSettingsInput, csrfToken: string) {
  return whatsappSettingsVersionSchema.parse(await apiRequest('/api/settings/whatsapp', { method: 'POST', body: whatsappSettingsInputSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
