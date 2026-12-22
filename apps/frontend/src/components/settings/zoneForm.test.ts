import { expect, it } from 'vitest';
import { normalizeDecimal, validateZone, zoneDraft } from './zoneForm';

const validDraft = { name: 'Oficina', description: 'Entrada', latitude: '19.432608', longitude: '-99.133209', radiusMeters: '75', enabled: true } as const;

it('crea un borrador vacío sin inventar coordenadas ni radio', () => {
  expect(zoneDraft()).toEqual({ name: '', description: '', latitude: '', longitude: '', radiusMeters: '', enabled: true });
});

it('normaliza ceros decimales sin perder una coordenada válida', () => {
  expect(normalizeDecimal(' 19.4300 ')).toBe('19.43');
  expect(normalizeDecimal('-0.000')).toBe('0');
  expect(normalizeDecimal('19.432608')).toBe('19.432608');
});

it('acepta coordenadas negativas, cero y límites exactos', () => {
  expect(validateZone({ ...validDraft, latitude: '-90', longitude: '-180', radiusMeters: '0.5' }).success).toBe(true);
  expect(validateZone({ ...validDraft, latitude: '0', longitude: '0' }).success).toBe(true);
  expect(validateZone({ ...validDraft, latitude: '90', longitude: '180' }).success).toBe(true);
});

it('conserva la precisión decimal y convierte el payload a valores normalizados', () => {
  const result = validateZone({ ...validDraft, latitude: '19.4326080', longitude: '-99.1332090', radiusMeters: '75.00' });
  expect(result.success).toBe(true);
  if (result.success) expect(result.data).toEqual({ name: 'Oficina', description: 'Entrada', latitude: '19.432608', longitude: '-99.133209', radiusMeters: '75', enabled: true });
});

it('rechaza latitudes y longitudes fuera de sus rangos contractuales', () => {
  expect(validateZone({ ...validDraft, latitude: '90.1' }).success).toBe(false);
  expect(validateZone({ ...validDraft, latitude: '-90.1' }).success).toBe(false);
  expect(validateZone({ ...validDraft, longitude: '180.1' }).success).toBe(false);
  expect(validateZone({ ...validDraft, longitude: '-180.1' }).success).toBe(false);
});

it('rechaza radios vacíos, negativos y cero porque debe ser mayor que cero', () => {
  expect(validateZone({ ...validDraft, radiusMeters: '' }).success).toBe(false);
  expect(validateZone({ ...validDraft, radiusMeters: '-1' }).success).toBe(false);
  expect(validateZone({ ...validDraft, radiusMeters: '0' }).success).toBe(false);
});

it('rechaza valores no numéricos, Infinity y NaN como coordenadas o radio', () => {
  expect(validateZone({ ...validDraft, latitude: 'NaN' }).success).toBe(false);
  expect(validateZone({ ...validDraft, longitude: 'Infinity' }).success).toBe(false);
  expect(validateZone({ ...validDraft, radiusMeters: 'abc' }).success).toBe(false);
});

it('recorta la descripción y convierte espacios vacíos en null', () => {
  const blank = validateZone({ ...validDraft, description: '   ' });
  const described = validateZone({ ...validDraft, description: '  Acceso principal  ' });
  expect(blank.success).toBe(true);
  expect(described.success).toBe(true);
  if (blank.success && described.success) {
    expect(blank.data.description).toBeNull();
    expect(described.data.description).toBe('Acceso principal');
  }
});
