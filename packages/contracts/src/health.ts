import { z } from 'zod';

export const serviceStatusSchema = z.enum(['ok', 'error']);

export const healthResponseSchema = z.object({
  status: serviceStatusSchema,
  service: z.literal('backend'),
  timestamp: z.iso.datetime(),
});

export const readinessResponseSchema = healthResponseSchema.extend({
  database: serviceStatusSchema,
  signing: serviceStatusSchema,
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
