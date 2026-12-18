import {mealSchema} from './attendance.js';
import { z } from 'zod';

import {
  attendanceClassificationSchema,
  attendanceDayDetailSchema,
  attendanceDayStatusSchema,
  attendanceMovementTypeSchema,
} from './attendance.js';
import { idSchema, localDateSchema, paginationMetaSchema, paginationQuerySchema, utcInstantSchema } from './common.js';

export const attendanceInterventionActionSchema = z.enum(['REVOKE_JUSTIFICATION','JUSTIFY', 'COMPLETE', 'CORRECT', 'INVALIDATE']);
export const attendanceInterventionScopeSchema = z.enum(['DAY', 'MOVEMENT']);
export const attendanceEffectiveDispositionSchema = z.enum(['NO_RECORD','ATTENDANCE', 'JUSTIFIED_ABSENCE', 'INVALIDATED']);
export const attendanceMovementOriginSchema = z.enum(['ORDINARY', 'ADMINISTRATIVE']);

const baseInterventionRequestSchema = z.object({
  employeeId: idSchema,
  workDate: localDateSchema,
  attendanceDayId: idSchema.optional(),
  reason: z.string().trim().min(1).max(1000),
  expectedRevision: z.number().int().min(0).default(0),
});

export const administrativeMovementInputSchema = z.object({
  type: attendanceMovementTypeSchema,
  effectiveAt: utcInstantSchema,
  reason: z.string().trim().min(1).max(500).nullable().optional(),
}).superRefine((value, context) => {
  if (value.type === 'TEMPORARY_EXIT' && !value.reason) {
    context.addIssue({ code: 'custom', path: ['reason'], message: 'La salida temporal requiere un motivo.' });
  }
});


export const incidentRefSchema=z.strictObject({type:z.string().regex(/^[A-Z_]+$/),movementId:idSchema.nullable()});
export type IncidentRef=z.infer<typeof incidentRefSchema>;
export const justificationFields={
 justificationStatus:z.enum(['NOT_APPLICABLE','NONE','PARTIAL','FULL']).optional(),
 incidents:z.array(incidentRefSchema.extend({
 status:z.enum(['PENDING','JUSTIFIED','RESOLVED_BY_CORRECTION']),
 justificationId:idSchema.nullable()
 })).optional(),
 legacyJustificationIds:z.array(idSchema).optional()
};
export const revokeJustificationRequestSchema=baseInterventionRequestSchema.extend({justificationId:idSchema}).strict();
export type RevokeJustificationRequest=z.infer<typeof revokeJustificationRequestSchema>;
export const justifyAttendanceRequestSchema = baseInterventionRequestSchema.extend({
  scope: attendanceInterventionScopeSchema,
  incidents:z.array(incidentRefSchema).min(1).max(50).optional(),
  movementId: idSchema.optional(),
}).strict().superRefine((value, context) => {
  if (value.scope === 'MOVEMENT' && value.movementId === undefined) {
    context.addIssue({ code: 'custom', path: ['movementId'], message: 'La intervención de movimiento requiere movementId.' });
  }
  if (value.scope === 'DAY' && value.movementId !== undefined) {
    context.addIssue({ code: 'custom', path: ['movementId'], message: 'Una intervención de jornada no admite movementId.' });
  }
});

export const completeAttendanceRequestSchema = baseInterventionRequestSchema.extend({
  scope: attendanceInterventionScopeSchema,
  movements: z.array(administrativeMovementInputSchema).min(1).max(50),
});

export const correctAttendanceRequestSchema = baseInterventionRequestSchema.extend({
  movementId: idSchema,
  changes: z.object({
    type: attendanceMovementTypeSchema.optional(),
    effectiveAt: utcInstantSchema.optional(),
    reason: z.string().trim().min(1).max(500).nullable().optional(),
  }).refine((value) => Object.keys(value).length > 0, 'Debe indicarse al menos un valor reconocido.'),
});

export const invalidateAttendanceRequestSchema = baseInterventionRequestSchema.extend({
  scope: attendanceInterventionScopeSchema,
  movementId: idSchema.optional(),
}).superRefine((value, context) => {
  if (value.scope === 'MOVEMENT' && value.movementId === undefined) {
    context.addIssue({ code: 'custom', path: ['movementId'], message: 'La invalidación de movimiento requiere movementId.' });
  }
  if (value.scope === 'DAY' && value.movementId !== undefined) {
    context.addIssue({ code: 'custom', path: ['movementId'], message: 'La invalidación de jornada no admite movementId.' });
  }
});

