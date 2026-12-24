import { authenticatedSessionSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../auth/AuthContext';
import { deletePushDevice, getPushConfig, getPushDevices, registerPushSubscription, removeLocalPushSubscription, base64UrlToBytes } from '../../api/push';
import { PushNotificationsSection } from './PushNotificationsSection';

vi.mock('../../auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../../api/push', () => ({
  deletePushDevice: vi.fn(),
  getPushConfig: vi.fn(),
  getPushDevices: vi.fn(),
  registerPushSubscription: vi.fn(),
  removeLocalPushSubscription: vi.fn(),
  base64UrlToBytes: vi.fn(),
}));

const session = authenticatedSessionSchema.parse({
  user: {
    id: '00000000-0000-4000-8000-000000000001', username: 'employee.test', displayName: 'Trabajador',
    enabled: true, mustChangePassword: false, roles: ['EMPLOYEE'],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  },
  csrfToken: 'a'.repeat(64),
});
const device = { id: '00000000-0000-4000-8000-000000000002', deviceLabel: 'Chrome', enabled: true, createdAt: '2030-01-15T12:00:00.000Z', lastSuccessAt: null };
const originalServiceWorkerDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
const originalSecureContextDescriptor = Object.getOwnPropertyDescriptor(window, 'isSecureContext');

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><PushNotificationsSection /></QueryClientProvider>);
}

function setSupported(permission: NotificationPermission = 'granted') {
  const requestResult = permission === 'default' ? 'granted' : permission;
  vi.stubGlobal('Notification', { permission, requestPermission: vi.fn().mockResolvedValue(requestResult) });
  vi.stubGlobal('PushManager', class PushManager {});
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: vi.fn().mockResolvedValue({ pushManager: { getSubscription: vi.fn().mockResolvedValue(null), subscribe: vi.fn().mockResolvedValue({ toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/example', expirationTime: null, keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) } }) }) } }) },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue({ session, isLoading: false, expired: false, clearExpired: vi.fn(), setSession: vi.fn(), hasRole: vi.fn().mockReturnValue(true) });
  vi.mocked(getPushConfig).mockResolvedValue({ enabled: true, publicKey: 'public-key' });
  vi.mocked(getPushDevices).mockResolvedValue([]);
  vi.mocked(registerPushSubscription).mockResolvedValue(device);
  vi.mocked(deletePushDevice).mockResolvedValue(undefined);
  vi.mocked(removeLocalPushSubscription).mockResolvedValue(undefined);
  vi.mocked(base64UrlToBytes).mockReturnValue(new Uint8Array([1, 2, 3]));
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalServiceWorkerDescriptor) Object.defineProperty(navigator, 'serviceWorker', originalServiceWorkerDescriptor);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
  if (originalSecureContextDescriptor) Object.defineProperty(window, 'isSecureContext', originalSecureContextDescriptor);
  else Reflect.deleteProperty(window, 'isSecureContext');
  window.localStorage.clear();
});

describe('PushNotificationsSection', () => {
  it('no bloquea la pantalla cuando el backend deshabilita Web Push', async () => {
    vi.mocked(getPushConfig).mockResolvedValue({ enabled: false, publicKey: null });
    renderSection();

    expect(await screen.findByText('Las notificaciones no están disponibles actualmente.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Activar notificaciones/ })).not.toBeInTheDocument();
  });

  it('informa la falta de soporte sin solicitar permisos', async () => {
    const requestPermission = vi.fn();
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
    renderSection();

    expect(await screen.findByText('Este navegador no permite activar notificaciones.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Activar notificaciones/ })).not.toBeInTheDocument();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('no intenta crear una suscripción cuando el permiso está denegado', async () => {
    setSupported('denied');
    renderSection();

    expect(await screen.findByRole('alert')).toHaveTextContent('Activa el permiso desde la configuración del navegador.');
    expect(screen.getByRole('button', { name: 'Activar notificaciones' })).toBeDisabled();
    expect(registerPushSubscription).not.toHaveBeenCalled();
  });

  it('solicita permiso de forma explícita y registra la suscripción con CSRF', async () => {
    setSupported('default');
    renderSection();
    const button = await screen.findByRole('button', { name: 'Activar notificaciones' });
    fireEvent.click(button);

    await waitFor(() => expect(registerPushSubscription).toHaveBeenCalledTimes(1));
    expect(registerPushSubscription).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'https://fcm.googleapis.com/fcm/send/example', deviceLabel: expect.any(String) }), session.csrfToken);
    expect(screen.getByRole('status')).toHaveTextContent('Notificaciones activadas');
    expect(window.localStorage.getItem('on-time:push-device-id')).toBe(device.id);
  });

  it('presenta un error comprensible y no registra la suscripción ante una clave pública inválida', async () => {
    setSupported('granted');
    vi.mocked(base64UrlToBytes).mockImplementation(() => {
      throw new Error("Failed to execute 'atob' on 'Window': The string to be decoded is not correctly encoded.");
    });
    renderSection();

    fireEvent.click(await screen.findByRole('button', { name: 'Activar notificaciones' }));

    expect(await screen.findByRole('status')).toHaveTextContent('No fue posible activar las notificaciones. Intenta nuevamente más tarde.');
    expect(registerPushSubscription).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('on-time:push-device-id')).toBeNull();
  });

  it('desactiva el dispositivo registrado y cancela la suscripción local', async () => {
    setSupported('granted');
    vi.mocked(getPushDevices).mockResolvedValue([device]);
    window.localStorage.setItem('on-time:push-device-id', device.id);
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Desactivar notificaciones' }));

    await waitFor(() => expect(deletePushDevice).toHaveBeenCalledWith(device.id, session.csrfToken));
    expect(removeLocalPushSubscription).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Dispositivo eliminado');
  });

  it('conserva el error de registro y no muestra activación exitosa', async () => {
    setSupported('granted');
    vi.mocked(registerPushSubscription).mockRejectedValue(new Error('No se pudo registrar el dispositivo'));
    renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Activar notificaciones' }));

    expect(await screen.findByRole('status')).toHaveTextContent('No se pudo registrar el dispositivo');
    expect(screen.queryByText('Notificaciones activadas en este dispositivo.')).not.toBeInTheDocument();
  });

  it('mantiene un único registro mientras la suscripción está pendiente', async () => {
    setSupported('granted');
    let resolveRegistration: (value: typeof device) => void = () => undefined;
    const pendingRegistration = new Promise<typeof device>(resolve => { resolveRegistration = resolve; });
    vi.mocked(registerPushSubscription).mockImplementation(() => pendingRegistration);
    renderSection();
    const button = await screen.findByRole('button', { name: 'Activar notificaciones' });
    fireEvent.click(button);
    await waitFor(() => expect(registerPushSubscription).toHaveBeenCalledTimes(1));
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(registerPushSubscription).toHaveBeenCalledTimes(1);
    resolveRegistration(device);
    expect(await screen.findByRole('status')).toHaveTextContent('Notificaciones activadas');
  });
});
