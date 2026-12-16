import pino from 'pino';

export function createLogger(level: string) {
  return pino({
    level,
    serializers: {
      err: (error: { name?: string; message?: string } | null) => ({
        name: error?.name ?? 'Error',
        code: error?.message?.match(/^META_WHATSAPP_HTTP_\d+(?:_CODE_\d+)?$/)?.[0],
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
