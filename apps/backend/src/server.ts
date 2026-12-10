import 'dotenv/config';

import { createApp } from './app.js';
import { parseEnvironment } from './config/env.js';
import { createDatabase } from './db/client.js';
import { createLogger } from './logger.js';

const environment = parseEnvironment(process.env);
const logger = createLogger(environment.LOG_LEVEL);
const { pool } = createDatabase(
  environment.DATABASE_URL,
  environment.DATABASE_RUNTIME_ROLE,
);
const app = createApp({
  pool,
  environment,
  logger,
});

const server = app.listen(environment.PORT, environment.HOST, () => {
  logger.info(
    { host: environment.HOST, port: environment.PORT },
    'Backend iniciado',
  );
});

function shutdown(signal: NodeJS.Signals) {
  logger.info({ signal }, 'Cerrando backend');
  server.close(() => {
    void pool.end().then(() => {
      process.exitCode = 0;
    });
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
