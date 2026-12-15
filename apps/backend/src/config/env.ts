import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: z.string().url(),
  DATABASE_RUNTIME_URL: z.string().url().optional(),
  DATABASE_RUNTIME_ROLE: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/)
    .default('checador_runtime'),
  SIGNING_PRIVATE_KEY_PATH: z.string().min(1).default('./secrets/signing-private.pem'),
  CHECKPOINT_SCHEDULER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  CHECKPOINT_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(60_000),
  JOB_SCHEDULER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  JOB_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(60_000),
  WHATSAPP_PROVIDER: z.enum(['fake', 'meta']).default('fake'),
  WHATSAPP_GRAPH_API_VERSION: z.string().regex(/^v[1-9][0-9]*\.0$/).default('v27.0'),
  WHATSAPP_PHONE_NUMBER_ID: z.string().regex(/^[0-9]+$/).optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
  WHATSAPP_APP_SECRET: z.string().min(1).optional(),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().min(1).optional(),
  WHATSAPP_WORKER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  WHATSAPP_POLL_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(5_000),
  SESSION_SECRET: z.string().min(32),
  SESSION_TTL_MS: z.coerce
    .number()
    .int()
    .min(60_000)
    .default(8 * 60 * 60 * 1000),
  SESSION_COOKIE_NAME: z.string().min(1).default('checador.sid'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(2).default(0),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(2).max(20).default(5),
  LOGIN_WINDOW_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  LOGIN_BLOCK_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
}).superRefine((value, context) => {
  if (value.NODE_ENV === 'production') {
    const db = URL.canParse(value.DATABASE_URL) ? new URL(value.DATABASE_URL) : undefined;
    if (value.DATABASE_RUNTIME_URL || value.DATABASE_RUNTIME_ROLE !== 'checador_runtime' ||
        !db || db.protocol !== 'postgresql:' || db.username !== 'checador_http' ||
        db.search || db.hash || !db.hostname || db.pathname.length < 2 ||
        !/^[a-f0-9]{64}$/.test(db.password) ||
        value.TRUST_PROXY_HOPS !== 1 || !value.SIGNING_PRIVATE_KEY_PATH.startsWith('/') ||
        value.WHATSAPP_PROVIDER !== 'meta' || !/^[a-f0-9]{64}$/.test(value.SESSION_SECRET) ||
        !/^[a-f0-9]{64}$/.test(value.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? '') ||
        !/^[a-f0-9]{32}$/i.test(value.WHATSAPP_APP_SECRET ?? '') ||
        !/^\S{32,}$/.test(value.WHATSAPP_ACCESS_TOKEN ?? '')) {
      context.addIssue({ code: 'custom', message: 'Configuración de producción inválida.' });
    }
  }
  if (value.WHATSAPP_PROVIDER !== 'meta') return;
  for (const field of ['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_WEBHOOK_VERIFY_TOKEN'] as const) {
    const configured = value[field];
    if (configured === undefined || configured.startsWith('replace-with-')) context.addIssue({ code: 'custom', path: [field], message: `${field} debe configurarse para el proveedor Meta.` });
  }
});

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(environment: NodeJS.ProcessEnv): Environment {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    if (environment.NODE_ENV === 'production') throw new Error('Configuración de producción inválida');
    throw result.error;
  }
  return result.data;
}

export function getRuntimeDatabaseUrl(environment: Environment): string {
  return environment.DATABASE_RUNTIME_URL ?? environment.DATABASE_URL;
}
