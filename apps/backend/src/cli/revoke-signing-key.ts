import 'dotenv/config';

import { z } from 'zod';

import { parseNamedArguments } from './arguments.js';
import { parseEnvironment } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { SigningKeyService } from '../modules/integrity/key-service.js';
import { keyIdSchema } from '../modules/integrity/protocol.js';
import { ApiError } from '../shared/errors.js';

const values = parseNamedArguments(process.argv.slice(2));
const input = z
  .object({ keyId: keyIdSchema, reason: z.string().trim().min(1).max(500) })
  .parse({ keyId: values.get('--key-id'), reason: values.get('--reason') });
const environment = parseEnvironment(process.env);
const { pool } = createDatabase(environment.DATABASE_URL);

try {
  await new SigningKeyService(pool).revoke(input.keyId, input.reason);
  console.info(`Clave revocada: ${input.keyId}`);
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
