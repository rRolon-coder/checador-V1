import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiRequest } from './client';

function jsonResponse(body: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('apiRequest', () => {
  it('preserva la ruta y configura GET, credenciales y Accept', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest<{ ok: boolean }>('/api/items?page=2&status=ACTIVE')).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith('/api/items?page=2&status=ACTIVE', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  });

  it('serializa el cuerpo y añade CSRF e idempotencia sin exponerlos en la URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ accepted: true }));
    vi.stubGlobal('fetch', fetchMock);
    const body = { reason: 'Corrección autorizada', count: 2 };

    await apiRequest('/api/items', {
      method: 'POST', body, csrfToken: 'a'.repeat(64), idempotencyKey: 'idempotency-test',
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/items', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-csrf-token': 'a'.repeat(64),
        'Idempotency-Key': 'idempotency-test',
      },
      body: JSON.stringify(body),
    });
  });

  it.each(['PUT', 'PATCH', 'DELETE'] as const)('envía el método %s sin cambiar su semántica', async method => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    const options = method === 'DELETE' ? { method } : { method, body: { enabled: false } };
    await expect(apiRequest<undefined>('/api/items/item-id', options)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith('/api/items/item-id', expect.objectContaining({ method, credentials: 'same-origin' }));
    if (method === 'DELETE') {
      expect(fetchMock.mock.calls[0]?.[1]).not.toHaveProperty('body');
    } else {
      expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
        body: JSON.stringify({ enabled: false }),
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      });
    }
  });

  it('devuelve undefined para HTTP 204 sin intentar interpretar un cuerpo', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest<undefined>('/api/items/item-id', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it.each([400, 401, 403, 404, 409, 422, 429, 500, 503])('conserva status y envelope para HTTP %s', async status => {
    const responseBody = { code: `HTTP_${status}`, message: `Error HTTP ${status}`, requestId: `request-${status}` };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(responseBody, status)));

    const error = await apiRequest('/api/items').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error).toMatchObject({ status, response: responseBody, message: responseBody.message });
  });

  it('notifica expiración sólo para 401 cuando la operación lo solicita', async () => {
    const expired = vi.fn();
    window.addEventListener('checador:session-expired', expired);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ code: 'AUTH_REQUIRED', message: 'Sesión inválida.', requestId: 'auth-401' }, 401)));

    try {
      await expect(apiRequest('/api/private', { notifyAuthFailure: true })).rejects.toMatchObject({ status: 401 });
      expect(expired).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('checador:session-expired', expired);
    }
  });

  it('propaga 403 sin convertirlo en expiración de sesión', async () => {
    const expired = vi.fn();
    window.addEventListener('checador:session-expired', expired);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ code: 'FORBIDDEN', message: 'Sin permisos.', requestId: 'auth-403' }, 403)));

    try {
      await expect(apiRequest('/api/private', { notifyAuthFailure: true })).rejects.toMatchObject({ status: 403 });
      expect(expired).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('checador:session-expired', expired);
    }
  });

  it('normaliza JSON inválido o cuerpo vacío de error sin filtrar datos sensibles', async () => {
    for (const response of [
      new Response('{"password":"secret-no-debe-aparecer"', { status: 500 }),
      new Response(null, { status: 503 }),
    ]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
      const error = await apiRequest('/api/private').catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(ApiClientError);
      expect(error).toMatchObject({ status: response.status, message: 'El servidor devolvió una respuesta inesperada.', response: { code: 'UNEXPECTED_RESPONSE', requestId: 'unknown' } });
      expect(String(error)).not.toContain('secret-no-debe-aparecer');
    }
  });

  it('usa requestId de cabecera cuando el envelope de error no es válido', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"detail":"invalid"}', {
      status: 400, headers: { 'x-request-id': 'header-request' },
    })));

    await expect(apiRequest('/api/items')).rejects.toMatchObject({
      status: 400,
      response: { code: 'UNEXPECTED_RESPONSE', message: 'El servidor devolvió una respuesta inesperada.', requestId: 'header-request' },
    });
  });

  it('propaga un rechazo de fetch sin convertirlo en una respuesta exitosa', async () => {
    const networkError = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(networkError));

    await expect(apiRequest('/api/private')).rejects.toBe(networkError);
  });

  it('propaga una cancelación de fetch sin convertirla en error HTTP', async () => {
    const cancellation = new DOMException('The operation was aborted.', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cancellation));

    await expect(apiRequest('/api/private')).rejects.toBe(cancellation);
  });

  it('rechaza JSON inválido en una respuesta exitosa', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{invalid-json', { status: 200 })));

    await expect(apiRequest('/api/private')).rejects.toBeInstanceOf(SyntaxError);
  });
});
