import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  request,
  response,
  _next,
) => {
  void _next;
  if (error instanceof Error && 'type' in error &&
      (error.type === 'entity.too.large' || error.type === 'entity.parse.failed')) {
    response.status(error.type === 'entity.too.large' ? 413 : 400).json({
      code: 'VALIDATION_ERROR', message: 'Cuerpo de solicitud inválido o demasiado grande.', requestId: request.requestId,
    });
    return;
  }
  if (error instanceof ZodError) {
    response.status(400).json({
      code: 'VALIDATION_ERROR',
      message: 'Los datos enviados no son válidos.',
      details: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
      requestId: request.requestId,
    });
    return;
  }

  if (error instanceof ApiError) {
    response.status(error.status).json({
      code: error.code,
      message: error.message,
      ...(error.details === undefined ? {} : { details: error.details }),
      requestId: request.requestId,
    });
    return;
  }

  request.log.error({ err: error, requestId: request.requestId }, 'Error no controlado');
  response.status(500).json({
    code: 'INTERNAL_ERROR',
    message: 'Ocurrió un error interno.',
    requestId: request.requestId,
  });
};
