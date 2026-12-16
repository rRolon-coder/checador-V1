import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseEnvironment } from './env.js';

const secret = () => randomBytes(32).toString('hex');
const config = {
  NODE_ENV: 'production', TRUST_PROXY_HOPS: '1',
  DATABASE_URL: `postgresql://checador_http:${secret()}@postgres/checador`,
  SESSION_SECRET: secret(), SIGNING_PRIVATE_KEY_PATH: '/run/signing.pem',
  WHATSAPP_PROVIDER: 'meta', WHATSAPP_PHONE_NUMBER_ID: '123',
  WHATSAPP_ACCESS_TOKEN: secret(), WHATSAPP_APP_SECRET: secret().slice(0,32),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: secret(),
};
it('limita proveedor, proxy, secretos y privilegios de producción', () => {
  expect(parseEnvironment(config).WHATSAPP_PROVIDER).toBe('meta');
  for (const invalid of [{ WHATSAPP_PROVIDER:'fake' }, { SESSION_SECRET:'' },
    { TRUST_PROXY_HOPS:'2' }, { DATABASE_RUNTIME_ROLE:'postgres' },
    { DATABASE_URL:config.DATABASE_URL.replace('checador_http','postgres') },
    { WHATSAPP_ACCESS_TOKEN:' ' }, { SIGNING_PRIVATE_KEY_PATH:'relative' }]) {
    expect(() => parseEnvironment({ ...config, ...invalid })).toThrow();
  }
});
