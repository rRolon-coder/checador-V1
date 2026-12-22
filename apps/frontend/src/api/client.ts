import { apiErrorSchema, type ApiErrorResponse } from '@checador/contracts';

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly response: ApiErrorResponse,
  ) {
    super(response.message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  csrfToken?: string;
  notifyAuthFailure?: boolean;
  idempotencyKey?: string;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(options.csrfToken === undefined
        ? {}
        : { 'x-csrf-token': options.csrfToken }),
      ...(options.idempotencyKey === undefined
        ? {}
        : { 'Idempotency-Key': options.idempotencyKey }),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });

  if (!response.ok) {
    let errorBody: unknown;
    try {
      errorBody = await response.json();
    } catch {
      errorBody = undefined;
    }
    const parsed = apiErrorSchema.safeParse(errorBody);
    const errorResponse: ApiErrorResponse = parsed.success
      ? parsed.data
      : {
          code: 'UNEXPECTED_RESPONSE',
          message: 'El servidor devolvió una respuesta inesperada.',
          requestId: response.headers.get('x-request-id') ?? 'unknown',
        };
    if (response.status === 401 && options.notifyAuthFailure) {
      window.dispatchEvent(new Event('checador:session-expired'));
    }
    throw new ApiClientError(response.status, errorResponse);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
