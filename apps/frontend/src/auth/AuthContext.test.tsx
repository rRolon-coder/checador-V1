import { authenticatedSessionSchema } from '@checador/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCurrentSession } from '../api/auth';
import { AuthProvider, useAuth } from './AuthContext';

vi.mock('../api/auth', () => ({ getCurrentSession: vi.fn() }));

const session = authenticatedSessionSchema.parse({
  user: {
    id: '00000000-0000-4000-8000-000000000002', username: 'context.test', displayName: 'Cuenta de contexto',
    enabled: true, mustChangePassword: false, roles: ['ADMIN'],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  }, csrfToken: 'a'.repeat(64),
});

function Consumer() {
  const auth = useAuth();
  return <div>
    <p data-testid="loading">{auth.isLoading ? 'loading' : 'ready'}</p>
    <p data-testid="session">{auth.session?.user.displayName ?? 'sin sesión'}</p>
    <p data-testid="expired">{auth.expired ? 'expired' : 'active'}</p>
  </div>;
}

function renderAuth(queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  render(<QueryClientProvider client={queryClient}><AuthProvider><Consumer /></AuthProvider></QueryClientProvider>);
  return queryClient;
}

afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('AuthProvider', () => {
  it('recupera una sesión existente desde /me', async () => {
    vi.mocked(getCurrentSession).mockResolvedValue(session);
    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId('session')).toHaveTextContent('Cuenta de contexto');
      expect(screen.getByTestId('loading')).toHaveTextContent('ready');
    });
    expect(getCurrentSession).toHaveBeenCalledTimes(1);
  });

  it('representa una respuesta sin sesión sin exponer datos privados', async () => {
    vi.mocked(getCurrentSession).mockResolvedValue(null);
    renderAuth();

    expect(await screen.findByTestId('session')).toHaveTextContent('sin sesión');
    expect(screen.getByTestId('expired')).toHaveTextContent('active');
  });

  it('limpia la sesión y las consultas privadas cuando recibe una expiración', async () => {
    vi.mocked(getCurrentSession).mockResolvedValue(session);
    const queryClient = renderAuth();
    await screen.findByText('Cuenta de contexto');
    queryClient.setQueryData(['private', 'account'], { secret: 'no debe permanecer' });

    window.dispatchEvent(new Event('checador:session-expired'));

    await waitFor(() => expect(screen.getByTestId('session')).toHaveTextContent('sin sesión'));
    expect(screen.getByTestId('expired')).toHaveTextContent('expired');
    expect(queryClient.getQueryData(['private', 'account'])).toBeUndefined();
  });

  it('revalida la sesión al restaurar BFCache y limpia datos si ya no existe', async () => {
    vi.mocked(getCurrentSession).mockResolvedValueOnce(session).mockResolvedValueOnce(null);
    const queryClient = renderAuth();
    await screen.findByText('Cuenta de contexto');
    queryClient.setQueryData(['private', 'dashboard'], { total: 1 });

    const pageShow = new Event('pageshow');
    Object.defineProperty(pageShow, 'persisted', { value: true });
    window.dispatchEvent(pageShow);

    await waitFor(() => expect(screen.getByTestId('session')).toHaveTextContent('sin sesión'));
    expect(getCurrentSession).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData(['private', 'dashboard'])).toBeUndefined();
  });
});
