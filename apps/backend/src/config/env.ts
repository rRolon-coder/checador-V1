import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: z.string().url(),
  DATABASE_RUNTIME_ROLE: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/)
    .default('checador_runtime'),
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
});

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(environment: NodeJS.ProcessEnv): Environment {
  return environmentSchema.parse(environment);
}
