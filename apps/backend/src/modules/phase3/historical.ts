import type { Pool, PoolClient } from 'pg';

import { hashHistoricalVersion, type HistoricalVersionInput } from '../integrity/version-hash.js';

export type DatabaseConnection = Pool | PoolClient;

export function prepareHistoricalVersion(
  versionType: string,
  versionId: string,
  effectiveFrom: string,
  content: HistoricalVersionInput['content'],
) {
  const hashed = hashHistoricalVersion({ versionType, versionId, effectiveFrom, content });
  return { id: versionId, effectiveFrom, content, ...hashed };
}

export function isPgError(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

export async function getInstallationTimezone(database: DatabaseConnection): Promise<string> {
  const result = await database.query<{ timezone: string }>('select timezone from installation limit 1');
  const timezone = result.rows[0]?.timezone;
  if (timezone === undefined) throw new Error('Installation is not initialized');
  return timezone;
}

export function formatLocalDate(value:string|Date|null):string|null{
  if(value===null)return null;
  return value instanceof Date?value.toISOString().slice(0,10):value;
}
