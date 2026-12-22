import { authenticatedSessionSchema } from '@checador/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from './client';
import { apiRequest } from './client';
import { getCurrentSession, login, logout } from './auth';

vi.mock('./client', async importOriginal => {
  const original = await importOriginal<typeof import('./client')>();
  return { ...original, apiRequest: vi.fn() };
});

const session = authenticatedSessionSchema.parse({
  user: {
    id: '00000000-0000-4000-8000-000000000005', username: 'auth.test', displayName: 'Cuenta de prueba',
    enabled: true, mustChangePassword: false, roles: ['ADMIN'],
    createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
  },
  csrfToken: 'a'.repeat(64),
});

afterEach(() => vi.resetAllMocks());

describe('auth API', () => {
  it('interpreta 401 de /me como ausencia de sesión', async () => {
    vi.mocked(apiRequest).mockRejectedValue(new ApiClientError(401, {
      code: 'AUTH_REQUIRED', message: 'Debes iniciar sesión.', requestId: 'test',
    }));

    await expect(getCurrentSession()).resolves.toBeNull();
  });

  it('no convierte una denegación 403 en una sesión ausente', async () => {
    const error = new ApiClientError(403, {
      code: 'FORBIDDEN', message: 'No tienes permisos.', requestId: 'test',
    });
    vi.mocked(apiRequest).mockRejectedValue(error);

    await expect(getCurrentSession()).rejects.toBe(error);
  });

  it('obtiene CSRF antes de iniciar sesión y envía el token al login', async () => {
    vi.mocked(apiRequest)
      .mockResolvedValueOnce({ csrfToken: 'a'.repeat(64) })
      .mockResolvedValueOnce(session);

    await expect(login({ username: 'auth.test', password: 'password-prueba-123' })).resolves.toEqual(session);
    expect(apiRequest).toHaveBeenNthCalledWith(1, '/api/auth/csrf');
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/api/auth/login', {
      method: 'POST', body: { username: 'auth.test', password: 'password-prueba-123' }, csrfToken: 'a'.repeat(64),
    });
  });

  it('conserva el CSRF al cerrar sesión', async () => {
    vi.mocked(apiRequest).mockResolvedValue(undefined);

    await logout('a'.repeat(64));

    expect(apiRequest).toHaveBeenCalledWith('/api/auth/logout', {
      method: 'POST', csrfToken: 'a'.repeat(64), notifyAuthFailure: true,
    });
  });
});
