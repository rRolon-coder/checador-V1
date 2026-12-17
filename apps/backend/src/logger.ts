import pino from 'pino';

export function createLogger(level: string) {
  return pino({
    level,
    serializers: {
      err: (error: { name?: string; message?: string } | null) => ({
        name: error?.name ?? 'Error',
      }),
    },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'password',
        'token',
        'DATABASE_URL',
      ],
      censor: '[REDACTED]',
    },
  });
}
