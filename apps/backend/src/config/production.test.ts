import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseEnvironment } from './env.js';

const secret = () => randomBytes(32).toString('hex');
const config = {
  NODE_ENV: 'production', TRUST_PROXY_HOPS: '1',
  DATABASE_URL: `postgresql://checador_http:${secret()}@postgres/checador`,
  SESSION_SECRET: secret(), SIGNING_PRIVATE_KEY_PATH: '/run/signing.pem',
};
it('limita proxy, secretos y privilegios de producción', () => {
  expect(parseEnvironment(config).NODE_ENV).toBe('production');
  for (const invalid of [{ SESSION_SECRET:'' },
    { TRUST_PROXY_HOPS:'2' }, { DATABASE_RUNTIME_ROLE:'postgres' },
    { DATABASE_URL:config.DATABASE_URL.replace('checador_http','postgres') },
    { SIGNING_PRIVATE_KEY_PATH:'relative' }]) {
    expect(() => parseEnvironment({ ...config, ...invalid })).toThrow();
  }
});
