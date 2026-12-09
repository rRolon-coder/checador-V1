import 'dotenv/config';

import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { parseEnvironment } from '../config/env.js';
import { createDatabase } from './client.js';

const environment = parseEnvironment(process.env);
const { database, pool } = createDatabase(environment.DATABASE_URL);

try {
  await migrate(database, { migrationsFolder: './drizzle' });
  console.info('Migraciones aplicadas correctamente.');
} finally {
  await pool.end();
}
