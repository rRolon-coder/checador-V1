import 'dotenv/config';

import { createApp } from './app.js';
import { getRuntimeDatabaseUrl, parseEnvironment } from './config/env.js';
import { createDatabase } from './db/client.js';
import { createLogger } from './logger.js';
import { CheckpointScheduler } from './modules/jobs/checkpoint-scheduler.js';
import { AttendanceAutoCloseScheduler } from './modules/jobs/attendance-auto-close-scheduler.js';
import { EmployeeReactivationScheduler } from './modules/jobs/employee-reactivation-scheduler.js';
import { CheckpointService } from './modules/integrity/checkpoint-service.js';
import { FileSigningKeyProvider } from './modules/integrity/crypto.js';
import { IntegrityEventService } from './modules/integrity/event-service.js';
import { IntegrityHealthCheck } from './modules/integrity/integrity-health.js';

const environment = parseEnvironment(process.env);
const logger = createLogger(environment.LOG_LEVEL);
const { pool } = createDatabase(
  getRuntimeDatabaseUrl(environment),
  environment.DATABASE_RUNTIME_ROLE,
);
const keyProvider = new FileSigningKeyProvider(
  environment.SIGNING_PRIVATE_KEY_PATH,
);
const checkpoints = new CheckpointService(pool, keyProvider);
const events = new IntegrityEventService(pool, keyProvider);
const scheduler = new CheckpointScheduler(
  pool,
  checkpoints,
  logger,
  environment.CHECKPOINT_POLL_INTERVAL_MS,
);
const reactivationScheduler = new EmployeeReactivationScheduler(pool,events,logger,environment.JOB_POLL_INTERVAL_MS);
const attendanceCloseScheduler = new AttendanceAutoCloseScheduler(pool,events,logger,environment.JOB_POLL_INTERVAL_MS);
const app = createApp({
  pool,
  environment,
  logger,
  integrityHealth: new IntegrityHealthCheck(pool, keyProvider),
  integrityEvents: events,
});

const server = app.listen(environment.PORT, environment.HOST, () => {
  logger.info(
    { host: environment.HOST, port: environment.PORT },
    'Backend iniciado',
  );
});
if (environment.CHECKPOINT_SCHEDULER_ENABLED) scheduler.start();
if (environment.JOB_SCHEDULER_ENABLED) { reactivationScheduler.start(); attendanceCloseScheduler.start(); }

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Cerrando backend');
  scheduler.stop();
  reactivationScheduler.stop();
  attendanceCloseScheduler.stop();
  server.close(() => {
    void pool.end().then(() => {
      process.exitCode = 0;
    });
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
