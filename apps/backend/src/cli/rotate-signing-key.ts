import 'dotenv/config';

import { z } from 'zod';

import { parseNamedArguments } from './arguments.js';
import { parseEnvironment } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { loadSigningKey } from '../modules/integrity/crypto.js';
import { SigningKeyService } from '../modules/integrity/key-service.js';
import { ApiError } from '../shared/errors.js';

const values = parseNamedArguments(process.argv.slice(2));
const input = z
  .object({ privateKeyPath: z.string().min(1), reason: z.string().trim().min(1).max(500) })
  .parse({
    privateKeyPath: values.get('--private-key-path'),
    reason: values.get('--reason'),
  });
const environment = parseEnvironment(process.env);
const material = await loadSigningKey(input.privateKeyPath);
const { pool } = createDatabase(environment.DATABASE_URL);

try {
  const result = await new SigningKeyService(pool).rotate(material, input.reason);
  console.info(`Clave rotada: ${result.previousKeyId} -> ${result.keyId}`);
} catch (error: unknown) {
  if (error instanceof ApiError) {
    console.error(error.message);
    process.exitCode = 1;
  } else {
    throw error;
  }
} finally {
  await pool.end();
}
