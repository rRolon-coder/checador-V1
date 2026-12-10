import { randomUUID } from 'node:crypto';

import type { RequestHandler } from 'express';
import type { Logger } from 'pino';

export function requestContext(logger: Logger): RequestHandler {
  return (request, response, next) => {
    request.requestId = randomUUID();
    request.log = logger;
    response.setHeader('x-request-id', request.requestId);
    next();
  };
}
