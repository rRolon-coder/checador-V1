import { z } from 'zod';

const environmentSchema = z.object({
  PUSH_ENABLED:z.enum(['true','false']).transform(v=>v==='true').optional(),
  PUSH_PROVIDER:z.enum(['fake','web']).optional(),
  PUSH_VAPID_SUBJECT:z.string().optional(),
  PUSH_VAPID_PUBLIC_KEY:z.string().optional(),
  PUSH_VAPID_PRIVATE_KEY_PATH:z.string().optional(),
  PUSH_POLL_INTERVAL_MS:z.coerce.number().int().min(1000).max(60000).optional(),
  PUSH_MAX_ATTEMPTS:z.coerce.number().int().min(1).max(5).optional(),
  PUSH_REQUEST_TIMEOUT_MS:z.coerce.number().int().min(1000).max(20000).optional(),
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
  if(value.PUSH_ENABLED&&(!value.JOB_SCHEDULER_ENABLED||
    (value.NODE_ENV==='production'&&value.PUSH_PROVIDER!=='web')||
    (value.PUSH_PROVIDER==='web'&&(!value.PUSH_VAPID_PRIVATE_KEY_PATH||!value.PUSH_VAPID_PUBLIC_KEY||!/^mailto:[^@\s]+@[^@\s]+$/.test(value.PUSH_VAPID_SUBJECT??'')))))
    context.addIssue({code:'custom',message:'Configuración Web Push inválida'});
  if (value.NODE_ENV === 'production') {
    const db = URL.canParse(value.DATABASE_URL) ? new URL(value.DATABASE_URL) : undefined;
    if (value.DATABASE_RUNTIME_URL || value.DATABASE_RUNTIME_ROLE !== 'checador_runtime' ||
        !db || db.protocol !== 'postgresql:' || db.username !== 'checador_http' ||
        db.search || db.hash || !db.hostname || db.pathname.length < 2 ||
        !/^[a-f0-9]{64}$/.test(db.password) ||
        value.TRUST_PROXY_HOPS !== 1 || !value.SIGNING_PRIVATE_KEY_PATH.startsWith('/') ||
        !/^[a-f0-9]{64}$/.test(value.SESSION_SECRET)) {
      context.addIssue({ code: 'custom', message: 'Configuración de producción inválida.' });
    }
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
