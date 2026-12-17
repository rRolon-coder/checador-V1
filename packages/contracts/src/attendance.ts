import {overtimeBalanceSchema} from './overtime.js';
import { z } from 'zod';

import { idSchema, localDateSchema, paginationMetaSchema, paginationQuerySchema, utcInstantSchema } from './common.js';

export const attendanceMovementTypeSchema = z.enum([
  'CHECK_IN',
  'TEMPORARY_EXIT',
  'TEMPORARY_RETURN',
  'OVERTIME_START','MEAL_START','MEAL_END','CHECK_OUT',
]);
export const attendanceOperationalStateSchema = z.enum(['OUTSIDE', 'WORKING', 'ON_PERMISSION','ON_MEAL']);
export const attendanceDayStatusSchema = z.enum(['OPEN', 'COMPLETED', 'INCOMPLETE']);
export const attendanceClassificationSchema = z.enum(['ON_TIME', 'LATE', 'EARLY', 'AFTER_SCHEDULE']);

export const attendanceMovementSchema = z.object({
  id: idSchema,
  dayId: idSchema,
  type: attendanceMovementTypeSchema,
  effectiveAt: utcInstantSchema,
  receivedAt: utcInstantSchema,
  recordedAt: utcInstantSchema,
  reason: z.string().min(1).max(500).nullable(),
  latitude: z.string(),
  longitude: z.string(),
  distanceMeters: z.string(),
  zoneId: idSchema,
  zoneVersionId: idSchema,
  classification: attendanceClassificationSchema.nullable(),
});

export const attendanceDaySummarySchema = z.object({
  id: idSchema,
  employeeId: idSchema,
  workDate: localDateSchema,
  status: attendanceDayStatusSchema,
  operationalState: attendanceOperationalStateSchema,
  zoneId: idSchema,
  scheduledStartAt: utcInstantSchema,
  scheduledEndAt: utcInstantSchema,
  cutoffAt: utcInstantSchema,
  openedAt: utcInstantSchema,
  closedAt: utcInstantSchema.nullable(),
});

export const mealSchema=z.object({
 scheduled:z.boolean(),scheduledStartAt:utcInstantSchema.nullable(),scheduledEndAt:utcInstantSchema.nullable(),
 startedAt:utcInstantSchema.nullable(),returnedAt:utcInstantSchema.nullable(),
 scheduledMinutes:z.number(),returnToleranceMinutes:z.number(),actualMinutes:z.number().nullable(),
 deductibleMinutes:z.number().nullable(),lateMinutes:z.number().nullable(),excessMinutes:z.number().nullable(),
 grossMinutes:z.number().nullable(),permissionMinutes:z.number().nullable(),netMinutes:z.number().nullable(),
 incidents:z.array(z.enum(['MEAL_NOT_TAKEN','MEAL_RETURN_LATE','MEAL_RETURN_MISSING','MEAL_PARTIAL_OVERLAP']))
});
export const attendanceDayDetailSchema = attendanceDaySummarySchema.extend({meal:mealSchema.optional(),
  movements: z.array(attendanceMovementSchema),
});
export const attendanceMovementListResponseSchema = z.object({ items: z.array(attendanceMovementSchema) });

export const attendanceDayListQuerySchema = paginationQuerySchema.extend({
  employeeId: idSchema.optional(),
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
  status: attendanceDayStatusSchema.optional(),
}).refine((value) => value.from === undefined || value.to === undefined || value.from <= value.to, {
  message: 'El intervalo de fechas no es válido.',
  path: ['to'],
});

export const attendanceDayListResponseSchema = paginationMetaSchema.extend({
  items: z.array(attendanceDaySummarySchema),
});

export const attendanceStateSchema = z.object({
  employeeId: idSchema,
  workDate: localDateSchema,
  dayId: idSchema.nullable(),
  dayStatus: attendanceDayStatusSchema.nullable(),
  operationalState: attendanceOperationalStateSchema,
  availableMovements: z.array(attendanceMovementTypeSchema),
});

export const attendanceExamples = {
  state: {
    employeeId: '00000000-0000-4000-8000-000000000101', workDate: '2030-01-15',
    dayId: '00000000-0000-4000-8000-000000000401', dayStatus: 'OPEN', operationalState: 'WORKING',
    availableMovements: ['TEMPORARY_EXIT', 'CHECK_OUT'],
  },
  day: {
    id: '00000000-0000-4000-8000-000000000401', employeeId: '00000000-0000-4000-8000-000000000101',
    workDate: '2030-01-15', status: 'OPEN', operationalState: 'WORKING',
    zoneId: '00000000-0000-4000-8000-000000000301', scheduledStartAt: '2030-01-15T15:00:00.000Z',
    scheduledEndAt: '2030-01-16T00:00:00.000Z', cutoffAt: '2030-01-16T02:00:00.000Z',
    openedAt: '2030-01-15T14:58:00.000Z', closedAt: null,
  },
} as const;

export type AttendanceMovementType = z.infer<typeof attendanceMovementTypeSchema>;
export type AttendanceOperationalState = z.infer<typeof attendanceOperationalStateSchema>;
export type AttendanceDayStatus = z.infer<typeof attendanceDayStatusSchema>;
export type AttendanceClassification = z.infer<typeof attendanceClassificationSchema>;
export type AttendanceMovement = z.infer<typeof attendanceMovementSchema>;
export type AttendanceDaySummary = z.infer<typeof attendanceDaySummarySchema>;
export type AttendanceDayDetail = z.infer<typeof attendanceDayDetailSchema>;
export type AttendanceDayListQuery = z.infer<typeof attendanceDayListQuerySchema>;
export type AttendanceState = z.infer<typeof attendanceStateSchema>;

export const webMovementSchema = z.strictObject({
  type: attendanceMovementTypeSchema,
  reason: z.string().trim().min(1).max(500).optional(),
  location: z.strictObject({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracyMeters: z.number().positive()
  })
}).refine(v => (v.type === 'TEMPORARY_EXIT') === (v.reason !== undefined));
export const personalStateSchema = attendanceStateSchema.extend({overtime:overtimeBalanceSchema,meal:mealSchema,nextStateChangeAt:utcInstantSchema.nullable(),
  employeeStatus:z.enum(['ACTIVE','SUSPENDED','INACTIVE']),
  scheduledStartAt:utcInstantSchema.nullable(), scheduledEndAt:utcInstantSchema.nullable(),
  serverTime:utcInstantSchema, restriction:z.string().nullable()
});
export const webReceiptSchema = z.object({
  movement:attendanceMovementSchema.pick({id:true,type:true,effectiveAt:true,classification:true}).extend({zoneName:z.string()}),
  operationalState:attendanceOperationalStateSchema, availableMovements:z.array(attendanceMovementTypeSchema)
});
export type WebMovement = z.infer<typeof webMovementSchema>;
export type PersonalState = z.infer<typeof personalStateSchema>;
export type WebReceipt = z.infer<typeof webReceiptSchema>;
