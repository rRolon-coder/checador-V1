import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { authenticatedSessionSchema, type Role } from '@checador/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

afterEach(() => { cleanup(); vi.restoreAllMocks(); window.history.replaceState({}, '', '/'); });

function renderSession(roles: Role[]) {
  // Test-only session fixture validated against the public contract.
  const session = authenticatedSessionSchema.parse({
    user: {
      id: '00000000-0000-4000-8000-000000000001', username: 'testuser',
      displayName: 'Persona de prueba', enabled: true, mustChangePassword: false,
      roles, createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
    },
    csrfToken: 'a'.repeat(64),
  });
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((path) => {
    if (path === '/api/auth/logout') return Promise.resolve(new Response(null, { status: 204 }));
    return Promise.resolve(new Response(JSON.stringify(session), { headers: { 'Content-Type': 'application/json' } }));
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><App /></QueryClientProvider>);
  return fetchMock;
}

describe('Dashboard ADMIN', () => {
  it('muestra cantidades desconocidas y alterna filtros sin consultar endpoints inexistentes', async () => {
    const fetchMock = renderSession(['ADMIN']);
    expect(await screen.findByRole('heading', { name: 'Estado actual de personal' })).toBeInTheDocument();
    const active = screen.getByRole('button', { name: 'Activos: cantidad no disponible' });
    const working = screen.getByRole('button', { name: 'En jornada: cantidad no disponible' });
    expect(active).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(working);
    expect(active).toHaveAttribute('aria-pressed', 'false');
    expect(working).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(working);
    expect(working).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText(/Sin filtro seleccionado/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeDisabled();
    expect(fetchMock.mock.calls.every(([path]) => path === '/api/auth/me')).toBe(true);
  });

  it.each<Role>(['EMPLOYEE', 'AUDITOR'])('conserva el inicio original de %s', async (role) => {
    renderSession([role]);
    expect(await screen.findByRole('heading', { name: 'Hola, Persona de prueba' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Estado actual de personal' })).not.toBeInTheDocument();
  });

  it('conserva logout con CSRF y vuelve al login', async () => {
    const fetchMock = renderSession(['ADMIN', 'EMPLOYEE']);
    fireEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({
      method: 'POST', credentials: 'same-origin',
      headers: expect.objectContaining({ 'x-csrf-token': 'a'.repeat(64) }) as unknown,
    }));
  });
});
