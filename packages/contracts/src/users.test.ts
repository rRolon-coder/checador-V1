import { describe, expect, it } from 'vitest';

import { rolesSchema } from './users.js';

describe('rolesSchema', () => {
  it('permite ADMIN junto con EMPLOYEE', () => {
    expect(rolesSchema.safeParse(['ADMIN', 'EMPLOYEE']).success).toBe(true);
  });

  it('permite AUDITOR como rol exclusivo', () => {
    expect(rolesSchema.safeParse(['AUDITOR']).success).toBe(true);
  });

  it('rechaza AUDITOR combinado y roles duplicados', () => {
    expect(rolesSchema.safeParse(['AUDITOR', 'ADMIN']).success).toBe(false);
    expect(rolesSchema.safeParse(['ADMIN', 'ADMIN']).success).toBe(false);
  });
});
