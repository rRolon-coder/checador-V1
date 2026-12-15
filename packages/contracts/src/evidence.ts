import { z } from 'zod';
import { idSchema, hashSchema, paginationQuerySchema, paginationMetaSchema, utcInstantSchema } from './common.js';
import { reportFiltersSchema } from './reports.js';

const sequence = z.string().regex(/^[1-9]\d{0,18}$/).refine(v => BigInt(v)<=9223372036854775807n);
const bounds = { sequenceFrom: sequence.optional(), sequenceTo: sequence.optional() };
const valid = (q:{sequenceFrom?:string|undefined;sequenceTo?:string|undefined}) =>
  !q.sequenceFrom || !q.sequenceTo || BigInt(q.sequenceFrom)<=BigInt(q.sequenceTo);
export const evidenceQuerySchema = paginationQuerySchema.extend(bounds).strict().refine(valid);
export const extractionSchema = z.strictObject({
  ...bounds,
  report: reportFiltersSchema.strict().refine(q=>!q.classification && !q.interventionAction &&
    !q.from.startsWith('0000') && Date.parse(q.to)-Date.parse(q.from)<=366*86400000,
    'Asistencia admite hasta 367 días y filtros de jornada, trabajador, estado, horario o zona.').optional(),
}).refine(q=>valid(q) && Boolean(q.sequenceFrom)===Boolean(q.sequenceTo),
  'Indica ambos límites de secuencia en orden o ninguno.');
export type Extraction = z.infer<typeof extractionSchema>;
export const signedRecordSchema = z.object({
  sequence, canonicalPayload:z.string(), hash:hashSchema, signature:z.string(), keyId:z.string(),
});
export const publicKeyRecordSchema = z.object({
  keyId:z.string(), publicKey:z.string(), fingerprint:hashSchema, validFrom:utcInstantSchema,
  lifecycle:z.array(z.object({sequence,action:z.enum(['ACTIVATE','RETIRE','REVOKE']),recordedAt:utcInstantSchema,reason:z.string().nullable()})),
});
export const evidencePageSchema = paginationMetaSchema.extend({items:z.array(signedRecordSchema)});
export const publicKeyPageSchema = paginationMetaSchema.extend({items:z.array(publicKeyRecordSchema)});
export const extractionResultSchema = z.object({
  id:idSchema, auditorId:idSchema, createdAt:utcInstantSchema, filters:extractionSchema,
  scope:z.json(), packageHash:hashSchema.nullable(), status:z.enum(['GENERATED','FAILED'])
});
export const extractionPageSchema = paginationMetaSchema.extend({items:z.array(extractionResultSchema)});
export const extractionExample = {sequenceFrom:'1',sequenceTo:'3',report:{from:'2026-12-01',to:'2026-12-15',view:'EFFECTIVE'}} satisfies Extraction;
