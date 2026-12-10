import { z } from 'zod';

import { csrfTokenSchema, passwordSchema, usernameSchema } from './auth.js';
import { idSchema } from './common.js';

export const roleSchema = z.enum(['ADMIN', 'AUDITOR', 'EMPLOYEE']);

export const rolesSchema = z
  .array(roleSchema)
  .min(1)
  .max(2)
  .refine((roles) => new Set(roles).size === roles.length, {
    message: 'Los roles no pueden repetirse.',
  })
  .refine((roles) => !roles.includes('AUDITOR') || roles.length === 1, {
    message: 'AUDITOR no puede combinarse con otros roles.',
  });

export const publicUserSchema = z.object({
  id: idSchema,
  username: usernameSchema,
  displayName: z.string().min(1).max(120),
  enabled: z.boolean(),
  mustChangePassword: z.boolean(),
  roles: rolesSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const authenticatedSessionSchema = z.object({
  user: publicUserSchema,
  csrfToken: csrfTokenSchema,
});

export const createUserRequestSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1).max(120),
  temporaryPassword: passwordSchema,
  roles: rolesSchema,
});

export const updateUserRequestSchema = z
  .object({
    displayName: z.string().trim().min(1).max(120).optional(),
    enabled: z.boolean().optional(),
    roles: rolesSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Se requiere al menos un cambio.',
  });

export const resetPasswordRequestSchema = z.object({
  temporaryPassword: passwordSchema,
});

export const userListResponseSchema = z.object({
  users: z.array(publicUserSchema),
});

export type Role = z.infer<typeof roleSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type AuthenticatedSession = z.infer<typeof authenticatedSessionSchema>;
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;
export type UserListResponse = z.infer<typeof userListResponseSchema>;
