import {
  createZoneVersionRequestSchema,
  zoneHistoryResponseSchema,
  zoneSchema,
  zoneVersionSchema,
} from '@checador/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { deactivateZone, getZone, getZoneVersions, getZonesPage, saveZone } from './zones';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

const csrf = 'a'.repeat(64);
const version = zoneVersionSchema.parse({
  id: '00000000-0000-4000-8000-000000000801', zoneId: '00000000-0000-4000-8000-000000000802', version: 1,
  name: 'Oficina central', description: 'Acceso principal', latitude: '19.432608', longitude: '-99.133209',
  radiusMeters: '75', enabled: true, effectiveFrom: '2030-01-16T06:00:00.000Z', recordedAt: '2030-01-15T18:00:00.000Z',
  actorId: null, contentHash: 'b'.repeat(64),
});
const zone = zoneSchema.parse({ id: version.zoneId, createdAt: version.recordedAt, currentVersion: version });
const input = createZoneVersionRequestSchema.parse({ name: 'Oficina central', description: 'Acceso principal', latitude: '19.432608', longitude: '-99.133209', radiusMeters: '75', enabled: true });

afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

it('consulta páginas, detalle e historial con las rutas e identificadores correctos', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [zone], page: 2, pageSize: 10, total: 11 }).mockResolvedValueOnce(zone).mockResolvedValueOnce({ items: [version] });

  await expect(getZonesPage(2)).resolves.toEqual({ items: [zone], page: 2, pageSize: 10, total: 11 });
  await expect(getZone(zone.id)).resolves.toEqual(zone);
  await expect(getZoneVersions(zone.id)).resolves.toEqual({ items: [version] });

  expect(apiRequest).toHaveBeenNthCalledWith(1, '/api/zones?page=2&pageSize=10', { notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(2, `/api/zones/${zone.id}`, { notifyAuthFailure: true });
  expect(apiRequest).toHaveBeenNthCalledWith(3, `/api/zones/${zone.id}/versions`, { notifyAuthFailure: true });
});

it('permite solicitar el tamaño de página explícito sin alterar la consulta', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ items: [], page: 1, pageSize: 100, total: 0 });
  await expect(getZonesPage(1, 100)).resolves.toMatchObject({ page: 1, pageSize: 100 });
  expect(apiRequest).toHaveBeenCalledWith('/api/zones?page=1&pageSize=100', { notifyAuthFailure: true });
});

it('crea una zona y envía CSRF sin incluir enabled en el contrato de creación', async () => {
  vi.mocked(apiRequest).mockResolvedValue(version);
  await expect(saveZone(null, input, csrf)).resolves.toEqual(version);
  expect(apiRequest).toHaveBeenCalledWith('/api/zones', {
    method: 'POST', body: { name: input.name, description: input.description, latitude: input.latitude, longitude: input.longitude, radiusMeters: input.radiusMeters },
    csrfToken: csrf, notifyAuthFailure: true,
  });
});

it('crea una nueva versión conservando enabled y el identificador de la zona', async () => {
  vi.mocked(apiRequest).mockResolvedValue(version);
  await saveZone(zone.id, input, csrf);
  expect(apiRequest).toHaveBeenCalledWith(`/api/zones/${zone.id}/versions`, { method: 'POST', body: input, csrfToken: csrf, notifyAuthFailure: true });
});

it('deshabilita una zona mediante la operación explícita y CSRF', async () => {
  const disabled = { ...version, enabled: false, version: 2 };
  vi.mocked(apiRequest).mockResolvedValue(disabled);
  await expect(deactivateZone(zone.id, csrf)).resolves.toEqual(disabled);
  expect(apiRequest).toHaveBeenCalledWith(`/api/zones/${zone.id}/deactivate`, { method: 'POST', csrfToken: csrf, notifyAuthFailure: true });
});

it('rechaza respuestas de listado e historial que no cumplen los contratos', async () => {
  vi.mocked(apiRequest).mockResolvedValueOnce({ items: [{ ...zone, id: 'not-a-uuid' }], page: 1, pageSize: 10, total: 1 }).mockResolvedValueOnce({ items: [{ ...version, radiusMeters: '0' }] });
  await expect(getZonesPage(1)).rejects.toThrow();
  await expect(getZoneVersions(zone.id)).rejects.toThrow();
});

it('propaga errores HTTP y de conexión sin convertirlos en éxitos', async () => {
  const error = new Error('fallo de conexión');
  vi.mocked(apiRequest).mockRejectedValue(error);
  await expect(getZone(zone.id)).rejects.toBe(error);
  await expect(saveZone(null, input, csrf)).rejects.toBe(error);
});

it('conserva la diferencia entre una denegación 403 y un fallo de sesión', async () => {
  const forbidden = Object.assign(new Error('No autorizado'), { status: 403, response: { code: 'FORBIDDEN' } });
  vi.mocked(apiRequest).mockRejectedValue(forbidden);
  await expect(getZonesPage(1)).rejects.toBe(forbidden);
  await expect(getZonesPage(1)).rejects.toMatchObject({ status: 403, response: { code: 'FORBIDDEN' } });
});

it('valida que la respuesta de historial tenga items y versiones completas', async () => {
  vi.mocked(apiRequest).mockResolvedValue({ items: [version] });
  const response = await getZoneVersions(zone.id);
  expect(zoneHistoryResponseSchema.parse(response).items[0]?.zoneId).toBe(zone.id);
});
