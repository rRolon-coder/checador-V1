import 'dotenv/config';

import { defineConfig } from 'drizzle-kit';
import { z } from 'zod';

// Schema generation is offline; the placeholder only satisfies Drizzle Kit when
// a local .env has not been created yet. Runtime migrations still require DATABASE_URL.
const databaseUrl = z
  .string()
  .url()
  .default('postgresql://offline:offline@127.0.0.1:5432/checador')
  .parse(process.env.DATABASE_URL);

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: databaseUrl },
  strict: true,
  verbose: true,
});
