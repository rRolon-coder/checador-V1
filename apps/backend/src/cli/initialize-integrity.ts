import 'dotenv/config';

import { z } from 'zod';

import { parseNamedArguments } from './arguments.js';
import { parseEnvironment } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { loadSigningKey } from '../modules/integrity/crypto.js';
import { SigningKeyService } from '../modules/integrity/key-service.js';
import { ApiError } from '../shared/errors.js';

const values = parseNamedArguments(process.argv.slice(2));
const input = z.object({ timezone: z.string().min(1).max(100) }).parse({
  timezone: values.get('--timezone'),
});
const environment = parseEnvironment(process.env);
const material = await loadSigningKey(environment.SIGNING_PRIVATE_KEY_PATH);
const { pool } = createDatabase(environment.DATABASE_URL);

try {
  const result = await new SigningKeyService(pool).initialize(material, input.timezone);
  console.info(
    `Integridad inicializada. Instalación: ${result.installationId}; clave: ${result.keyId}`,
  );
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
