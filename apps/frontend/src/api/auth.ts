import {
  authenticatedSessionSchema,
  csrfResponseSchema,
  type AuthenticatedSession,
  type ChangePasswordRequest,
  type LoginRequest,
} from '@checador/contracts';

import { apiRequest, ApiClientError } from './client';

export async function getCsrfToken(): Promise<string> {
  return csrfResponseSchema.parse(await apiRequest('/api/auth/csrf')).csrfToken;
}

export async function login(input: LoginRequest): Promise<AuthenticatedSession> {
  const csrfToken = await getCsrfToken();
  return authenticatedSessionSchema.parse(
    await apiRequest('/api/auth/login', {
      method: 'POST',
      body: input,
      csrfToken,
    }),
  );
}

export async function getCurrentSession(): Promise<AuthenticatedSession | null> {
  try {
    return authenticatedSessionSchema.parse(await apiRequest('/api/auth/me'));
  } catch (error: unknown) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
}

export async function changePassword(
  input: ChangePasswordRequest,
  csrfToken: string,
): Promise<AuthenticatedSession> {
  return authenticatedSessionSchema.parse(
    await apiRequest('/api/auth/change-password', {
      method: 'POST',
      body: input,
      csrfToken,
      notifyAuthFailure: true,
    }),
  );
}

export function logout(csrfToken: string): Promise<void> {
  return apiRequest('/api/auth/logout', {
    method: 'POST',
    csrfToken,
    notifyAuthFailure: true,
  });
}
