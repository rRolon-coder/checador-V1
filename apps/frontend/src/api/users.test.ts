import { publicUserSchema, userListResponseSchema, type CreateUserRequest, type UpdateUserRequest } from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { createUser, listUsers, resetPassword, revokeSessions, updateUser } from './users';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

const csrf = 'a'.repeat(64);
const user = publicUserSchema.parse({
  id: '00000000-0000-4000-8000-000000000601', username: 'admin.prueba', displayName: 'Administrador de prueba',
  enabled: true, mustChangePassword: false, roles: ['ADMIN'], createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

it('lista cuentas usando la respuesta validada del contrato', async () => {
  vi.mocked(apiRequest).mockResolvedValue(userListResponseSchema.parse({ users: [user] }));
  await expect(listUsers()).resolves.toEqual([user]);
  expect(apiRequest).toHaveBeenCalledWith('/api/users', { notifyAuthFailure: true });
});

it('rechaza una lista de cuentas que no cumple el contrato', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ users: [{ ...user, roles: ['AUDITOR', 'ADMIN'] }] });
  await expect(listUsers()).rejects.toThrow();
});

it('crea una cuenta con los datos y el CSRF correctos', async () => {
  const input: CreateUserRequest = { username: 'worker.prueba', displayName: 'Trabajador de prueba', temporaryPassword: 'solo-prueba-12345', roles: ['EMPLOYEE'] };
  vi.mocked(apiRequest).mockResolvedValue(user);
  await expect(createUser(input, csrf)).resolves.toEqual(user);
  expect(apiRequest).toHaveBeenCalledWith('/api/users', { method: 'POST', body: input, csrfToken: csrf, notifyAuthFailure: true });
});

it('actualiza únicamente los cambios de cuenta solicitados', async () => {
  const input: UpdateUserRequest = { enabled: false, roles: ['ADMIN', 'EMPLOYEE'] };
  vi.mocked(apiRequest).mockResolvedValue({ ...user, enabled: false, roles: ['ADMIN', 'EMPLOYEE'] });
  await updateUser(user.id, input, csrf);
  expect(apiRequest).toHaveBeenCalledWith(`/api/users/${user.id}`, { method: 'PATCH', body: input, csrfToken: csrf, notifyAuthFailure: true });
});

it('restablece contraseña y revoca sesiones con el ID de cuenta', async () => {
  vi.mocked(apiRequest).mockResolvedValue(undefined);
  await resetPassword(user.id, { temporaryPassword: 'temporal-segura-123' }, csrf);
  await revokeSessions(user.id, csrf);
  expect(apiRequest).toHaveBeenNthCalledWith(1, `/api/users/${user.id}/reset-password`, {
    method: 'POST', body: { temporaryPassword: 'temporal-segura-123' }, csrfToken: csrf, notifyAuthFailure: true,
  });
  expect(apiRequest).toHaveBeenNthCalledWith(2, `/api/users/${user.id}/revoke-sessions`, {
    method: 'POST', csrfToken: csrf, notifyAuthFailure: true,
  });
});

it('propaga los errores del cliente HTTP sin convertirlos en éxitos', async () => {
  const error = new Error('No fue posible actualizar la cuenta.');
  vi.mocked(apiRequest).mockRejectedValue(error);
  await expect(revokeSessions(user.id, csrf)).rejects.toBe(error);
});
