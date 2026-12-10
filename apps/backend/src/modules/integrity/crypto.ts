import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  timingSafeEqual,
  verify,
  type KeyObject,
} from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

import { hashSchema, keyIdSchema } from './protocol.js';

export interface SigningKeyMaterial {
  keyId: string;
  fingerprint: string;
  privateKey: KeyObject;
  publicKey: KeyObject;
  publicKeyPem: string;
}

function assertEd25519(key: KeyObject, label: string): void {
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error(`${label} debe ser una clave Ed25519.`);
  }
}

export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function fingerprintPublicKey(publicKey: KeyObject): string {
  assertEd25519(publicKey, 'La clave pública');
  const der = publicKey.export({ format: 'der', type: 'spki' });
  return hashSchema.parse(sha256(der));
}

export function materialFromPrivateKey(privateKey: KeyObject): SigningKeyMaterial {
  assertEd25519(privateKey, 'La clave privada');
  const publicKey = createPublicKey(privateKey);
  const fingerprint = fingerprintPublicKey(publicKey);
  const keyId = keyIdSchema.parse(`ed25519:${fingerprint}`);
  const publicKeyPem = publicKey.export({ format: 'pem', type: 'spki' }).toString();
  return { keyId, fingerprint, privateKey, publicKey, publicKeyPem };
}

export async function loadSigningKey(privateKeyPath: string): Promise<SigningKeyMaterial> {
  const pem = await readFile(privateKeyPath, { encoding: 'utf8' });
  return materialFromPrivateKey(createPrivateKey(pem));
}

export async function generateSigningKeyFiles(
  privateKeyPath: string,
  publicKeyPath: string,
): Promise<{ keyId: string; fingerprint: string }> {
  const pair = generateKeyPairSync('ed25519');
  const material = materialFromPrivateKey(pair.privateKey);
  const privatePem = pair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
  await writeFile(privateKeyPath, privatePem, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  try {
    await writeFile(publicKeyPath, material.publicKeyPem, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o644,
    });
  } catch (error: unknown) {
    throw new Error('La clave privada fue creada, pero no se pudo crear la clave pública.', {
      cause: error,
    });
  }
  return { keyId: material.keyId, fingerprint: material.fingerprint };
}

export function signHash(hash: string, privateKey: KeyObject): string {
  const digest = Buffer.from(hashSchema.parse(hash), 'hex');
  return sign(null, digest, privateKey).toString('base64');
}

export function verifyHashSignature(
  canonicalPayload: string,
  expectedHash: string,
  signature: string,
  publicKey: KeyObject | string,
): boolean {
  try {
    const actualHash = Buffer.from(sha256(Buffer.from(canonicalPayload, 'utf8')), 'hex');
    const expected = Buffer.from(hashSchema.parse(expectedHash), 'hex');
    if (!timingSafeEqual(actualHash, expected)) return false;
    const key = typeof publicKey === 'string' ? createPublicKey(publicKey) : publicKey;
    assertEd25519(key, 'La clave pública');
    return verify(null, actualHash, key, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

export class FileSigningKeyProvider {
  private materialPromise?: Promise<SigningKeyMaterial>;

  constructor(private readonly privateKeyPath: string) {}

  getMaterial(): Promise<SigningKeyMaterial> {
    this.materialPromise ??= loadSigningKey(this.privateKeyPath);
    return this.materialPromise;
  }
}
