import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';

import { createApp } from './app.js';
import type { Environment } from './config/env.js';
import { createLogger } from './logger.js';

const logger = createLogger('silent');
const pool = new Pool({
  connectionString: 'postgresql://invalid:invalid@127.0.0.1:1/invalid',
});
const environment: Environment = {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: 3000,
  DATABASE_URL: 'postgresql://invalid:invalid@127.0.0.1:1/invalid',
  DATABASE_RUNTIME_ROLE: 'checador_runtime',
  SESSION_SECRET: 'test-session-secret-with-at-least-32-characters',
  SESSION_TTL_MS: 28_800_000,
  SESSION_COOKIE_NAME: 'checador.sid',
  TRUST_PROXY_HOPS: 0,
  LOGIN_MAX_ATTEMPTS: 5,
  LOGIN_WINDOW_MINUTES: 15,
  LOGIN_BLOCK_MINUTES: 15,
  LOG_LEVEL: 'silent',
};

afterAll(async () => {
  await pool.end();
});

describe('health checks', () => {
  it('responde a liveness sin consultar PostgreSQL', async () => {
    const query = vi.fn();
    const app = createApp({
      pool,
      healthDatabase: { query },
      environment,
      logger,
    });

    const response = await request(app).get('/api/health/live');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok', service: 'backend' });
    expect(query).not.toHaveBeenCalled();
  });

  it('responde ready cuando PostgreSQL está disponible', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] });
    const app = createApp({
      pool,
      healthDatabase: { query },
      environment,
      logger,
    });

    const response = await request(app).get('/api/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok', database: 'ok' });
    expect(query).toHaveBeenCalledWith('select 1');
  });

  it('responde 503 cuando PostgreSQL no está disponible', async () => {
    const query = vi.fn().mockRejectedValue(new Error('connection refused'));
    const app = createApp({
      pool,
      healthDatabase: { query },
      environment,
      logger,
    });

    const response = await request(app).get('/api/health/ready');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: 'error', database: 'error' });
  });
});