export const attendanceInterventionSchema = z.object({
  id: idSchema,
  eventId: idSchema,
  action: attendanceInterventionActionSchema,
  scope: attendanceInterventionScopeSchema,
  employeeId: idSchema,
  workDate: localDateSchema,
  attendanceDayId: idSchema.nullable(),
  targetMovementId: idSchema.nullable(),
  reason: z.string().min(1).max(1000),
  actorUserId: idSchema,
  recordedAt: utcInstantSchema,
  revision: z.number().int().positive(),
  data: z.record(z.string(), z.unknown()),
});

export const attendanceEffectiveMovementSchema = z.object({
  id: idSchema,
  type: attendanceMovementTypeSchema,
  effectiveAt: utcInstantSchema,
  reason: z.string().min(1).max(500).nullable(),
  classification: attendanceClassificationSchema.nullable(),
  origin: attendanceMovementOriginSchema,
  originalMovementId: idSchema.nullable(),
  lastInterventionId: idSchema.nullable(),
  includedInEffective: z.boolean(),
  justification: z.string().min(1).max(1000).nullable(),
  originalEvidence: z.object({
    receivedAt: utcInstantSchema,
    recordedAt: utcInstantSchema,
    latitude: z.string(),
    longitude: z.string(),
    distanceMeters: z.string(),
    zoneId: idSchema,
    zoneVersionId: idSchema,
  }).nullable(),
});

export const attendanceEffectiveDaySchema = z.object({meal:mealSchema.optional(),
  employeeId: idSchema,
  workDate: localDateSchema,
  originalDayId: idSchema.nullable(),
  disposition: attendanceEffectiveDispositionSchema,
  status: attendanceDayStatusSchema.nullable(),
  revision: z.number().int().min(0),
  justification: z.string().min(1).max(1000).nullable(),
  latestInterventionId: idSchema.nullable(),
  movements: z.array(attendanceEffectiveMovementSchema),
});

export const attendanceHistoryDetailSchema = z.object({...justificationFields,
  original: attendanceDayDetailSchema.nullable(),
  effective: attendanceEffectiveDaySchema.nullable(),
  interventions: z.array(attendanceInterventionSchema),
});

export const attendanceHistoryQuerySchema = paginationQuerySchema.extend({
  employeeId: idSchema.optional(),
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
}).refine((value) => value.from === undefined || value.to === undefined || value.from <= value.to, {
  message: 'El intervalo de fechas no es válido.', path: ['to'],
});

export const attendanceHistorySummarySchema = z.object({...justificationFields,originalMeal:mealSchema.nullish(),effectiveMeal:mealSchema.nullish(),
  employeeId: idSchema,
  workDate: localDateSchema,
  originalDayId: idSchema.nullable(),
  disposition: attendanceEffectiveDispositionSchema,
  status: attendanceDayStatusSchema.nullable(),
  revision: z.number().int().min(0),
  hasInterventions: z.boolean(),
});
export const attendanceHistoryListResponseSchema = paginationMetaSchema.extend({ items: z.array(attendanceHistorySummarySchema) });

export const attendanceCorrectionExamples = {
  completeMovement: {
    employeeId: '00000000-0000-4000-8000-000000000101', workDate: '2030-01-15',
    attendanceDayId: '00000000-0000-4000-8000-000000000401', scope: 'MOVEMENT',
    reason: 'Se omitió registrar la salida definitiva', expectedRevision: 0,
    movements: [{ type: 'CHECK_OUT', effectiveAt: '2030-01-16T00:00:00.000Z', reason: null }],
  },
} as const;

export type AttendanceInterventionAction = z.infer<typeof attendanceInterventionActionSchema>;
export type AttendanceInterventionScope = z.infer<typeof attendanceInterventionScopeSchema>;
export type AttendanceEffectiveDay = z.infer<typeof attendanceEffectiveDaySchema>;
export type AttendanceEffectiveMovement = z.infer<typeof attendanceEffectiveMovementSchema>;
export type AttendanceHistoryQuery = z.infer<typeof attendanceHistoryQuerySchema>;
export type JustifyAttendanceRequest = z.infer<typeof justifyAttendanceRequestSchema>;
export type CompleteAttendanceRequest = z.infer<typeof completeAttendanceRequestSchema>;
export type CorrectAttendanceRequest = z.infer<typeof correctAttendanceRequestSchema>;
export type InvalidateAttendanceRequest = z.infer<typeof invalidateAttendanceRequestSchema>;
