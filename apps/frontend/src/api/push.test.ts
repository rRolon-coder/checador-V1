import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { base64UrlToBytes, deletePushDevice, getLocalPushSubscription, getPushConfig, getPushDevices, registerPushSubscription, removeLocalPushSubscription, sendPushTest } from './push';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const id = '00000000-0000-4000-8000-000000000001';
const device = { id, deviceLabel: 'Teléfono', enabled: true, createdAt: '2030-01-15T12:00:00.000Z', lastSuccessAt: null };

it('consulta configuración y dispositivos propios', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ enabled: true, publicKey: 'public-key' }).mockResolvedValueOnce({ items: [device] });
  expect(await getPushConfig()).toEqual({ enabled: true, publicKey: 'public-key' });
  expect(await getPushDevices()).toEqual([device]);
  expect(apiRequest).toHaveBeenNthCalledWith(1, '/api/push/config', { notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(2, '/api/push/subscriptions', { notifyAuthFailure: true });
});

it('registra, prueba y elimina una suscripción con CSRF', async () => {
  const input = { endpoint: 'https://fcm.googleapis.com/fcm/send/example', expirationTime: null, keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) }, deviceLabel: 'Teléfono' };
  vi.mocked(apiRequest).mockResolvedValueOnce(device).mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);
  await registerPushSubscription(input, 'csrf-token');
  await sendPushTest(id, 'csrf-token');
  await deletePushDevice(id, 'csrf-token');
  expect(apiRequest).toHaveBeenNthCalledWith(1, '/api/push/subscriptions', { method: 'POST', body: input, csrfToken: 'csrf-token', notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(2, `/api/push/subscriptions/${id}/test`, { method: 'POST', csrfToken: 'csrf-token', notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(3, `/api/push/subscriptions/${id}`, { method: 'DELETE', csrfToken: 'csrf-token', notifyAuthFailure: true });
});

describe('suscripción local del navegador', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

  afterEach(() => {
    if (originalDescriptor) Object.defineProperty(navigator, 'serviceWorker', originalDescriptor);
    else Reflect.deleteProperty(navigator, 'serviceWorker');
  });

  it('devuelve null sin service worker y no intenta cancelar una suscripción inexistente', async () => {
    Reflect.deleteProperty(navigator, 'serviceWorker');

    await expect(getLocalPushSubscription()).resolves.toBeNull();
    await expect(removeLocalPushSubscription()).resolves.toBeUndefined();
  });

  it('obtiene y cancela la suscripción local sin llamar al backend', async () => {
    const unsubscribe = vi.fn().mockResolvedValue(true);
    const subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/example',
      expirationTime: null,
      options: { applicationServerKey: null, userVisibleOnly: true },
      getKey: () => null,
      toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/example', expirationTime: null, keys: {} }),
      unsubscribe,
    } satisfies PushSubscription;
    const getSubscription = vi.fn().mockResolvedValue(subscription);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: vi.fn().mockResolvedValue({ pushManager: { getSubscription } }) },
    });

    await expect(getLocalPushSubscription()).resolves.toBe(subscription);
    await removeLocalPushSubscription();

    expect(getSubscription).toHaveBeenCalledTimes(2);
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('decodifica claves VAPID base64url sin alterar sus bytes', () => {
    expect(Array.from(base64UrlToBytes('AQID-_8'))).toEqual([1, 2, 3, 251, 255]);
  });
});
