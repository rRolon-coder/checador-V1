import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { canonicalizeJson, canonicalizeValidated } from './canonical.js';
import {
  materialFromPrivateKey,
  sha256,
  signHash,
  verifyHashSignature,
} from './crypto.js';
import {
  CRYPTO_PROTOCOL_VERSION,
  EVENT_PAYLOAD_TYPE,
  eventPayloadSchema,
  normalizeDecimal,
} from './protocol.js';
import { hashHistoricalVersion } from './version-hash.js';

const rfc8032Seed = Buffer.from(
  '9d61b19deffd5a60ba844af492ec2cc4' +
    '4449c5697b326919703bac031cae7f60',
  'hex',
);
const rfc8032PrivateKey = createPrivateKey({
  key: Buffer.concat([
    Buffer.from('302e020100300506032b657004220420', 'hex'),
    rfc8032Seed,
  ]),
  format: 'der',
  type: 'pkcs8',
});

describe('RFC 8785 y formatos del protocolo', () => {
  it('reproduce el vector de serialización de RFC 8785', () => {
    const canonical = canonicalizeJson({
      numbers: [Number('333333333.33333329'), 1e30, 4.5, 0.002, 1e-27],
      string: "€$\u000f\nA'B\"\\\\\"/",
      literals: [null, true, false],
    });
    expect(canonical).toBe(
      '{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\\u000f\\nA\'B\\"\\\\\\\\\\"/"}',
    );
  });

  it('es determinista, conserva Unicode y ordena por UTF-16', () => {
    const first = canonicalizeJson({ z: 'á😀', a: { y: 2, x: 1 } });
    const second = canonicalizeJson({ a: { x: 1, y: 2 }, z: 'á😀' });
    expect(first).toBe(second);
    expect(first).toContain('á😀');
  });

  it('rechaza números ambiguos y Unicode inválido dentro del protocolo', () => {
    expect(() =>
      canonicalizeValidated(eventPayloadSchema, basePayload({ data: { value: 1.5 } })),
    ).toThrow('número no permitido');
    expect(() => canonicalizeJson({ invalid: '\ud800' })).toThrow('Unicode');
    expect(() => canonicalizeJson({ invalid: Number.NaN })).toThrow('número');
  });

  it('normaliza decimales futuros sin exponentes ni ceros redundantes', () => {
    expect(normalizeDecimal('19.45000')).toBe('19.45');
    expect(normalizeDecimal('-0.000')).toBe('0');
    expect(() => normalizeDecimal('1e3')).toThrow();
  });
});

describe('SHA-256 y Ed25519', () => {
  it('reproduce el vector conocido SHA-256 de abc', () => {
    expect(sha256(Buffer.from('abc', 'utf8'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('reproduce el vector 1 de RFC 8032 para Ed25519', () => {
    const signature = sign(null, Buffer.alloc(0), rfc8032PrivateKey).toString('hex');
    expect(signature).toBe(
      'e5564300c360ac729086e2cc806e828a' +
        '84877f1eb8e5d974d873e06522490155' +
        '5fb8821590a33bacc61e39701cf9b46b' +
        'd25bf5f0595bbe24655141438e7a100b',
    );
  });

  it('detecta clave, payload, hash, firma e identificador alterados', () => {
    const material = materialFromPrivateKey(rfc8032PrivateKey);
    const payload = basePayload({ keyId: material.keyId });
    const canonical = canonicalizeValidated(eventPayloadSchema, payload);
    const hash = sha256(Buffer.from(canonical, 'utf8'));
    const signature = signHash(hash, material.privateKey);
    expect(verifyHashSignature(canonical, hash, signature, material.publicKey)).toBe(true);

    const other = generateKeyPairSync('ed25519');
    expect(verifyHashSignature(canonical, hash, signature, other.publicKey)).toBe(false);
    expect(verifyHashSignature(`${canonical} `, hash, signature, material.publicKey)).toBe(false);
    expect(
      verifyHashSignature(canonical, `${hash.slice(0, 63)}0`, signature, material.publicKey),
    ).toBe(false);
    const alteredSignature = `${signature.slice(0, -4)}AAAA`;
    expect(verifyHashSignature(canonical, hash, alteredSignature, material.publicKey)).toBe(false);
    const alteredKeyPayload = canonicalizeValidated(eventPayloadSchema, {
      ...payload,
      keyId: `ed25519:${'f'.repeat(64)}`,
    });
    expect(verifyHashSignature(alteredKeyPayload, hash, signature, material.publicKey)).toBe(false);
  });
});

describe('hash de versiones históricas', () => {
  it('produce un hash estable e incluye identidad y vigencia', () => {
    const input = {
      versionType: 'TEST_SETTINGS',
      versionId: '00000000-0000-4000-8000-000000000010',
      effectiveFrom: '2030-01-01',
      content: { enabled: true, limit: 5 },
    } as const;
    const first = hashHistoricalVersion(input);
    const second = hashHistoricalVersion({ ...input, content: { limit: 5, enabled: true } });
    expect(first).toEqual(second);
    expect(first.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

function basePayload(overrides: Record<string, unknown> = {}) {
  return {
    payloadType: EVENT_PAYLOAD_TYPE,
    schemaVersion: CRYPTO_PROTOCOL_VERSION,
    installationId: '00000000-0000-4000-8000-000000000001',
    sequence: '1',
    eventId: '00000000-0000-4000-8000-000000000002',
    eventType: 'TEST_EVENT',
    employeeId: null,
    recordedAt: '2030-01-01T00:00:00.000Z',
    effectiveAt: null,
    actor: { type: 'SYSTEM', userId: null },
    source: 'SYSTEM',
    previousHash: '0'.repeat(64),
    keyId: `ed25519:${'a'.repeat(64)}`,
    references: [],
    data: { message: 'prueba' },
    ...overrides,
  };
}
