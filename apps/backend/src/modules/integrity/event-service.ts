import { randomUUID } from 'node:crypto';

import type { Pool, PoolClient } from 'pg';

import { ApiError } from '../../shared/errors.js';
import { canonicalizeValidated } from './canonical.js';
import {
  sha256,
  signHash,
  type FileSigningKeyProvider,
  type SigningKeyMaterial,
} from './crypto.js';
import { assertActiveSigningKey } from './key-service.js';
import {
  CRYPTO_PROTOCOL_VERSION,
  EVENT_PAYLOAD_TYPE,
  eventPayloadSchema,
  formatInstant,
  type EventPayload,
  type IntegrityActor,
  type IntegrityReference,
  type IntegritySource,
} from './protocol.js';

interface ChainHeadRow {
  installation_id: string;
  last_sequence: string;
  last_hash: string;
}

export interface AppendEventInput {
  eventId?: string;
  eventType: string;
  employeeId?: string | null;
  effectiveAt?: Date | null;
  actor: IntegrityActor;
  source: IntegritySource;
  references?: IntegrityReference[];
  data: unknown;
}

export interface SignedEvent {
  payload: EventPayload;
  canonicalPayload: string;
  eventHash: string;
  signature: string;
}

export type BusinessOperation<T> = (
  client: PoolClient,
  event: SignedEvent,
) => Promise<T>;

export class IntegrityEventService {
  constructor(
    private readonly pool: Pool,
    private readonly keyProvider: Pick<FileSigningKeyProvider, 'getMaterial'>,
  ) {}

  async append<T = undefined>(
    input: AppendEventInput,
    businessOperation?: BusinessOperation<T>,
  ): Promise<{ event: SignedEvent; result: T | undefined }> {
    const material = await this.keyProvider.getMaterial();
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const event = await this.appendInTransaction(client, input, material);
      const result = await businessOperation?.(client, event);
      await client.query('commit');
      return { event, result };
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async appendInTransaction(
    client: PoolClient,
    input: AppendEventInput,
    preparedMaterial?: SigningKeyMaterial,
  ): Promise<SignedEvent> {
    const material = preparedMaterial ?? (await this.keyProvider.getMaterial());
    const headResult = await client.query<ChainHeadRow>(
      `select installation_id, last_sequence::text, last_hash
       from chain_head
       for update`,
    );
    const head = headResult.rows[0];
    if (head === undefined) {
      throw new ApiError(
        409,
        'INTEGRITY_NOT_INITIALIZED',
        'El núcleo de integridad todavía no está inicializado.',
      );
    }
    const clock = await client.query<{ recorded_at: Date }>(
      'select clock_timestamp()::timestamptz(3) as recorded_at',
    );
    const recordedAt = clock.rows[0]?.recorded_at;
    if (recordedAt === undefined) throw new Error('Database clock unavailable');
    await assertActiveSigningKey(client, material, recordedAt);

    const sequence = BigInt(head.last_sequence) + 1n;
    const payload = eventPayloadSchema.parse({
      payloadType: EVENT_PAYLOAD_TYPE,
      schemaVersion: CRYPTO_PROTOCOL_VERSION,
      installationId: head.installation_id,
      sequence: sequence.toString(),
      eventId: input.eventId ?? randomUUID(),
      eventType: input.eventType,
      employeeId: input.employeeId ?? null,
      recordedAt: formatInstant(recordedAt),
      effectiveAt: input.effectiveAt === undefined || input.effectiveAt === null
        ? null
        : formatInstant(input.effectiveAt),
      actor: input.actor,
      source: input.source,
      previousHash: head.last_hash,
      keyId: material.keyId,
      references: input.references ?? [],
      data: input.data,
    });
    const canonicalPayload = canonicalizeValidated(eventPayloadSchema, payload);
    const eventHash = sha256(Buffer.from(canonicalPayload, 'utf8'));
    const signature = signHash(eventHash, material.privateKey);
    const event: SignedEvent = { payload, canonicalPayload, eventHash, signature };

    await client.query(
      `insert into integrity_events
        (sequence, event_id, installation_id, event_type, employee_id,
         recorded_at, effective_at, actor_type, actor_user_id, source, key_id,
         previous_hash, event_hash, signature, canonical_payload)
       values
        ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        payload.sequence,
        payload.eventId,
        payload.installationId,
        payload.eventType,
        payload.employeeId,
        payload.recordedAt,
        payload.effectiveAt,
        payload.actor.type,
        payload.actor.userId,
        payload.source,
        payload.keyId,
        payload.previousHash,
        eventHash,
        signature,
        canonicalPayload,
      ],
    );
    await client.query(
      `update chain_head
       set last_sequence = $2, last_hash = $3
       where installation_id = $1`,
      [payload.installationId, payload.sequence, eventHash],
    );
    return event;
  }
}
