import { afterEach, expect, it, vi } from 'vitest';
import { extractEvidence, extractionForDates } from './evidence';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it('usa el contrato para fechas opcionales, orden y límite inclusivo', () => {
  expect(extractionForDates('', '')).toEqual({});
  expect(extractionForDates('2026-12-01', '2026-12-15')).toEqual({ report: { from: '2026-12-01', to: '2026-12-15', view: 'EFFECTIVE' } });
  expect(() => extractionForDates('2026-12-15', '2026-12-01')).toThrow();
  expect(() => extractionForDates('2026-01-01', '2028-01-01')).toThrow();
  expect(() => extractionForDates('', '2026-12-15')).toThrow();
  expect(() => extractionForDates('2026-12-15', '')).toThrow();
});
it('descarga los bytes intactos con el nombre del servidor, sesión y CSRF', async () => {
  vi.useFakeTimers();
  const blob = new Blob(['test-only-zip-bytes'], { type: 'application/zip' });
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, headers: new Headers({ 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="evidencia-prueba.zip"' }), blob: () => Promise.resolve(blob) });
  vi.stubGlobal('fetch', fetchMock);
  const create = vi.fn().mockReturnValue('blob:test'); const revoke = vi.fn();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.download).toBe('evidencia-prueba.zip'); expect(this.href).toBe('blob:test');
  });
  await extractEvidence({}, 'test-csrf', vi.fn());
  expect(fetchMock).toHaveBeenCalledWith('/api/evidence/exports', expect.objectContaining({ method: 'POST', credentials: 'same-origin', body: '{}', headers: { Accept: 'application/zip', 'Content-Type': 'application/json', 'x-csrf-token': 'test-csrf' } }));
  expect(create).toHaveBeenCalledWith(blob); expect(click).toHaveBeenCalledOnce();
  vi.runAllTimers(); expect(revoke).toHaveBeenCalledWith('blob:test');
});
it.each([401, 403, 500])('propaga error %s sin descargar y expira sesión sólo con 401', async status => {
  const expired = vi.fn(); window.addEventListener('checador:session-expired', expired);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 'TEST_ERROR', message: 'Error de prueba', requestId: 'test' }), { status, headers: { 'content-type': 'application/json' } })));
  try {
    await expect(extractEvidence({}, 'csrf', vi.fn())).rejects.toMatchObject({ status, message: 'Error de prueba' });
    expect(expired).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  } finally { window.removeEventListener('checador:session-expired', expired); }
});
it('rechaza respuestas no ZIP', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { headers: { 'content-type': 'application/json' } })));
  await expect(extractEvidence({}, 'csrf', vi.fn())).rejects.toThrow('no devolvió un archivo ZIP');
});
