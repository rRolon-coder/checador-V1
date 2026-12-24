import { pushConfigSchema, pushDeviceSchema, pushInputSchema, pushListSchema, type PushDevice } from '@checador/contracts';
import { apiRequest } from './client';

export async function getPushConfig() {
  return pushConfigSchema.parse(await apiRequest('/api/push/config', { notifyAuthFailure: true }));
}

export async function getPushDevices() {
  return pushListSchema.parse(await apiRequest('/api/push/subscriptions', { notifyAuthFailure: true })).items;
}

export async function registerPushSubscription(input: unknown, csrfToken: string) {
  return pushDeviceSchema.parse(await apiRequest('/api/push/subscriptions', { method: 'POST', body: pushInputSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}

export function deletePushDevice(id: PushDevice['id'], csrfToken: string) {
  return apiRequest(`/api/push/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE', csrfToken, notifyAuthFailure: true });
}

export function sendPushTest(id: PushDevice['id'], csrfToken: string) {
  return apiRequest(`/api/push/subscriptions/${encodeURIComponent(id)}/test`, { method: 'POST', csrfToken, notifyAuthFailure: true });
}

export async function getLocalPushSubscription() {
  if (!('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}

export async function removeLocalPushSubscription() {
  const subscription = await getLocalPushSubscription();
  if (subscription) await subscription.unsubscribe();
}

export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = `${value}${'='.repeat((4 - value.length % 4) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}
