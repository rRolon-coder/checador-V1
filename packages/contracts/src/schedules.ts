import { z } from 'zod';
import { hashSchema, idSchema, localDateSchema, paginationMetaSchema, paginationQuerySchema, utcInstantSchema } from './common.js';

export const weekdaySchema = z.number().int().min(1).max(7);
export const localTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const weeklySummarySchema=z.object({
 workdayCount:z.number(),restDayCount:z.number(),restWeekdays:z.array(weekdaySchema),
 weeklyGrossMinutes:z.number(),weeklyMealMinutes:z.number(),weeklyOrdinaryMinutes:z.number(),
 weeklyLimitMinutes:z.number(),exceedsWeeklyLimit:z.boolean()
});
export const scheduleDaySchema = z.discriminatedUnion('isWorkday', [
  z.object({ weekday: weekdaySchema, isWorkday: z.literal(false), startTime: z.null(), endTime: z.null(),mealStartTime:z.null().optional(),mealEndTime:z.null().optional() }),
  z.object({ weekday: weekdaySchema, isWorkday: z.literal(true), startTime: localTimeSchema, endTime: localTimeSchema,mealStartTime:localTimeSchema.nullish(),mealEndTime:localTimeSchema.nullish() })
    .refine(d=>d.mealStartTime==null&&d.mealEndTime==null||!!(d.mealStartTime&&d.mealEndTime&&d.startTime<d.mealStartTime&&d.mealStartTime<d.mealEndTime&&d.mealEndTime<d.endTime), "Intervalo de comida inválido")
    .refine((day) => day.endTime > day.startTime, { message: 'La salida debe ser posterior a la entrada.', path: ['endTime'] }),
]);
export const weeklyDaysSchema = z.array(scheduleDaySchema).length(7).superRefine((days, context) => {
  const weekdays = new Set(days.map((day) => day.weekday));
  if (weekdays.size !== 7) context.addIssue({ code: 'custom', message: 'Deben definirse los siete días sin repetir.' });
});
export const scheduleVersionSchema = z.object({
  id: idSchema, scheduleId: idSchema, version: z.number().int().positive(), name: z.string().min(1).max(120),
  enabled: z.boolean(), effectiveFromDate: localDateSchema, recordedAt: utcInstantSchema, actorId: idSchema.nullable(),
  summary:weeklySummarySchema.optional(),contentHash: hashSchema, days: weeklyDaysSchema,
});
export const scheduleSchema = z.object({ id: idSchema, createdAt: utcInstantSchema, currentVersion: scheduleVersionSchema.nullable() });
export const scheduleListQuerySchema = paginationQuerySchema.extend({ search: z.string().trim().max(100).optional(), enabled: z.coerce.boolean().optional() });
export const scheduleListResponseSchema = paginationMetaSchema.extend({ items: z.array(scheduleSchema) });
export const createScheduleRequestSchema = z.object({ name: z.string().trim().min(1).max(120), days: weeklyDaysSchema });
export const createScheduleVersionRequestSchema = createScheduleRequestSchema.extend({ enabled: z.boolean().default(true) });
export const scheduleHistoryResponseSchema = z.object({ items: z.array(scheduleVersionSchema) });

export const scheduleAssignmentActionSchema = z.enum(['ASSIGN', 'UNASSIGN']);
export const scheduleAssignmentSchema = z.object({
  id: idSchema, employeeId: idSchema, scheduleId: idSchema.nullable(), action: scheduleAssignmentActionSchema,
  effectiveFromDate: localDateSchema, recordedAt: utcInstantSchema, actorId: idSchema.nullable(), contentHash: hashSchema,
});
export const assignScheduleRequestSchema = z.object({ scheduleId: idSchema });
export const scheduleAssignmentHistoryResponseSchema = z.object({ items: z.array(scheduleAssignmentSchema) });
export const assignedEmployeeSchema = z.object({ employeeId: idSchema, employeeNumber: z.string(), fullName: z.string(), assignmentId: idSchema });
export const assignedEmployeeListResponseSchema = paginationMetaSchema.extend({ items: z.array(assignedEmployeeSchema) });

export const scheduleExamples = {
  weekly: { name: 'Oficina', days: [
    { weekday: 1, isWorkday: true, startTime: '09:00', endTime: '18:00' },
    { weekday: 2, isWorkday: true, startTime: '09:00', endTime: '18:00' },
    { weekday: 3, isWorkday: true, startTime: '09:00', endTime: '18:00' },
    { weekday: 4, isWorkday: true, startTime: '09:00', endTime: '18:00' },
    { weekday: 5, isWorkday: true, startTime: '09:00', endTime: '18:00' },
    { weekday: 6, isWorkday: false, startTime: null, endTime: null },
    { weekday: 7, isWorkday: false, startTime: null, endTime: null },
  ] },
  assignment: { scheduleId: '00000000-0000-4000-8000-000000000201' },
} as const;

export type ScheduleDay = z.infer<typeof scheduleDaySchema>;
export type ScheduleVersion = z.infer<typeof scheduleVersionSchema>;
export type CreateScheduleRequest = z.infer<typeof createScheduleRequestSchema>;
export type CreateScheduleVersionRequest = z.infer<typeof createScheduleVersionRequestSchema>;
