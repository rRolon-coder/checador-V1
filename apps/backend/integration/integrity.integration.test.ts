import { generateKeyPairSync, randomUUID } from 'node:crypto';

import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createLogger } from '../src/logger.js';
import { CheckpointScheduler } from '../src/modules/jobs/checkpoint-scheduler.js';
import { CheckpointService } from '../src/modules/integrity/checkpoint-service.js';
import {
  materialFromPrivateKey,
  verifyHashSignature,
  type SigningKeyMaterial,
} from '../src/modules/integrity/crypto.js';
import { IntegrityEventService } from '../src/modules/integrity/event-service.js';
import { SigningKeyService } from '../src/modules/integrity/key-service.js';
import { GENESIS_HASH } from '../src/modules/integrity/protocol.js';

const databaseUrl = process.env.TEST_INTEGRITY_DATABASE_URL;
const integrationDescribe = databaseUrl === undefined ? describe.skip : describe.sequential;

function newMaterial(): SigningKeyMaterial {
  return materialFromPrivateKey(generateKeyPairSync('ed25519').privateKey);
}

integrationDescribe('núcleo de integridad con PostgreSQL', () => {
  const suffix = randomUUID().slice(0, 8);
  const migrationPool = new Pool({ connectionString: databaseUrl });
  const runtimePool = new Pool({
    connectionString: databaseUrl,
    options: '-c role=checador_runtime',
  });
  const keyManagement = new SigningKeyService(migrationPool);
  let material = newMaterial();
  const provider = { getMaterial: () => Promise.resolve(material) };
  const events = new IntegrityEventService(runtimePool, provider);
  const checkpoints = new CheckpointService(runtimePool, provider);
  let installationId: string;
  let initialEventHash: string;

  const systemEvent = (name: string) => ({
    eventType: name,
    actor: { type: 'SYSTEM' as const, userId: null },
    source: 'SYSTEM' as const,
    data: { testRun: suffix },
  });

  async function nextCheckpointDate(): Promise<string> {
    const result = await runtimePool.query<{ next_date: string }>(
      `select coalesce(max(local_date) + 1, date '2000-01-01')::text as next_date
       from checkpoints`,
    );
    const value = result.rows[0]?.next_date;
    if (value === undefined) throw new Error('No checkpoint date returned');
    return value;
  }

  beforeAll(async () => {
    const database = await migrationPool.query<{ name: string }>(
      'select current_database() as name',
    );
    if (!database.rows[0]?.name.endsWith('_test')) {
      throw new Error(
        'TEST_INTEGRITY_DATABASE_URL debe apuntar a una base terminada en _test.',
      );
    }
    await migrate(drizzle(migrationPool), { migrationsFolder: './drizzle' });
    const installation = await migrationPool.query<{ id: string }>(
      'select id from installation limit 1',
    );
    if (installation.rows[0] === undefined) {
      const initialized = await keyManagement.initialize(material, 'America/Mexico_City');
      installationId = initialized.installationId;
    } else {
      installationId = installation.rows[0].id;
      await keyManagement.rotate(material, `TEST_SETUP_${suffix}`);
    }
  });

  afterAll(async () => {
    await runtimePool.end();
    await migrationPool.end();
  });

  it('crea o conserva un primer evento con genesis correcto', async () => {
    const first = await runtimePool.query<{ event_hash: string }>(
      'select event_hash from integrity_events where sequence = 1',
    );
    if (first.rows[0] === undefined) {
      const appended = await events.append(systemEvent('TEST_GENESIS'));
      expect(appended.event.payload.sequence).toBe('1');
      expect(appended.event.payload.previousHash).toBe(GENESIS_HASH);
      initialEventHash = appended.event.eventHash;
    } else {
      const stored = await runtimePool.query<{
        previous_hash: string;
        event_hash: string;
      }>(
        'select previous_hash, event_hash from integrity_events where sequence = 1',
      );
      expect(stored.rows[0]?.previous_hash).toBe(GENESIS_HASH);
      initialEventHash = stored.rows[0]!.event_hash;
    }
  });

  it('serializa inserciones concurrentes sin duplicados ni bifurcaciones', async () => {
    const before = await runtimePool.query<{ last_sequence: string }>(
      'select last_sequence::text from chain_head',
    );
    const start = BigInt(before.rows[0]!.last_sequence);
    const appended = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        events.append(systemEvent(`TEST_CONCURRENT_${index}`)),
      ),
    );
    const sequences = appended
      .map((result) => BigInt(result.event.payload.sequence))
      .sort((left, right) => (left < right ? -1 : 1));
    expect(new Set(sequences.map(String)).size).toBe(10);
    expect(sequences[0]).toBe(start + 1n);
    expect(sequences[9]).toBe(start + 10n);

    const chain = await runtimePool.query<{
      sequence: string;
      previous_hash: string;
      event_hash: string;
    }>(
      `select sequence::text, previous_hash, event_hash
       from integrity_events
       where sequence > $1 and sequence <= $2
       order by integrity_events.sequence`,
      [start.toString(), (start + 10n).toString()],
    );
    for (let index = 1; index < chain.rows.length; index += 1) {
      expect(chain.rows[index]?.previous_hash).toBe(chain.rows[index - 1]?.event_hash);
    }
  });

  it('revierte cabecera y evento cuando falla la firma', async () => {
    const before = await runtimePool.query<{ last_sequence: string; last_hash: string }>(
      'select last_sequence::text, last_hash from chain_head',
    );
    const invalidProvider = {
      getMaterial: () =>
        Promise.resolve({ ...material, privateKey: material.publicKey }),
    };
    const invalidService = new IntegrityEventService(runtimePool, invalidProvider);
    await expect(invalidService.append(systemEvent('TEST_BAD_SIGNATURE'))).rejects.toThrow();
    const after = await runtimePool.query<{ last_sequence: string; last_hash: string }>(
      'select last_sequence::text, last_hash from chain_head',
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
  });

  it('revierte ante fallo de persistencia y operación de negocio asociada', async () => {
    const existing = await events.append(systemEvent('TEST_DUPLICATE_SOURCE'));
    const before = await runtimePool.query<{ last_sequence: string; last_hash: string }>(
      'select last_sequence::text, last_hash from chain_head',
    );
    await expect(
      events.append({
        ...systemEvent('TEST_DUPLICATE_EVENT_ID'),
        eventId: existing.event.payload.eventId,
      }),
    ).rejects.toMatchObject({ code: '23505' });
    const logicalKey = `rollback-business:${suffix}`;
    await expect(
      events.append(systemEvent('TEST_BUSINESS_ROLLBACK'), async (client) => {
        await client.query(
          `insert into jobs (kind, logical_key, payload, run_at)
           values ('DAILY_CHECKPOINT', $1, $2::jsonb, now())`,
          [logicalKey, JSON.stringify({ localDate: '2099-01-01' })],
        );
        throw new Error('BUSINESS_ROLLBACK');
      }),
    ).rejects.toThrow('BUSINESS_ROLLBACK');
    const after = await runtimePool.query<{ last_sequence: string; last_hash: string }>(
      'select last_sequence::text, last_hash from chain_head',
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
    expect(
      (await runtimePool.query('select 1 from jobs where logical_key = $1', [logicalKey]))
        .rowCount,
    ).toBe(0);
  });

  it('continúa la cadena después de recrear el servicio', async () => {
    const restarted = new IntegrityEventService(runtimePool, provider);
    const result = await restarted.append(systemEvent('TEST_AFTER_RESTART'));
    const head = await runtimePool.query<{ last_hash: string }>(
      'select last_hash from chain_head',
    );
    expect(head.rows[0]?.last_hash).toBe(result.event.eventHash);
  });

  it('genera checkpoints encadenados, idempotentes y concurrentes', async () => {
    const firstDate = await nextCheckpointDate();
    const concurrent = await Promise.all([
      checkpoints.create(firstDate),
      checkpoints.create(firstDate),
    ]);
    expect(concurrent.filter((item) => item.created)).toHaveLength(1);
    expect(new Set(concurrent.map((item) => item.checkpointHash)).size).toBe(1);
    expect(concurrent[0]?.payload.previousCheckpointHash).toMatch(/^[0-9a-f]{64}$/);
    expect(
      verifyHashSignature(
        concurrent[0].canonicalPayload,
        concurrent[0].checkpointHash,
        concurrent[0].signature,
        material.publicKey,
      ),
    ).toBe(true);

    const secondDate = await nextCheckpointDate();
    const second = await checkpoints.create(secondDate);
    expect(second.payload.previousCheckpointHash).toBe(concurrent[0]?.checkpointHash);
    expect(second.payload.lastEventSequence).toMatch(/^(0|[1-9][0-9]*)$/);

    let previous = second;
    for (let index = 0; index < 10; index += 1) {
      const next = await checkpoints.create(await nextCheckpointDate());
      expect(BigInt(next.payload.checkpointSequence)).toBe(
        BigInt(previous.payload.checkpointSequence) + 1n,
      );
      expect(next.payload.previousCheckpointHash).toBe(previous.checkpointHash);
      previous = next;
    }
  });

  it('recupera jobs vencidos después de recrear el scheduler', async () => {
    const dateResult = await runtimePool.query<{ local_date: string }>(
      `select to_char(now() at time zone timezone, 'YYYY-MM-DD') as local_date
       from installation`,
    );
    const localDate = dateResult.rows[0]!.local_date;
    const logicalKey = `daily-checkpoint:recovery:${suffix}`;
    await runtimePool.query(
      `insert into jobs
        (kind, logical_key, payload, run_at, state, lease_until)
       values ('DAILY_CHECKPOINT', $1, $2::jsonb, now() - interval '1 hour',
               'RUNNING', now() - interval '1 minute')`,
      [logicalKey, JSON.stringify({ localDate })],
    );
    const restartedScheduler = new CheckpointScheduler(
      runtimePool,
      new CheckpointService(runtimePool, provider),
      createLogger('silent'),
      60_000,
    );
    expect(await restartedScheduler.runOnce()).toBe(true);
    const job = await runtimePool.query<{ state: string }>(
      'select state::text from jobs where logical_key = $1',
      [logicalKey],
    );
    expect(job.rows[0]?.state).toBe('COMPLETED');
    expect(
      (
        await runtimePool.query(
          'select 1 from checkpoints where installation_id = $1 and local_date = $2',
          [installationId, localDate],
        )
      ).rowCount,
    ).toBe(1);
  });

  it('aplica rol runtime real y defensas append-only', async () => {
    const identity = await runtimePool.query<{
      current_user: string;
      is_superuser: boolean;
      owns_events: boolean;
      table_owner: string;
    }>(
      `select current_user,
              (select rolsuper from pg_roles where rolname = current_user) as is_superuser,
              pg_has_role(current_user, c.relowner, 'USAGE') as owns_events,
              pg_get_userbyid(c.relowner) as table_owner
       from pg_class c
       where c.oid = 'integrity_events'::regclass`,
    );
    expect(identity.rows[0]).toMatchObject({
      current_user: 'checador_runtime',
      is_superuser: false,
      owns_events: false,
      table_owner: 'checador_owner',
    });
    await expect(
      runtimePool.query('update integrity_events set event_type = event_type'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      migrationPool.query('update integrity_events set event_type = event_type'),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(migrationPool.query('delete from integrity_events')).rejects.toMatchObject({
      code: '55000',
    });
    let truncateError: unknown;
    try {
      await migrationPool.query('truncate integrity_events');
    } catch (error: unknown) {
      truncateError = error;
    }
    expect(truncateError).toBeDefined();
    expect(
      typeof truncateError === 'object' &&
        truncateError !== null &&
        'code' in truncateError &&
        ['55000', '0A000'].includes(String(truncateError.code)),
    ).toBe(true);
    await expect(
      migrationPool.query('update checkpoints set local_date = local_date'),
    ).rejects.toMatchObject({ code: '55000' });
    await expect(migrationPool.query('delete from checkpoints')).rejects.toMatchObject({
      code: '55000',
    });
    await expect(migrationPool.query('truncate checkpoints')).rejects.toMatchObject({
      code: '55000',
    });
  });

  it('rota y revoca claves sin alterar firmas históricas', async () => {
    const oldMaterial = material;
    const oldEvent = await events.append(systemEvent('TEST_BEFORE_ROTATION'));
    const replacement = newMaterial();
    const rotation = await keyManagement.rotate(replacement, `ROTATION_${suffix}`);
    expect(rotation.previousKeyId).toBe(oldMaterial.keyId);
    material = replacement;
    const newEvent = await events.append(systemEvent('TEST_AFTER_ROTATION'));
    expect(newEvent.event.payload.keyId).toBe(replacement.keyId);
    expect(
      verifyHashSignature(
        oldEvent.event.canonicalPayload,
        oldEvent.event.eventHash,
        oldEvent.event.signature,
        oldMaterial.publicKey,
      ),
    ).toBe(true);
    await keyManagement.revoke(oldMaterial.keyId, `REVOKED_AFTER_ROTATION_${suffix}`);
    expect(
      verifyHashSignature(
        oldEvent.event.canonicalPayload,
        oldEvent.event.eventHash,
        oldEvent.event.signature,
        oldMaterial.publicKey,
      ),
    ).toBe(true);
    expect(initialEventHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rechaza escrituras con una clave no registrada sin mover la cabecera', async () => {
    const before = await runtimePool.query<{ last_sequence: string; last_hash: string }>(
      'select last_sequence::text, last_hash from chain_head',
    );
    const unregistered = newMaterial();
    const service = new IntegrityEventService(runtimePool, {
      getMaterial: () => Promise.resolve(unregistered),
    });
    await expect(service.append(systemEvent('TEST_UNKNOWN_KEY'))).rejects.toMatchObject({
      code: 'SIGNING_KEY_UNAVAILABLE',
    });
    const after = await runtimePool.query<{ last_sequence: string; last_hash: string }>(
      'select last_sequence::text, last_hash from chain_head',
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
  });
});
