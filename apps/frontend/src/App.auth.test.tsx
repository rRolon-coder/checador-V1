import { authenticatedSessionSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const session = authenticatedSessionSchema.parse({
  user: {
    id: '00000000-0000-4000-8000-000000000001', username: 'app.test', displayName: 'Cuenta de prueba',
    enabled: true, mustChangePassword: false, roles: ['AUDITOR'],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  }, csrfToken: 'a'.repeat(64),
});

function renderApp(path: string, response: Response | Promise<Response>) {
  window.history.replaceState({}, '', path);
  vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(response));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

describe('App authentication boundaries', () => {
  it('mantiene una pantalla de carga mientras recupera la sesión', () => {
    renderApp('/login', new Promise<Response>(() => undefined));

    expect(screen.getByRole('heading', { name: 'Preparando tu sesión' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando sesión');
  });

  it('envía al auditor a su inicio cuando intenta abrir /login con sesión activa', async () => {
    renderApp('/login', Promise.resolve(new Response(JSON.stringify(session), {
      headers: { 'Content-Type': 'application/json' },
    })));

    expect(await screen.findByRole('heading', { name: 'Datos para auditoría' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/auditor');
  });

  it('protege una ruta privada accedida directamente sin sesión', async () => {
    renderApp('/admin/settings', Promise.resolve(new Response(JSON.stringify({
      code: 'AUTH_REQUIRED', message: 'Debes iniciar sesión.', requestId: 'test',
    }), { status: 401, headers: { 'Content-Type': 'application/json' } })));

    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('mantiene la diferencia entre autenticación y autorización en una ruta directa', async () => {
    const employeeSession = { ...session, user: { ...session.user, roles: ['EMPLOYEE'] as const } };
    renderApp('/admin/settings', Promise.resolve(new Response(JSON.stringify(employeeSession), {
      headers: { 'Content-Type': 'application/json' },
    })));

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/access-denied');
  });
});
