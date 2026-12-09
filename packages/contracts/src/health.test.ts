import { describe, expect, it } from 'vitest';

import { healthResponseSchema } from './health.js';

describe('healthResponseSchema', () => {
  it('acepta una respuesta de salud válida', () => {
    const result = healthResponseSchema.safeParse({
      status: 'ok',
      service: 'backend',
      timestamp: '2026-01-01T00:00:00.000Z',
    });

    expect(result.success).toBe(true);
  });
});
