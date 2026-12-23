import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './registerServiceWorker';

type ServiceWorkerContainerMock = {
  register: ReturnType<typeof vi.fn>;
  addEventListener: ReturnType<typeof vi.fn>;
  controller: ServiceWorker | null;
};

const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

function setServiceWorker(value: ServiceWorkerContainerMock | undefined) {
  if (value === undefined) {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    return;
  }
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value });
}

afterEach(() => {
  vi.restoreAllMocks();
  if (originalDescriptor) Object.defineProperty(navigator, 'serviceWorker', originalDescriptor);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
});

describe('registerServiceWorker', () => {
  it('no registra el worker sin soporte del navegador', () => {
    const register = vi.fn();
    setServiceWorker({ register, addEventListener: vi.fn(), controller: null });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });

    registerServiceWorker();

    expect(register).not.toHaveBeenCalled();
  });

  it('registra el worker sólo en contexto seguro y notifica una actualización pendiente', async () => {
    const onUpdate = vi.fn();
    const register = vi.fn();
    const waiting = {} as ServiceWorker;
    setServiceWorker({ register, addEventListener: vi.fn(), controller: null });
    register.mockResolvedValue({ waiting, addEventListener: vi.fn(), installing: null });

    registerServiceWorker(onUpdate);
    await vi.waitFor(() => expect(register).toHaveBeenCalledWith('/sw.js', { updateViaCache: 'none' }));

    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
  });

  it('notifica la instalación de una actualización cuando el worker termina de instalarse', async () => {
    const onUpdate = vi.fn();
    const register = vi.fn();
    const worker = new EventTarget() as ServiceWorker;
    Object.defineProperty(worker, 'state', { configurable: true, value: 'installed' });
    const registration = new EventTarget() as ServiceWorkerRegistration;
    Object.defineProperty(registration, 'waiting', { value: null });
    Object.defineProperty(registration, 'installing', { value: worker });
    setServiceWorker({ register, addEventListener: vi.fn(), controller: {} as ServiceWorker });
    register.mockResolvedValue(registration);

    registerServiceWorker(onUpdate);
    await vi.waitFor(() => expect(register).toHaveBeenCalledTimes(1));
    registration.dispatchEvent(new Event('updatefound'));
    worker.dispatchEvent(new Event('statechange'));

    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('mantiene disponible la aplicación si el registro del worker falla', async () => {
    const register = vi.fn().mockRejectedValue(new Error('worker unavailable'));
    setServiceWorker({ register, addEventListener: vi.fn(), controller: null });

    registerServiceWorker();

    await vi.waitFor(() => expect(register).toHaveBeenCalledTimes(1));
  });
});
