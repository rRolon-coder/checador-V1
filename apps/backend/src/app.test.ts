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
  SIGNING_PRIVATE_KEY_PATH: './invalid-test-key.pem',
  CHECKPOINT_SCHEDULER_ENABLED: false,
  CHECKPOINT_POLL_INTERVAL_MS: 60_000,
  JOB_SCHEDULER_ENABLED: false,
  JOB_POLL_INTERVAL_MS: 60_000,
  WHATSAPP_PROVIDER: 'fake',
  WHATSAPP_GRAPH_API_VERSION: 'v27.0',
  WHATSAPP_WORKER_ENABLED: false,
  WHATSAPP_POLL_INTERVAL_MS: 5_000,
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
    expect(response.body).toMatchObject({ status: 'ok', database: 'ok', signing: 'ok' });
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
    expect(response.body).toMatchObject({
      status: 'error',
      database: 'error',
      signing: 'error',
    });
  });

  it('responde 503 sin revelar detalles cuando la firma no está disponible', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] });
    const app = createApp({
      pool,
      healthDatabase: { query },
      integrityHealth: {
        assertReady: vi.fn().mockRejectedValue(new Error('private path detail')),
      },
      environment,
      logger,
    });

    const response = await request(app).get('/api/health/ready');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      status: 'error',
      database: 'ok',
      signing: 'error',
    });
    expect(JSON.stringify(response.body)).not.toContain('private path detail');
  });
});

describe('phase 3 authorization boundaries',()=>{
  it('denies anonymous access to every new catalog',async()=>{
    const app=createApp({pool,environment,logger});
    for(const path of ['/api/employees','/api/schedules','/api/zones','/api/settings/current']){
      const response=await request(app).get(path);
      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({code:'AUTH_REQUIRED'});
    }
  });
});
