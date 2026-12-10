import type { Pool } from 'pg';

import type { FileSigningKeyProvider } from './crypto.js';
import { assertActiveSigningKey } from './key-service.js';

export class IntegrityHealthCheck {
  constructor(
    private readonly pool: Pool,
    private readonly keyProvider: Pick<FileSigningKeyProvider, 'getMaterial'>,
  ) {}

  async assertReady(): Promise<void> {
    const material = await this.keyProvider.getMaterial();
    const client = await this.pool.connect();
    try {
      const head = await client.query('select 1 from chain_head limit 1');
      if (head.rowCount !== 1) throw new Error('Integrity is not initialized');
      const clock = await client.query<{ checked_at: Date }>(
        'select clock_timestamp()::timestamptz(3) as checked_at',
      );
      const checkedAt = clock.rows[0]?.checked_at;
      if (checkedAt === undefined) throw new Error('Database clock unavailable');
      await assertActiveSigningKey(client, material, checkedAt);
    } finally {
      client.release();
    }
  }
}
