import { randomBytes, timingSafeEqual } from 'node:crypto';

import connectPgSimple from 'connect-pg-simple';
import type { RequestHandler } from 'express';
import session from 'express-session';
import type { Pool } from 'pg';

import type { Environment } from '../config/env.js';
import { ApiError } from './errors.js';

const PgSession = connectPgSimple(session);

export function createSessionMiddleware(
  pool: Pool,
  environment: Environment,
): RequestHandler {
  return session({
    name: environment.SESSION_COOKIE_NAME,
    secret: environment.SESSION_SECRET,
    store: new PgSession({
      pool,
      tableName: 'sessions',
      createTableIfMissing: false,
      pruneSessionInterval: 15 * 60,
    }),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: environment.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: environment.SESSION_TTL_MS,
    },
  });
}

export function ensureCsrfToken(
  sessionData: session.Session & Partial<session.SessionData>,
): string {
  sessionData.csrfToken ??= randomBytes(32).toString('hex');
  return sessionData.csrfToken;
}

export const requireCsrf: RequestHandler = (request, _response, next) => {
  const expected = request.session.csrfToken;
  const supplied = request.get('x-csrf-token');

  if (
    expected === undefined ||
    supplied === undefined ||
    supplied.length !== expected.length ||
    !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
  ) {
    next(new ApiError(403, 'CSRF_INVALID', 'La protección CSRF rechazó la solicitud.'));
    return;
  }

  next();
};

export function regenerateSession(request: Express.Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.regenerate((error) => {
      if (error) reject(error instanceof Error ? error : new Error(String(error)));
      else resolve();
    });
  });
}

export function destroySession(request: Express.Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.destroy((error) => {
      if (error) reject(error instanceof Error ? error : new Error(String(error)));
      else resolve();
    });
  });
}

export function saveSession(request: Express.Request): Promise<void> {
  return new Promise((resolve, reject) => {
    request.session.save((error) => {
      if (error) reject(error instanceof Error ? error : new Error(String(error)));
      else resolve();
    });
  });
}
