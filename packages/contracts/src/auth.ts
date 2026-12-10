import { z } from 'zod';

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9._-]+$/);

export const passwordSchema = z.string().min(12).max(128);
export const csrfTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const loginRequestSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1).max(128),
});

export const changePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    message: 'La nueva contraseña debe ser diferente.',
    path: ['newPassword'],
  });

export const csrfResponseSchema = z.object({
  csrfToken: csrfTokenSchema,
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type ChangePasswordRequest = z.infer<
  typeof changePasswordRequestSchema
>;
export type CsrfResponse = z.infer<typeof csrfResponseSchema>;
