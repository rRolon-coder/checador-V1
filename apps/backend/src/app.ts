import {
  healthResponseSchema,
  readinessResponseSchema,
} from '@checador/contracts';
import express from 'express';
import type { Logger } from 'pino';
import type { Pool } from 'pg';

import type { Environment } from './config/env.js';
import { createAuthRouter } from './modules/auth/auth-routes.js';
import { AuthService } from './modules/auth/auth-service.js';
import { createUserRouter } from './modules/users/user-routes.js';
import { UserService } from './modules/users/user-service.js';
import { openApiDocument } from './openapi.js';
import { ApiError, errorHandler } from './shared/errors.js';
import { requestContext } from './shared/request-context.js';
import { createSessionMiddleware } from './shared/session.js';

export interface HealthDatabase {
  query: (text: string) => Promise<unknown>;
}

export interface IntegrityHealth {
  assertReady: () => Promise<void>;
}

interface AppDependencies {
  pool: Pool;
  healthDatabase?: HealthDatabase;
  integrityHealth?: IntegrityHealth;
  environment: Environment;
  logger: Logger;
}

export function createApp({
  pool,
  healthDatabase = pool,
  integrityHealth,
  environment,
  logger,
}: AppDependencies) {
  const app = express();
  const users = new UserService(pool);
  const auth = new AuthService(pool, environment);

  app.disable('x-powered-by');
  if (environment.TRUST_PROXY_HOPS > 0) {
    app.set('trust proxy', environment.TRUST_PROXY_HOPS);
  }
  app.use(requestContext(logger));
  app.use(createSessionMiddleware(pool, environment));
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
      await healthDatabase.query('select 1');
    } catch (error: unknown) {
      logger.error({ err: error }, 'Falló la comprobación de PostgreSQL');
      response.status(503).json(
        readinessResponseSchema.parse({
          status: 'error',
          service: 'backend',
          database: 'error',
          signing: 'error',
          timestamp: new Date().toISOString(),
        }),
      );
      return;
    }
    try {
      await integrityHealth?.assertReady();
      response.json(
        readinessResponseSchema.parse({
          status: 'ok',
          service: 'backend',
          database: 'ok',
          signing: 'ok',
          timestamp: new Date().toISOString(),
        }),
      );
    } catch (error: unknown) {
      logger.error(
        { err: error instanceof Error ? { name: error.name } : { name: 'UnknownError' } },
        'La clave de firma no está disponible',
      );
      response.status(503).json(
        readinessResponseSchema.parse({
          status: 'error',
          service: 'backend',
          database: 'ok',
          signing: 'error',
          timestamp: new Date().toISOString(),
        }),
      );
    }
  });

  app.get('/api/openapi.json', (_request, response) => {
    response.json(openApiDocument);
  });

  app.use('/api/auth', createAuthRouter(auth, users));
  app.use('/api/users', createUserRouter(users));

  app.use((_request, _response, next) => {
    next(new ApiError(404, 'NOT_FOUND', 'El recurso solicitado no existe.'));
  });
  app.use(errorHandler);

  return app;
}
