import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { ApiError } from '../../shared/errors.js';
import { canonicalizeValidated } from './canonical.js';
import {
  sha256,
  signHash,
  type FileSigningKeyProvider,
} from './crypto.js';
import { assertActiveSigningKey } from './key-service.js';
import {
  CHECKPOINT_PAYLOAD_TYPE,
  CRYPTO_PROTOCOL_VERSION,
  GENESIS_HASH,
  checkpointPayloadSchema,
  formatInstant,
  localDateSchema,
  type CheckpointPayload,
} from './protocol.js';

interface ChainHeadRow extends QueryResultRow {
  installation_id: string;
  last_sequence: string;
  last_hash: string;
}

interface CheckpointRow extends QueryResultRow {
  sequence: string;
  checkpoint_hash: string;
  signature: string;
  canonical_payload: string;
}

export interface SignedCheckpoint {
  payload: CheckpointPayload;
  canonicalPayload: string;
  checkpointHash: string;
  signature: string;
  created: boolean;
}

function mapStoredCheckpoint(row: CheckpointRow): SignedCheckpoint {
  return {
    payload: checkpointPayloadSchema.parse(JSON.parse(row.canonical_payload)),
    canonicalPayload: row.canonical_payload,
    checkpointHash: row.checkpoint_hash,
    signature: row.signature,
    created: false,
  };
}

export class CheckpointService {
  constructor(
    private readonly pool: Pool,
    private readonly keyProvider: Pick<FileSigningKeyProvider, 'getMaterial'>,
  ) {}

  async create(localDate: string): Promise<SignedCheckpoint> {
    const validLocalDate = localDateSchema.parse(localDate);
    const material = await this.keyProvider.getMaterial();
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const checkpoint = await this.createInTransaction(
        client,
        validLocalDate,
        material,
      );
      await client.query('commit');
      return checkpoint;
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  private async createInTransaction(
    client: PoolClient,
    localDate: string,
    material: Awaited<ReturnType<FileSigningKeyProvider['getMaterial']>>,
  ): Promise<SignedCheckpoint> {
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
    const existing = await client.query<CheckpointRow>(
      `select sequence::text, checkpoint_hash, signature, canonical_payload
       from checkpoints
       where installation_id = $1 and local_date = $2`,
      [head.installation_id, localDate],
    );
    if (existing.rows[0] !== undefined) return mapStoredCheckpoint(existing.rows[0]);

    const clock = await client.query<{ generated_at: Date }>(
      'select clock_timestamp()::timestamptz(3) as generated_at',
    );
    const generatedAt = clock.rows[0]?.generated_at;
    if (generatedAt === undefined) throw new Error('Database clock unavailable');
    await assertActiveSigningKey(client, material, generatedAt);

    const previous = await client.query<{
      sequence: string;
      checkpoint_hash: string;
    }>(
      `select sequence::text, checkpoint_hash
       from checkpoints
       where installation_id = $1
       order by checkpoints.sequence desc
       limit 1`,
      [head.installation_id],
    );
    const previousRow = previous.rows[0];
    const checkpointSequence = BigInt(previousRow?.sequence ?? '0') + 1n;
    const payload = checkpointPayloadSchema.parse({
      payloadType: CHECKPOINT_PAYLOAD_TYPE,
      protocolVersion: CRYPTO_PROTOCOL_VERSION,
      installationId: head.installation_id,
      checkpointSequence: checkpointSequence.toString(),
      localDate,
      generatedAt: formatInstant(generatedAt),
      lastEventSequence: head.last_sequence,
      lastEventHash: head.last_hash,
      previousCheckpointHash: previousRow?.checkpoint_hash ?? GENESIS_HASH,
      keyId: material.keyId,
    });
    const canonicalPayload = canonicalizeValidated(checkpointPayloadSchema, payload);
    const checkpointHash = sha256(Buffer.from(canonicalPayload, 'utf8'));
    const signature = signHash(checkpointHash, material.privateKey);
    await client.query(
      `insert into checkpoints
        (sequence, installation_id, local_date, generated_at,
         last_event_sequence, last_event_hash, previous_checkpoint_hash,
         checkpoint_hash, key_id, signature, canonical_payload)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        payload.checkpointSequence,
        payload.installationId,
        payload.localDate,
        payload.generatedAt,
        payload.lastEventSequence,
        payload.lastEventHash,
        payload.previousCheckpointHash,
        checkpointHash,
        payload.keyId,
        signature,
        canonicalPayload,
      ],
    );
    return {
      payload,
      canonicalPayload,
      checkpointHash,
      signature,
      created: true,
    };
  }
}
