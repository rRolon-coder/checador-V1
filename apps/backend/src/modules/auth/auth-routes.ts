import type {Pool} from 'pg';
import {logoutPush} from '../push/routes.js';
import {
  authenticatedSessionSchema,
  changePasswordRequestSchema,
  csrfResponseSchema,
  loginRequestSchema,
} from '@checador/contracts';
import { Router } from 'express';

import {
  destroySession,
  ensureCsrfToken,
  regenerateSession,
  requireCsrf,
  saveSession,
} from '../../shared/session.js';
import type { AuthService } from './auth-service.js';
import { requireAuthentication } from './auth-middleware.js';
import type { UserService } from '../users/user-service.js';

export function createAuthRouter(auth: AuthService, users: UserService,pool:Pool): Router {
  const router = Router();
  const allowPasswordChange = requireAuthentication(users, {
    allowPasswordChange: true,
  });

  router.get('/csrf', (request, response) => {
    response.json(
      csrfResponseSchema.parse({
        csrfToken: ensureCsrfToken(request.session),
      }),
    );
  });

  router.post('/login', requireCsrf, async (request, response) => {
    const input = loginRequestSchema.parse(request.body);
    const user = await auth.login(input.username, input.password, request.ip ?? 'unknown');
    await logoutPush(pool,request,user.id);
    await regenerateSession(request);
    request.session.userId = user.id;
    const csrfToken = ensureCsrfToken(request.session);
    await saveSession(request);
    response.json(authenticatedSessionSchema.parse({ user, csrfToken }));
  });

  router.get('/me', allowPasswordChange, (request, response) => {
    response.json(
      authenticatedSessionSchema.parse({
        user: request.authUser,
        csrfToken: ensureCsrfToken(request.session),
      }),
    );
  });

  router.post('/change-password', allowPasswordChange, requireCsrf, async (request, response) => {
    const input = changePasswordRequestSchema.parse(request.body);
    const user = await auth.changePassword(
      request.authUser!.id,
      input.currentPassword,
      input.newPassword,
    );
    await logoutPush(pool,request,user.id);
    await regenerateSession(request);
    request.session.userId = user.id;
    const csrfToken = ensureCsrfToken(request.session);
    await saveSession(request);
    response.json(authenticatedSessionSchema.parse({ user, csrfToken }));
  });

  router.post('/logout', allowPasswordChange, requireCsrf, async (request, response) => {
    await logoutPush(pool,request);
    response.clearCookie('push_browser');
    await destroySession(request);
    response.status(204).end();
  });

  return router;
}
