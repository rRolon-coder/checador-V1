import {
  healthResponseSchema,
  readinessResponseSchema,
} from '@checador/contracts';
import express from 'express';
import type { Logger } from 'pino';

export interface HealthDatabase {
  query: (text: string) => Promise<unknown>;
}

interface AppDependencies {
  database: HealthDatabase;
  logger: Logger;
}

export function createApp({ database, logger }: AppDependencies) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health/live', (_request, response) => {
    response.json(
      healthResponseSchema.parse({
        status: 'ok',
        service: 'backend',
        timestamp: new Date().toISOString(),
      }),
    );
  });

  app.get('/api/health/ready', async (_request, response) => {
    try {
      await database.query('select 1');
      response.json(
        readinessResponseSchema.parse({
          status: 'ok',
          service: 'backend',
          database: 'ok',
          timestamp: new Date().toISOString(),
        }),
      );
    } catch (error: unknown) {
      logger.error({ err: error }, 'Falló la comprobación de PostgreSQL');
      response.status(503).json(
        readinessResponseSchema.parse({
          status: 'error',
          service: 'backend',
          database: 'error',
          timestamp: new Date().toISOString(),
        }),
      );
    }
  });

  return app;
}
