import type { Role } from '@checador/contracts';
import type { RequestHandler } from 'express';

import { ApiError } from '../../shared/errors.js';
import type { UserService } from '../users/user-service.js';

export function requireAuthentication(
  users: UserService,
  options: { allowPasswordChange?: boolean } = {},
): RequestHandler {
  return async (request, _response, next) => {
    try {
      const userId = request.session.userId;
      if (userId === undefined) {
        throw new ApiError(401, 'AUTH_REQUIRED', 'Debes iniciar sesión.');
      }

      const user = await users.getById(userId);
      if (!user.enabled) {
        request.session.destroy(() => undefined);
        throw new ApiError(401, 'SESSION_EXPIRED', 'La sesión ya no es válida.');
      }
      if (user.mustChangePassword && !options.allowPasswordChange) {
        throw new ApiError(
          403,
          'PASSWORD_CHANGE_REQUIRED',
          'Debes cambiar la contraseña temporal antes de continuar.',
        );
      }

      request.authUser = user;
      next();
    } catch (error: unknown) {
      next(error);
    }
  };
}

export function requireRoles(...allowedRoles: Role[]): RequestHandler {
  return (request, _response, next) => {
    const user = request.authUser;
    if (
      user === undefined ||
      allowedRoles.length === 0 ||
      !user.roles.some((role) => allowedRoles.includes(role))
    ) {
      next(
        new ApiError(
          403,
          'ACCESS_DENIED',
          'No tienes permisos para realizar esta operación.',
        ),
      );
      return;
    }
    next();
  };
}
