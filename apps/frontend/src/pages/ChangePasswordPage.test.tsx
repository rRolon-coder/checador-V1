import { authenticatedSessionSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changePassword } from '../api/auth';
import { ApiClientError } from '../api/client';
import { ChangePasswordPage } from './ChangePasswordPage';

vi.mock('../api/auth', () => ({ changePassword: vi.fn() }));
vi.mock('../auth/AuthContext', () => ({ useAuth: vi.fn() }));

import { useAuth } from '../auth/AuthContext';

const session = authenticatedSessionSchema.parse({
  user: {
    id: '00000000-0000-4000-8000-000000000003', username: 'change.test', displayName: 'Cuenta de prueba',
    enabled: true, mustChangePassword: true, roles: ['ADMIN'],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  }, csrfToken: 'a'.repeat(64),
});

function renderPage(authOverrides: Partial<ReturnType<typeof useAuth>> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    session, isLoading: false, expired: false, setSession: vi.fn(), clearExpired: vi.fn(), hasRole: vi.fn().mockReturnValue(false),
    ...authOverrides,
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={['/change-password']}>
        <Routes><Route path="*" element={<ChangePasswordPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function fillPasswords(newPassword: string, confirmation = newPassword) {
  fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'temporal-prueba-123' } });
  fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: newPassword } });
  fireEvent.change(screen.getByLabelText('Confirmar nueva contraseña'), { target: { value: confirmation } });
}

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('ChangePasswordPage', () => {
  it('valida localmente que la confirmación coincida sin llamar al backend', async () => {
    renderPage();
    fillPasswords('definitiva-prueba-456', 'otra-prueba-456');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La confirmación no coincide.');
    expect(changePassword).not.toHaveBeenCalled();
  });

  it('envía el CSRF y actualiza la sesión después de cambiar la contraseña', async () => {
    const setSession = vi.fn();
    vi.mocked(changePassword).mockResolvedValue({ ...session, user: { ...session.user, mustChangePassword: false } });
    renderPage({ setSession });
    fillPasswords('definitiva-prueba-456');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    await waitFor(() => expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'temporal-prueba-123', newPassword: 'definitiva-prueba-456',
    }, session.csrfToken));
    expect(setSession).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ mustChangePassword: false }) }));
  });

  it('conserva el error del backend sin confirmar un cambio exitoso', async () => {
    const setSession = vi.fn();
    vi.mocked(changePassword).mockRejectedValue(new ApiClientError(409, {
      code: 'PASSWORD_REJECTED', message: 'No se pudo cambiar', requestId: 'test',
    }));
    renderPage({ setSession });
    fillPasswords('definitiva-prueba-456');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cambiar');
    expect(setSession).not.toHaveBeenCalled();
  });
});
