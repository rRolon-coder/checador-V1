import {
  healthResponseSchema,
  readinessResponseSchema,
} from '@checador/contracts';
import express from 'express';
import type { Logger } from 'pino';
import type { Pool } from 'pg';

import type { Environment } from './config/env.js';
import { createAttendanceRouter } from './modules/attendance/attendance-routes.js';
import { AttendanceService } from './modules/attendance/attendance-service.js';
import { createAuthRouter } from './modules/auth/auth-routes.js';
import { AuthService } from './modules/auth/auth-service.js';
import { createCorrectionRouter } from './modules/corrections/correction-routes.js';
import { CorrectionService } from './modules/corrections/correction-service.js';
import { createReportRouter } from './modules/reports/report-routes.js';
import { ReportService } from './modules/reports/report-service.js';
import { evidenceRouter } from './modules/exports/routes.js';
import { createEmployeeRouter } from './modules/employees/employee-routes.js';
import { EmployeeService } from './modules/employees/employee-service.js';
import { FileSigningKeyProvider } from './modules/integrity/crypto.js';
import { IntegrityEventService } from './modules/integrity/event-service.js';
import { createScheduleRouter } from './modules/schedules/schedule-routes.js';
import { ScheduleService } from './modules/schedules/schedule-service.js';
import { createSettingsRouter } from './modules/settings/settings-routes.js';
import { SettingsService } from './modules/settings/settings-service.js';
import { createUserRouter } from './modules/users/user-routes.js';
import { UserService } from './modules/users/user-service.js';
import { createZoneRouter } from './modules/zones/zone-routes.js';
import { ZoneService } from './modules/zones/zone-service.js';
import { createWhatsAppProvider } from './modules/whatsapp/provider-factory.js';
import type { WhatsAppProvider } from './modules/whatsapp/whatsapp-provider.js';
import { createWhatsAppWebhookRouter } from './modules/whatsapp/whatsapp-webhook-routes.js';
import { WhatsAppWebhookService } from './modules/whatsapp/webhook-service.js';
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
  integrityEvents?: IntegrityEventService;
  whatsappProvider?: WhatsAppProvider;
}

export function createApp({
  pool,
  healthDatabase = pool,
  integrityHealth,
  environment,
  logger,
  integrityEvents,
  whatsappProvider,
}: AppDependencies) {
  const app = express();
  const users = new UserService(pool);
  const auth = new AuthService(pool, environment);
  const events = integrityEvents ?? new IntegrityEventService(
    pool,
    new FileSigningKeyProvider(environment.SIGNING_PRIVATE_KEY_PATH),
  );
  const employees = new EmployeeService(pool, events);
  const schedules = new ScheduleService(pool, events);
  const zones = new ZoneService(pool, events);
  const settings = new SettingsService(pool, events);
  const attendance = new AttendanceService(pool, events);
  const corrections = new CorrectionService(pool, events);
  const reports = new ReportService(pool);
  const provider = whatsappProvider ?? createWhatsAppProvider(environment);
  const webhooks = new WhatsAppWebhookService(pool);

  app.disable('x-powered-by');
  if (environment.TRUST_PROXY_HOPS > 0) {
    app.set('trust proxy', environment.TRUST_PROXY_HOPS);
  }
  app.use(requestContext(logger));
  if (environment.NODE_ENV === 'production') {
    app.use((_req, res, next) => {
      res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" });
      next();
    });
  }
  app.use('/api/webhooks/whatsapp', createWhatsAppWebhookRouter(environment, provider, webhooks));
  if (environment.NODE_ENV === 'production') {
    const requests = new Map<string, number>();
    let minute = 0;
    app.use((req, res, next) => {
      if (/^\/api\/health\/(live|ready)$/i.test(req.path)) return next();
      const now = Math.floor(Date.now() / 60_000);
      if (minute !== now) { requests.clear(); minute = now; }
      const ip = req.ip ?? 'unknown';
      const count = requests.get(ip) ?? 0;
      if (count >= 300 || (!count && requests.size >= 10_000)) {
        res.set('Retry-After', '60');
        return next(new ApiError(429, 'RATE_LIMIT', 'Demasiadas solicitudes.'));
      }
      requests.set(ip, count + 1);
      next();
    });
  }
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

  if (environment.NODE_ENV !== 'production') app.get('/api/openapi.json', (_request, response) => {
    response.json(openApiDocument);
  });

  app.use('/api/auth', createAuthRouter(auth, users));
  app.use('/api/users', createUserRouter(users));
  app.use('/api/employees', createEmployeeRouter(users, employees, schedules, zones));
  app.use('/api/schedules', createScheduleRouter(users, schedules));
  app.use('/api/zones', createZoneRouter(users, zones));
  app.use('/api/settings', createSettingsRouter(users, settings));
  app.use('/api/attendance', createAttendanceRouter(users, attendance));
  app.use('/api/attendance', createCorrectionRouter(users, attendance, corrections));
  app.use('/api/analytics', createReportRouter(users, reports));
  app.use('/api/evidence', evidenceRouter(pool,users,environment.SIGNING_PRIVATE_KEY_PATH));

  app.use((_request, _response, next) => {
    next(new ApiError(404, 'NOT_FOUND', 'El recurso solicitado no existe.'));
  });
  app.use(errorHandler);

  return app;
}
