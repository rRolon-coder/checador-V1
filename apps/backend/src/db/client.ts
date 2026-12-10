import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export function createDatabase(databaseUrl: string, runtimeRole?: string) {
  const pool = new Pool({
    connectionString: databaseUrl,
    ...(runtimeRole === undefined ? {} : { options: `-c role=${runtimeRole}` }),
  });
  const database = drizzle(pool);

  return { database, pool };
}
