import { z } from 'zod';

export const idSchema = z.uuid();
export const utcInstantSchema = z.iso.datetime({ offset: false, precision: 3 });
export const localDateSchema = z.iso.date();
export const hashSchema = z.string().regex(/^[0-9a-f]{64}$/);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
  total: z.number().int().nonnegative(),
});

export const apiErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  details: z.unknown().optional(),
  requestId: z.string().min(1),
});

export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
