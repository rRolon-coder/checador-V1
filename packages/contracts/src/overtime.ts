import {z} from 'zod';
import {paginationQuerySchema,paginationMetaSchema} from './common.js';
const minutes=z.number().int().min(1).max(60);
export const overtimeSettingsSchema=z.object({
 weeklyOvertimeLimitMinutes:z.number().int().min(1).max(1680).nullable(),
 overtimeStartWindowMinutes:minutes,overtimeAvailableReminderMinutes:minutes,overtimeLimitReminderMinutes:minutes,
 overtimeAvailableReminderEnabled:z.boolean(),overtimeLimitReminderEnabled:z.boolean()
});
export const overtimeDefaults={weeklyOvertimeLimitMinutes:null,overtimeStartWindowMinutes:15,overtimeAvailableReminderMinutes:10,overtimeLimitReminderMinutes:10,overtimeAvailableReminderEnabled:true,overtimeLimitReminderEnabled:true};
export const authorizationInputSchema=z.strictObject({overtimeEnabled:z.boolean()});
export const authorizationSchema=authorizationInputSchema.extend({id:z.uuid(),employeeId:z.uuid(),effectiveFrom:z.iso.datetime(),actorId:z.uuid(),version:z.number()});
export const rateInputSchema=z.strictObject({currency:z.literal('MXN'),hourlyRate:z.string().regex(/^(?!0\.00$)(0|[1-9]\d{0,7})\.\d{2}$/)});
export const rateSchema=rateInputSchema.extend({id:z.uuid(),effectiveFromDate:z.iso.date()});
export const periodStatus=z.enum(['ACTIVE','COMPLETED','AUTO_CLOSED','INCOMPLETE']);
export const overtimeQuerySchema=paginationQuerySchema.extend({employeeId:z.uuid().optional(),from:z.iso.date().optional(),to:z.iso.date().optional(),status:periodStatus.optional()}).refine(q=>!q.from||!q.to||q.from<=q.to);
export const overtimeBalanceSchema=z.object({
 employeeId:z.uuid(),authorized:z.boolean(),weekStart:z.iso.date(),weekEnd:z.iso.date(),dailyLimitMinutes:z.number(),weeklyLimitMinutes:z.number().nullable(),weeklyConsumedMinutes:z.number(),weeklyRemainingMinutes:z.number(),availableTodayMinutes:z.number(),canStart:z.boolean(),restriction:z.string().nullable(),
 status:z.enum(['NOT_STARTED',...periodStatus.options]),startWindowOpensAt:z.iso.datetime().nullable(),startWindowClosesAt:z.iso.datetime().nullable(),startedAt:z.iso.datetime().nullable(),authorizedUntil:z.iso.datetime().nullable(),recognizedMinutes:z.number().nullable()
});
export const periodSchema=z.object({id:z.uuid(),employeeId:z.uuid(),workDate:z.iso.date(),status:periodStatus,startedAt:z.iso.datetime(),endedAt:z.iso.datetime().nullable(),authorizedUntil:z.iso.datetime(),authorizedMinutes:z.number(),permissionMinutes:z.number(),recognizedMinutes:z.number(),incidents:z.array(z.string())});
export const estimateSchema=periodSchema.extend({currency:z.literal('MXN'),amount:z.string().nullable(),hourlyRate:z.string().nullable()});
export const overtimePage=<T extends z.ZodType>(item:T)=>paginationMetaSchema.extend({items:z.array(item)});
export type OvertimeBalance=z.infer<typeof overtimeBalanceSchema>;
export type OvertimePeriod=z.infer<typeof periodSchema>;
