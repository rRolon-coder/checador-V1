import {
  createUserRequestSchema,
  idSchema,
  publicUserSchema,
  resetPasswordRequestSchema,
  updateUserRequestSchema,
  userListResponseSchema,
} from '@checador/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { requireCsrf } from '../../shared/session.js';
import {
  requireAuthentication,
  requireRoles,
} from '../auth/auth-middleware.js';
import type { UserService } from './user-service.js';

const searchSchema = z.string().trim().max(64).optional();

export function createUserRouter(users: UserService): Router {
  const router = Router();
  router.use(requireAuthentication(users), requireRoles('ADMIN'));

  router.get('/', async (request, response) => {
    const search = searchSchema.parse(request.query.search);
    response.json(userListResponseSchema.parse({ users: await users.list(search) }));
  });

  router.post('/', requireCsrf, async (request, response) => {
    const input = createUserRequestSchema.parse(request.body);
    const user = await users.create(request.authUser!.id, input);
    response.status(201).json(publicUserSchema.parse(user));
  });

  router.get('/:id', async (request, response) => {
    const id = idSchema.parse(request.params.id);
    response.json(publicUserSchema.parse(await users.getById(id)));
  });

  router.patch('/:id', requireCsrf, async (request, response) => {
    const id = idSchema.parse(request.params.id);
    const input = updateUserRequestSchema.parse(request.body);
    response.json(
      publicUserSchema.parse(await users.update(request.authUser!.id, id, input)),
    );
  });

  router.post('/:id/reset-password', requireCsrf, async (request, response) => {
    const id = idSchema.parse(request.params.id);
    const input = resetPasswordRequestSchema.parse(request.body);
    await users.resetPassword(request.authUser!.id, id, input);
    response.status(204).end();
  });

  router.post('/:id/revoke-sessions', requireCsrf, async (request, response) => {
    const id = idSchema.parse(request.params.id);
    await users.revokeSessions(request.authUser!.id, id);
    response.status(204).end();
  });

  return router;
}
