import { z } from 'zod';
import { hashSchema, idSchema, paginationMetaSchema, paginationQuerySchema, utcInstantSchema } from './common.js';

export const coordinateDecimalSchema = z.string().regex(/^-?(0|[1-9]\d*)(\.\d+)?$/)
  .refine((value) => value !== '-0' && (!value.includes('.') || !value.endsWith('0')), 'El decimal debe estar normalizado.');
const decimalRange = (min: number, max: number) => coordinateDecimalSchema.refine((value) => {
  const parsed = Number(value); return Number.isFinite(parsed) && parsed >= min && parsed <= max;
});
export const latitudeSchema = decimalRange(-90, 90);
export const longitudeSchema = decimalRange(-180, 180);
export const radiusMetersSchema = coordinateDecimalSchema.refine((value) => Number.isFinite(Number(value)) && Number(value) > 0);

export const zoneVersionSchema = z.object({
  id: idSchema, zoneId: idSchema, version: z.number().int().positive(), name: z.string().min(1).max(120),
  description: z.string().max(500).nullable(), latitude: latitudeSchema, longitude: longitudeSchema,
  radiusMeters: radiusMetersSchema, enabled: z.boolean(), effectiveFrom: utcInstantSchema,
  recordedAt: utcInstantSchema, actorId: idSchema.nullable(), contentHash: hashSchema,
});
export const zoneSchema = z.object({ id: idSchema, createdAt: utcInstantSchema, currentVersion: zoneVersionSchema.nullable() });
export const zoneListQuerySchema = paginationQuerySchema.extend({ search: z.string().trim().max(100).optional(), enabled: z.coerce.boolean().optional() });
export const zoneListResponseSchema = paginationMetaSchema.extend({ items: z.array(zoneSchema) });
export const createZoneRequestSchema = z.object({ name: z.string().trim().min(1).max(120), description: z.string().trim().max(500).nullable().optional(), latitude: latitudeSchema, longitude: longitudeSchema, radiusMeters: radiusMetersSchema });
export const createZoneVersionRequestSchema = createZoneRequestSchema.extend({ enabled: z.boolean().default(true) });
export const zoneHistoryResponseSchema = z.object({ items: z.array(zoneVersionSchema) });

export const zoneAssignmentActionSchema = z.enum(['GRANT', 'REVOKE']);
export const zoneAssignmentSchema = z.object({ id: idSchema, employeeId: idSchema, zoneId: idSchema, action: zoneAssignmentActionSchema, effectiveFrom: utcInstantSchema, recordedAt: utcInstantSchema, actorId: idSchema.nullable(), contentHash: hashSchema });
export const assignZoneRequestSchema = z.object({ zoneId: idSchema });
export const zoneAssignmentHistoryResponseSchema = z.object({ items: z.array(zoneAssignmentSchema) });

export const zoneExamples = {
  circular: { name: 'Oficina central', description: 'Acceso principal', latitude: '19.432608', longitude: '-99.133209', radiusMeters: '75' },
  assignment: { zoneId: '00000000-0000-4000-8000-000000000301' },
} as const;

export type ZoneVersion = z.infer<typeof zoneVersionSchema>;
export type CreateZoneRequest = z.infer<typeof createZoneRequestSchema>;
export type CreateZoneVersionRequest = z.infer<typeof createZoneVersionRequestSchema>;
