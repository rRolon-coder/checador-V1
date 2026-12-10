import { z } from 'zod';

export const CRYPTO_PROTOCOL_VERSION = '1' as const;
export const EVENT_PAYLOAD_TYPE = 'INTEGRITY_EVENT_V1' as const;
export const CHECKPOINT_PAYLOAD_TYPE = 'CHECKPOINT_V1' as const;
export const GENESIS_HASH = '0'.repeat(64);

export const lowercaseUuidSchema = z.uuid().refine(
  (value) => value === value.toLowerCase(),
  'El UUID debe estar en minúsculas.',
);

export const sequenceSchema = z
  .string()
  .regex(/^(0|[1-9][0-9]*)$/, 'La secuencia debe ser una cadena decimal canónica.');

export const positiveSequenceSchema = sequenceSchema.refine(
  (value) => BigInt(value) > 0n,
  'La secuencia debe ser positiva.',
);

export const hashSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const keyIdSchema = z.string().regex(/^ed25519:[0-9a-f]{64}$/);
export const instantSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  .refine((value) => new Date(value).toISOString() === value, 'Instante UTC inválido.');
export const localDateSchema = z.iso.date();
export const eventTypeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/);

export const normalizedDecimalSchema = z
  .string()
  .regex(/^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/)
  .refine(
    (value) => !value.endsWith('0') || !value.includes('.'),
    'El decimal no debe contener ceros fraccionarios finales.',
  )
  .refine((value) => value !== '-0', 'El cero negativo no es canónico.');

export const integrityReferenceSchema = z
  .object({
    type: z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/),
    id: z.string().min(1).max(180),
    hash: hashSchema.nullable(),
  })
  .strict();

const systemActorSchema = z
  .object({ type: z.literal('SYSTEM'), userId: z.null() })
  .strict();
const userActorSchema = z
  .object({ type: z.literal('USER'), userId: lowercaseUuidSchema })
  .strict();

export const integrityActorSchema = z.discriminatedUnion('type', [
  systemActorSchema,
  userActorSchema,
]);

export const integritySourceSchema = z.enum([
  'SYSTEM',
  'ADMIN',
  'EMPLOYEE',
  'WHATSAPP',
  'JOB',
]);

export const eventPayloadSchema = z
  .object({
    payloadType: z.literal(EVENT_PAYLOAD_TYPE),
    schemaVersion: z.literal(CRYPTO_PROTOCOL_VERSION),
    installationId: lowercaseUuidSchema,
    sequence: positiveSequenceSchema,
    eventId: lowercaseUuidSchema,
    eventType: eventTypeSchema,
    employeeId: lowercaseUuidSchema.nullable(),
    recordedAt: instantSchema,
    effectiveAt: instantSchema.nullable(),
    actor: integrityActorSchema,
    source: integritySourceSchema,
    previousHash: hashSchema,
    keyId: keyIdSchema,
    references: z.array(integrityReferenceSchema).max(100),
    data: z.json(),
  })
  .strict();

export const checkpointPayloadSchema = z
  .object({
    payloadType: z.literal(CHECKPOINT_PAYLOAD_TYPE),
    protocolVersion: z.literal(CRYPTO_PROTOCOL_VERSION),
    installationId: lowercaseUuidSchema,
    checkpointSequence: positiveSequenceSchema,
    localDate: localDateSchema,
    generatedAt: instantSchema,
    lastEventSequence: sequenceSchema,
    lastEventHash: hashSchema,
    previousCheckpointHash: hashSchema,
    keyId: keyIdSchema,
  })
  .strict();

export type EventPayload = z.infer<typeof eventPayloadSchema>;
export type CheckpointPayload = z.infer<typeof checkpointPayloadSchema>;
export type IntegrityActor = z.infer<typeof integrityActorSchema>;
export type IntegritySource = z.infer<typeof integritySourceSchema>;
export type IntegrityReference = z.infer<typeof integrityReferenceSchema>;

export function formatInstant(value: Date): string {
  return instantSchema.parse(value.toISOString());
}

export function normalizeDecimal(value: string): string {
  const match = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?$/.exec(value);
  if (match === null) throw new Error('Decimal inválido.');
  const sign = match[1] ?? '';
  const integer = match[2] ?? '0';
  const fraction = (match[3] ?? '').replace(/0+$/, '');
  const normalized = `${sign}${integer}${fraction === '' ? '' : `.${fraction}`}`;
  return normalized === '-0' ? '0' : normalizedDecimalSchema.parse(normalized);
}
