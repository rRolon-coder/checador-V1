import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PwaInstallPrompt } from './PwaInstallPrompt';

const originalOnlineDescriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalOnlineDescriptor) Object.defineProperty(navigator, 'onLine', originalOnlineDescriptor);
  else Reflect.deleteProperty(navigator, 'onLine');
  window.localStorage.clear();
});

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value });
}

function promptEvent() {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  const prompt = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(event, 'prompt', { value: prompt });
  Object.defineProperty(event, 'userChoice', { value: Promise.resolve({ outcome: 'accepted', platform: 'web' }) });
  return { event, prompt };
}

describe('PwaInstallPrompt', () => {
  it('informa la pérdida de conexión sin crear una cola local', () => {
    setOnline(false);
    render(<PwaInstallPrompt />);

    expect(screen.getByRole('alert')).toHaveTextContent('no se guardó ningún registro local');
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('presenta la actualización disponible y permite solicitarla', () => {
    const onUpdate = vi.fn();
    setOnline(true);
    render(<PwaInstallPrompt updateAvailable onUpdate={onUpdate} />);

    expect(screen.getByRole('status')).toHaveTextContent('Hay una actualización disponible.');
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('muestra el aviso de instalación sólo después del evento explícito del navegador', async () => {
    setOnline(true);
    render(<PwaInstallPrompt />);
    expect(screen.queryByRole('button', { name: 'Instalar' })).not.toBeInTheDocument();

    const { event } = promptEvent();
    await act(async () => {
      window.dispatchEvent(event);
    });

    expect(await screen.findByRole('status')).toHaveTextContent('Instala ON TIME');
    expect(await screen.findByRole('button', { name: 'Instalar' })).toBeInTheDocument();
  });

  it('guarda el aplazamiento durante siete días y oculta el aviso', async () => {
    setOnline(true);
    const { event } = promptEvent();
    render(<PwaInstallPrompt />);
    await act(async () => {
      window.dispatchEvent(event);
    });

    fireEvent.click(await screen.findByRole('button', { name: 'Más tarde' }));

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(Number(window.localStorage.getItem('on-time:pwa-install-dismissed-until'))).toBeGreaterThan(Date.now());
  });
});
