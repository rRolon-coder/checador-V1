import { Temporal } from '@js-temporal/polyfill';
import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { ApiError } from '../../shared/errors.js';
import type { SigningKeyMaterial } from './crypto.js';
import { GENESIS_HASH } from './protocol.js';

const KEY_MANAGEMENT_LOCK = 4_100_200_400;

interface ActiveKeyRow extends QueryResultRow {
  key_id: string;
  public_key: string;
  fingerprint: string;
  valid_from: Date;
}

export function validateTimeZone(timezone: string): string {
  try {
    Temporal.Now.instant().toZonedDateTimeISO(timezone);
    return timezone;
  } catch {
    throw new ApiError(400, 'INVALID_TIMEZONE', 'La zona horaria IANA no es válida.');
  }
}

export async function assertActiveSigningKey(
  client: PoolClient,
  material: SigningKeyMaterial,
  at: Date,
): Promise<void> {
  const result = await client.query<ActiveKeyRow>(
    `select sk.key_id, sk.public_key, sk.fingerprint, sk.valid_from
     from signing_keys sk
     join lateral (
       select lifecycle.action
       from signing_key_lifecycle_events lifecycle
       where lifecycle.key_id = sk.key_id
       order by lifecycle.sequence desc
       limit 1
     ) latest on latest.action = 'ACTIVATE'
     where sk.key_id = $1
       and sk.fingerprint = $2
       and sk.valid_from <= $3`,
    [material.keyId, material.fingerprint, at],
  );
  const key = result.rows[0];
  if (key === undefined || key.public_key !== material.publicKeyPem) {
    throw new ApiError(
      503,
      'SIGNING_KEY_UNAVAILABLE',
      'No existe una clave activa válida para firmar evidencia.',
    );
  }
}

async function lockChainHead(client: PoolClient): Promise<string> {
  const result = await client.query<{ installation_id: string }>(
    `select installation_id
     from chain_head
     for update`,
  );
  const installationId = result.rows[0]?.installation_id;
  if (installationId === undefined) {
    throw new ApiError(
      409,
      'INTEGRITY_NOT_INITIALIZED',
      'El núcleo de integridad todavía no está inicializado.',
    );
  }
  return installationId;
}

async function insertKey(
  client: PoolClient,
  material: SigningKeyMaterial,
  recordedAt: Date,
): Promise<void> {
  await client.query(
    `insert into signing_keys
       (key_id, public_key, fingerprint, valid_from, created_at)
     values ($1, $2, $3, $4, $4)`,
    [material.keyId, material.publicKeyPem, material.fingerprint, recordedAt],
  );
}

async function recordLifecycle(
  client: PoolClient,
  keyId: string,
  action: 'ACTIVATE' | 'RETIRE' | 'REVOKE',
  recordedAt: Date,
  reason: string | null,
  actorRef: string,
): Promise<void> {
  await client.query(
    `insert into signing_key_lifecycle_events
       (key_id, action, recorded_at, reason, actor_ref)
     values ($1, $2, $3, $4, $5)`,
    [keyId, action, recordedAt, reason, actorRef],
  );
}

export class SigningKeyService {
  constructor(private readonly pool: Pool) {}

  async initialize(
    material: SigningKeyMaterial,
    timezone: string,
    actorRef = 'CLI_INITIALIZATION',
  ): Promise<{ installationId: string; keyId: string }> {
    const validTimezone = validateTimeZone(timezone);
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock($1)', [KEY_MANAGEMENT_LOCK]);
      const existing = await client.query('select 1 from installation limit 1');
      if (existing.rowCount !== 0) {
        throw new ApiError(
          409,
          'INTEGRITY_ALREADY_INITIALIZED',
          'El núcleo de integridad ya fue inicializado.',
        );
      }
      const clock = await client.query<{ recorded_at: Date }>(
        'select clock_timestamp()::timestamptz(3) as recorded_at',
      );
      const recordedAt = clock.rows[0]?.recorded_at;
      if (recordedAt === undefined) throw new Error('Database clock unavailable');
      const installation = await client.query<{ id: string }>(
        `insert into installation (timezone, created_at)
         values ($1, $2)
         returning id`,
        [validTimezone, recordedAt],
      );
      const installationId = installation.rows[0]?.id;
      if (installationId === undefined) throw new Error('Installation insert returned no id');
      await insertKey(client, material, recordedAt);
      await recordLifecycle(
        client,
        material.keyId,
        'ACTIVATE',
        recordedAt,
        'INITIAL_KEY',
        actorRef,
      );
      await client.query(
        `insert into chain_head (installation_id, last_sequence, last_hash)
         values ($1, 0, $2)`,
        [installationId, GENESIS_HASH],
      );
      await client.query('commit');
      return { installationId, keyId: material.keyId };
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async rotate(
    material: SigningKeyMaterial,
    reason: string,
    actorRef = 'CLI_ROTATION',
  ): Promise<{ previousKeyId: string; keyId: string }> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await lockChainHead(client);
      const active = await client.query<{ key_id: string }>(
        `select sk.key_id
         from signing_keys sk
         join lateral (
           select lifecycle.action
           from signing_key_lifecycle_events lifecycle
           where lifecycle.key_id = sk.key_id
           order by lifecycle.sequence desc
           limit 1
         ) latest on latest.action = 'ACTIVATE'
         order by sk.valid_from desc
         for update of sk`,
      );
      if (active.rows.length !== 1 || active.rows[0] === undefined) {
        throw new ApiError(
          409,
          'ACTIVE_KEY_STATE_INVALID',
          'Debe existir exactamente una clave activa para rotarla.',
        );
      }
      const previousKeyId = active.rows[0].key_id;
      if (previousKeyId === material.keyId) {
        throw new ApiError(409, 'KEY_ALREADY_ACTIVE', 'La nueva clave ya está activa.');
      }
      const clock = await client.query<{ recorded_at: Date }>(
        'select clock_timestamp()::timestamptz(3) as recorded_at',
      );
      const recordedAt = clock.rows[0]?.recorded_at;
      if (recordedAt === undefined) throw new Error('Database clock unavailable');
      await insertKey(client, material, recordedAt);
      await recordLifecycle(client, previousKeyId, 'RETIRE', recordedAt, reason, actorRef);
      await recordLifecycle(client, material.keyId, 'ACTIVATE', recordedAt, reason, actorRef);
      await client.query('commit');
      return { previousKeyId, keyId: material.keyId };
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async revoke(keyId: string, reason: string, actorRef = 'CLI_REVOCATION'): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await lockChainHead(client);
      const key = await client.query('select 1 from signing_keys where key_id = $1', [keyId]);
      if (key.rowCount === 0) {
        throw new ApiError(404, 'SIGNING_KEY_NOT_FOUND', 'La clave pública no existe.');
      }
      const latest = await client.query<{ action: string }>(
        `select action::text
         from signing_key_lifecycle_events
         where key_id = $1
         order by sequence desc
         limit 1`,
        [keyId],
      );
      if (latest.rows[0]?.action === 'REVOKE') {
        throw new ApiError(409, 'KEY_ALREADY_REVOKED', 'La clave ya fue revocada.');
      }
      const clock = await client.query<{ recorded_at: Date }>(
        'select clock_timestamp()::timestamptz(3) as recorded_at',
      );
      const recordedAt = clock.rows[0]?.recorded_at;
      if (recordedAt === undefined) throw new Error('Database clock unavailable');
      await recordLifecycle(client, keyId, 'REVOKE', recordedAt, reason, actorRef);
      await client.query('commit');
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }
}
