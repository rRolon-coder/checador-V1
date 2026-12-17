import {overtimeSettingsSchema} from './overtime.js';
import { z } from 'zod';
import { hashSchema, idSchema, localDateSchema, utcInstantSchema } from './common.js';

const minutesSchema = z.number().int().min(0).max(1440);
const secondsSchema = z.number().int().min(60).max(2_592_000);
export const reminderSettingsSchema=z.object({
 mealStartReminderEnabled:z.boolean(),mealReturnReminderEnabled:z.boolean(),checkOutReminderEnabled:z.boolean(),
 mealReturnReminderMinutes:z.number().int().min(1).max(60),checkOutReminderMinutes:z.number().int().min(1).max(60)
});
export const reminderDefaults={mealStartReminderEnabled:true,mealReturnReminderEnabled:true,checkOutReminderEnabled:true,mealReturnReminderMinutes:5,checkOutReminderMinutes:10};
export const workforceSettingsInputSchema = z.object({...overtimeSettingsSchema.partial().shape,...reminderSettingsSchema.partial().shape, entryLateMinutes: minutesSchema, exitEarlyMinutes: minutesSchema, cutoffGraceMinutes: minutesSchema, weeklyOrdinaryLimitMinutes:z.number().int().min(1).max(10080).optional(),mealReturnToleranceMinutes:minutesSchema.optional() });
export const whatsappSettingsInputSchema = z.object({ conversationTtlSeconds: secondsSchema, receiveToleranceSeconds: secondsSchema });
export const workforceSettingsVersionSchema = workforceSettingsInputSchema.extend({ id: idSchema, version: z.number().int().positive(), effectiveFromDate: localDateSchema, recordedAt: utcInstantSchema, actorId: idSchema.nullable(), contentHash: hashSchema });
export const whatsappSettingsVersionSchema = whatsappSettingsInputSchema.extend({ id: idSchema, version: z.number().int().positive(), effectiveFrom: utcInstantSchema, recordedAt: utcInstantSchema, actorId: idSchema.nullable(), contentHash: hashSchema });
export const settingsSnapshotSchema = z.object({ at: utcInstantSchema, workforce: workforceSettingsVersionSchema.nullable(), whatsapp: whatsappSettingsVersionSchema.nullable() });
export const settingsHistoryResponseSchema = z.object({ workforce: z.array(workforceSettingsVersionSchema), whatsapp: z.array(whatsappSettingsVersionSchema) });
export const settingsExamples = {
  workforce: { entryLateMinutes: 10, exitEarlyMinutes: 10, cutoffGraceMinutes: 120 },
  whatsapp: { conversationTtlSeconds: 900, receiveToleranceSeconds: 300 },
} as const;

export type WorkforceSettingsInput = z.infer<typeof workforceSettingsInputSchema>;
export type WhatsappSettingsInput = z.infer<typeof whatsappSettingsInputSchema>;
