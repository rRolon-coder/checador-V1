import 'dotenv/config';

import { defineConfig } from 'drizzle-kit';
import { z } from 'zod';

const databaseUrl = z.string().url().parse(process.env.DATABASE_URL);

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: databaseUrl },
  strict: true,
  verbose: true,
});
