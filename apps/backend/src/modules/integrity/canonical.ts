import canonicalize from 'canonicalize';
import type { z } from 'zod';

function hasUnpairedSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (index + 1 >= value.length) return true;
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function assertIJson(value: unknown, path = '$', protocolNumbers = false): void {
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'string') {
    if (hasUnpairedSurrogate(value)) {
      throw new Error(`${path} contiene un sustituto Unicode no emparejado.`);
    }
    return;
  }
  if (typeof value === 'number') {
    if (
      !Number.isFinite(value) ||
      (protocolNumbers && (!Number.isSafeInteger(value) || Object.is(value, -0)))
    ) {
      throw new Error(`${path} contiene un número no permitido por el protocolo.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertIJson(item, `${path}[${index}]`, protocolNumbers),
    );
    return;
  }
  if (typeof value === 'object') {
    if (Object.getPrototypeOf(value) !== Object.prototype) {
      throw new Error(`${path} debe ser un objeto JSON simple.`);
    }
    for (const [key, item] of Object.entries(value)) {
      if (hasUnpairedSurrogate(key)) {
        throw new Error(`${path} contiene una propiedad Unicode inválida.`);
      }
      assertIJson(item, `${path}.${key}`, protocolNumbers);
    }
    return;
  }
  throw new Error(`${path} contiene un valor incompatible con JSON canónico.`);
}

export function canonicalizeValidated<T>(schema: z.ZodType<T>, value: unknown): string {
  const parsed = schema.parse(value);
  assertIJson(parsed, '$', true);
  const result = canonicalize(parsed);
  if (result === undefined) throw new Error('No fue posible serializar el payload con JCS.');
  return result;
}

export function canonicalizeJson(value: unknown): string {
  assertIJson(value);
  const result = canonicalize(value);
  if (result === undefined) throw new Error('No fue posible serializar el valor con JCS.');
  return result;
}
