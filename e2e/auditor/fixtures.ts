import { extractionPageSchema, extractionSchema } from '@checador/contracts';
import { Buffer } from 'node:buffer';
import type { Route } from '@playwright/test';

import { apiError, expect, jsonResponse, mockCurrentSession, sessions, test as baseTest } from '../auth/fixtures';

export { apiError, expect };
export const test = baseTest;

export const extractionId = '00000000-0000-4000-8000-000000000901';

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function makeZipFixture() {
  const name = Buffer.from('manifest.json');
  const data = Buffer.from(JSON.stringify({ source: 'E2E', records: 1 }));
  const checksum = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(checksum, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(checksum, 16);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + data.length, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}

export function makeExtractionPage() {
  return extractionPageSchema.parse({
    page: 1,
    pageSize: 20,
    total: 1,
    items: [{
      id: extractionId,
      auditorId: sessions.auditor.user.id,
      createdAt: '2030-01-15T18:00:00.000Z',
      filters: extractionSchema.parse({ report: { from: '2030-01-01', to: '2030-01-15', view: 'EFFECTIVE' } }),
      scope: { includesThirdPartyData: true },
      packageHash: 'a'.repeat(64),
      status: 'GENERATED',
    }],
  });
}

export type AuditorFixture = {
  readonly extractionBodies: readonly string[];
  failNextExtraction(error: { status: number; code: string; message: string }): void;
};

export function mockAuditor(apiMocks: Map<string, (route: Route) => Promise<void>>, options: { history?: ReturnType<typeof makeExtractionPage> } = {}): AuditorFixture {
  mockCurrentSession(apiMocks, sessions.auditor);
  const extractionBodies: string[] = [];
  let failure: { status: number; code: string; message: string } | undefined;
  apiMocks.set('GET /api/evidence/exports', route => jsonResponse(route, 200, options.history ?? makeExtractionPage()));
  apiMocks.set('POST /api/evidence/exports', async route => {
    extractionBodies.push(route.request().postData() ?? '');
    const headers = await route.request().allHeaders();
    expect(headers['x-csrf-token']).toBe(sessions.auditor.csrfToken);
    if (failure) {
      const error = failure;
      failure = undefined;
      await jsonResponse(route, error.status, apiError(error.code, error.message));
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/zip',
      headers: { 'Content-Disposition': 'attachment; filename="evidence-e2e.zip"' },
      body: makeZipFixture(),
    });
  });
  return { extractionBodies, failNextExtraction(error) { failure = error; } };
}
