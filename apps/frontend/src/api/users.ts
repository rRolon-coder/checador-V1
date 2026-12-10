import {
  publicUserSchema,
  userListResponseSchema,
  type CreateUserRequest,
  type PublicUser,
  type ResetPasswordRequest,
  type UpdateUserRequest,
} from '@checador/contracts';

import { apiRequest } from './client';

export async function listUsers(): Promise<PublicUser[]> {
  return userListResponseSchema.parse(
    await apiRequest('/api/users', { notifyAuthFailure: true }),
  ).users;
}

export async function createUser(
  input: CreateUserRequest,
  csrfToken: string,
): Promise<PublicUser> {
  return publicUserSchema.parse(
    await apiRequest('/api/users', {
      method: 'POST',
      body: input,
      csrfToken,
      notifyAuthFailure: true,
    }),
  );
}

export async function updateUser(
  id: string,
  input: UpdateUserRequest,
  csrfToken: string,
): Promise<PublicUser> {
  return publicUserSchema.parse(
    await apiRequest(`/api/users/${id}`, {
      method: 'PATCH',
      body: input,
      csrfToken,
      notifyAuthFailure: true,
    }),
  );
}

export function resetPassword(
  id: string,
  input: ResetPasswordRequest,
  csrfToken: string,
): Promise<void> {
  return apiRequest(`/api/users/${id}/reset-password`, {
    method: 'POST',
    body: input,
    csrfToken,
    notifyAuthFailure: true,
  });
}

export function revokeSessions(id: string, csrfToken: string): Promise<void> {
  return apiRequest(`/api/users/${id}/revoke-sessions`, {
    method: 'POST',
    csrfToken,
    notifyAuthFailure: true,
  });
}
