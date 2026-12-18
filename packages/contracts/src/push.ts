import {z} from 'zod';
export const pushInputSchema=z.strictObject({
 endpoint:z.url().max(2048),expirationTime:z.number().int().positive().nullable(),
 keys:z.strictObject({p256dh:z.base64url().length(87),auth:z.base64url().length(22)}),
 deviceLabel:z.string().trim().min(1).max(80).optional()
});
export const pushDeviceSchema=z.object({id:z.uuid(),deviceLabel:z.string().nullable(),enabled:z.boolean(),createdAt:z.iso.datetime(),lastSuccessAt:z.iso.datetime().nullable()});
export const pushListSchema=z.object({items:z.array(pushDeviceSchema)});
export const pushConfigSchema=z.object({enabled:z.boolean(),publicKey:z.string().nullable()});
export const pushMessageSchema=z.strictObject({
 version:z.literal(1),type:z.enum(['MEAL_START_REMINDER','MEAL_RETURN_REMINDER','CHECK_OUT_REMINDER','OVERTIME_AVAILABLE','OVERTIME_LIMIT_WARNING','OVERTIME_LIMIT_REACHED','TEST']),
 title:z.string(),body:z.string(),url:z.literal('/attendance'),tag:z.string(),expiresAt:z.iso.datetime()
});
export type PushMessage=z.infer<typeof pushMessageSchema>;
export type PushSubscriptionInput=z.infer<typeof pushInputSchema>;
export type PushDevice=z.infer<typeof pushDeviceSchema>;
