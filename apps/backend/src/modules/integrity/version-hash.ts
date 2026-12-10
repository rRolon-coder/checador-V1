import { z } from 'zod';

import { canonicalizeValidated } from './canonical.js';
import { sha256 } from './crypto.js';
import {
  CRYPTO_PROTOCOL_VERSION,
  hashSchema,
  lowercaseUuidSchema,
} from './protocol.js';

const historicalVersionPayloadSchema = z
  .object({
    payloadType: z.literal('HISTORICAL_VERSION_V1'),
    schemaVersion: z.literal(CRYPTO_PROTOCOL_VERSION),
    versionType: z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/),
    versionId: lowercaseUuidSchema,
    effectiveFrom: z.string().min(1).max(40),
    content: z.json(),
  })
  .strict();

export interface HistoricalVersionInput {
  versionType: string;
  versionId: string;
  effectiveFrom: string;
  content: z.infer<typeof historicalVersionPayloadSchema>['content'];
}

export function hashHistoricalVersion(input: HistoricalVersionInput): {
  canonicalContent: string;
  contentHash: string;
} {
  const canonicalContent = canonicalizeValidated(historicalVersionPayloadSchema, {
    payloadType: 'HISTORICAL_VERSION_V1',
    schemaVersion: CRYPTO_PROTOCOL_VERSION,
    ...input,
  });
  return {
    canonicalContent,
    contentHash: hashSchema.parse(sha256(Buffer.from(canonicalContent, 'utf8'))),
  };
}
