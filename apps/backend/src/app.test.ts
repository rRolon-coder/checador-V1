import { createLogger } from './logger.js';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import { createApp } from './app.js';

const logger = createLogger('silent');

describe('health checks', () => {
  it('responde a liveness sin consultar PostgreSQL', async () => {
    const query = vi.fn();
    const app = createApp({ database: { query }, logger });

    const response = await request(app).get('/api/health/live');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok', service: 'backend' });
    expect(query).not.toHaveBeenCalled();
  });

  it('responde ready cuando PostgreSQL está disponible', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] });
    const app = createApp({ database: { query }, logger });

    const response = await request(app).get('/api/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok', database: 'ok' });
    expect(query).toHaveBeenCalledWith('select 1');
  });

  it('responde 503 cuando PostgreSQL no está disponible', async () => {
    const query = vi.fn().mockRejectedValue(new Error('connection refused'));
    const app = createApp({ database: { query }, logger });

    const response = await request(app).get('/api/health/ready');

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: 'error', database: 'error' });
  });
});
