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
import { AttendanceService } from './modules/attendance/attendance-service.js';
import { EmployeeService } from './modules/employees/employee-service.js';
import { SettingsService } from './modules/settings/settings-service.js';
import { WhatsAppConversationService } from './modules/whatsapp/conversation-service.js';
import { createWhatsAppProvider } from './modules/whatsapp/provider-factory.js';
import { WhatsAppInboxWorker, WhatsAppOutboxWorker } from './modules/whatsapp/whatsapp-workers.js';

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
const whatsappProvider = createWhatsAppProvider(environment);
const scheduler = new CheckpointScheduler(
  pool,
  checkpoints,
  logger,
  environment.CHECKPOINT_POLL_INTERVAL_MS,
);
const reactivationScheduler = new EmployeeReactivationScheduler(pool,events,logger,environment.JOB_POLL_INTERVAL_MS);
const attendanceCloseScheduler = new AttendanceAutoCloseScheduler(pool,events,logger,environment.JOB_POLL_INTERVAL_MS);
const whatsappConversations = new WhatsAppConversationService(pool,new EmployeeService(pool,events),new SettingsService(pool,events),new AttendanceService(pool,events));
const whatsappInboxWorker = new WhatsAppInboxWorker(pool,whatsappConversations,logger,environment.WHATSAPP_POLL_INTERVAL_MS);
const whatsappOutboxWorker = new WhatsAppOutboxWorker(pool,whatsappProvider,logger,environment.WHATSAPP_POLL_INTERVAL_MS);
const app = createApp({
  pool,
  environment,
  logger,
  integrityHealth: new IntegrityHealthCheck(pool, keyProvider),
  integrityEvents: events,
  whatsappProvider,
});

pool.on('error', () => logger.error('Conexión PostgreSQL interrumpida'));
if (environment.NODE_ENV === 'production') {
  try {
    await new IntegrityHealthCheck(pool, keyProvider).assertReady();
  } catch {
    logger.fatal('PostgreSQL o identidad de firma no disponible');
    await pool.end();
    process.exit(1);
  }
}
const server = app.listen(environment.PORT, environment.HOST, () => {
  logger.info(
    { host: environment.HOST, port: environment.PORT },
    'Backend iniciado',
  );
});
if (environment.CHECKPOINT_SCHEDULER_ENABLED) scheduler.start();
if (environment.JOB_SCHEDULER_ENABLED) { reactivationScheduler.start(); attendanceCloseScheduler.start(); }
if (environment.WHATSAPP_WORKER_ENABLED) { whatsappInboxWorker.start(); whatsappOutboxWorker.start(); }

server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
let stopping = false;
function shutdown(signal: NodeJS.Signals) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'Cerrando backend');
  scheduler.stop();
  reactivationScheduler.stop();
  attendanceCloseScheduler.stop();
  whatsappInboxWorker.stop();
  whatsappOutboxWorker.stop();
  setTimeout(() => process.exit(1), 45_000).unref();
  server.close(() => void drain());
}

async function drain() {
    const workers = [scheduler, reactivationScheduler, attendanceCloseScheduler, whatsappInboxWorker, whatsappOutboxWorker];
    while (workers.some(worker => worker.isRunning)) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await pool.end();
    logger.info('Backend detenido');
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
