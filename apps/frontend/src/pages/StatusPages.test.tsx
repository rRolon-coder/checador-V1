import { authenticatedSessionSchema } from '@checador/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccessDeniedPage, SessionExpiredPage } from './StatusPages';

vi.mock('../auth/AuthContext', () => ({ useAuth: vi.fn() }));

import { useAuth } from '../auth/AuthContext';

const session = authenticatedSessionSchema.parse({
  user: {
    id: '00000000-0000-4000-8000-000000000004', username: 'status.test', displayName: 'Cuenta de prueba',
    enabled: true, mustChangePassword: false, roles: ['ADMIN', 'EMPLOYEE'],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  }, csrfToken: 'a'.repeat(64),
});

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('StatusPages', () => {
  it('devuelve al inicio correspondiente al rol desde 403', async () => {
    vi.mocked(useAuth).mockReturnValue({
      session, isLoading: false, expired: false, setSession: vi.fn(), clearExpired: vi.fn(), hasRole: vi.fn(),
    });
    render(<MemoryRouter initialEntries={['/access-denied']}><Routes>
      <Route path="/access-denied" element={<AccessDeniedPage />} />
      <Route path="/" element={<p>Inicio administrativo</p>} />
    </Routes></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
  });

  it('dirige a login cuando no existe sesión en una pantalla de estado', () => {
    vi.mocked(useAuth).mockReturnValue({
      session: null, isLoading: false, expired: false, setSession: vi.fn(), clearExpired: vi.fn(), hasRole: vi.fn(),
    });
    render(<MemoryRouter><AccessDeniedPage /></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/login');
  });

  it('permite limpiar el estado de expiración al volver al login', () => {
    const clearExpired = vi.fn();
    vi.mocked(useAuth).mockReturnValue({
      session: null, isLoading: false, expired: true, setSession: vi.fn(), clearExpired, hasRole: vi.fn(),
    });
    render(<MemoryRouter><SessionExpiredPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
    expect(clearExpired).toHaveBeenCalledTimes(1);
  });
});
