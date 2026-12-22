import { authenticatedSessionSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../api/client';
import { login } from '../api/auth';
import { LoginPage } from './LoginPage';

vi.mock('../api/auth', () => ({ login: vi.fn() }));
vi.mock('../auth/AuthContext', () => ({ useAuth: vi.fn() }));

import { useAuth } from '../auth/AuthContext';

const session = authenticatedSessionSchema.parse({
  user: {
    id: '00000000-0000-4000-8000-000000000006', username: 'login.test', displayName: 'Cuenta de prueba',
    enabled: true, mustChangePassword: false, roles: ['EMPLOYEE'],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  }, csrfToken: 'a'.repeat(64),
});

function renderLogin(authOverrides: Partial<ReturnType<typeof useAuth>> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    session: null, isLoading: false, expired: false, setSession: vi.fn(), clearExpired: vi.fn(), hasRole: vi.fn(),
    ...authOverrides,
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes><Route path="/login" element={<LoginPage />} /><Route path="*" element={<p>Destino de sesión</p>} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function fillLogin() {
  fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'login.test' } });
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'password-prueba-123' } });
}

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('LoginPage', () => {
  it('muestra el error del servidor para credenciales incorrectas', async () => {
    vi.mocked(login).mockRejectedValue(new ApiClientError(401, {
      code: 'INVALID_CREDENTIALS', message: 'Usuario o contraseña incorrectos.', requestId: 'test',
    }));
    renderLogin();
    fillLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Comenzar' }));

    const message = await screen.findByText('Usuario o contraseña incorrectos.');
    expect(message).toBeVisible();
    expect(message.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('muestra un mensaje genérico ante una falla de conexión', async () => {
    vi.mocked(login).mockRejectedValue(new TypeError('Network failure'));
    renderLogin();
    fillLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Comenzar' }));

    expect(await screen.findByText('No fue posible iniciar sesión.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comenzar' })).toBeEnabled();
    expect(screen.getByLabelText('Usuario')).toHaveValue('login.test');
  });

  it('deshabilita el envío mientras la autenticación está pendiente y evita duplicados', async () => {
    let resolveLogin!: (value: typeof session) => void;
    vi.mocked(login).mockImplementation(() => new Promise(resolve => { resolveLogin = resolve; }));
    renderLogin();
    fillLogin();
    const submit = screen.getByRole('button', { name: 'Comenzar' });
    fireEvent.click(submit);
    fireEvent.click(submit);

    await waitFor(() => expect(submit).toBeDisabled());
    expect(login).toHaveBeenCalledTimes(1);
    resolveLogin(session);
    await waitFor(() => expect(submit).toBeEnabled());
  });

  it('actualiza el contexto tras un inicio exitoso', async () => {
    const setSession = vi.fn();
    vi.mocked(login).mockResolvedValue(session);
    renderLogin({ setSession });
    fillLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Comenzar' }));

    await waitFor(() => expect(setSession).toHaveBeenCalledWith(session));
  });

  it('redirige una sesión activa al inicio correspondiente', async () => {
    renderLogin({ session });
    expect(await screen.findByText('Destino de sesión')).toBeInTheDocument();
  });
});
