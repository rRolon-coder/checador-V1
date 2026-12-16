import { z } from 'zod';

import {
  hashSchema,
  idSchema,
  localDateSchema,
  paginationMetaSchema,
  paginationQuerySchema,
  utcInstantSchema,
} from './common.js';

export const employeeStatusSchema = z.enum(['ACTIVE', 'SUSPENDED', 'INACTIVE']);

const hireDate = localDateSchema.refine(day => !day.startsWith('0000-'), 'Fecha de contratación inválida.').nullable();
const socialSecurityNumber = z.string().regex(/^[0-9]{11}$/, 'El NSS debe tener 11 dígitos.').nullable();
const employmentFields = {
  hireDate: hireDate.optional(),
  socialSecurityNumber: socialSecurityNumber.optional(),
};

export const employeeSummarySchema = z.object({
  id: idSchema,
  employeeNumber: z.string().min(1).max(40),
  fullName: z.string().min(1).max(160),
  hireDate,
  userId: idSchema.nullable(),
  status: employeeStatusSchema,
  phoneE164: z.string().nullable(),
  createdAt: utcInstantSchema,
  updatedAt: utcInstantSchema,
});

export const employeeDetailSchema = employeeSummarySchema.extend({
  socialSecurityNumber: socialSecurityNumber.optional().describe('NSS visible únicamente en detalle para ADMIN.'),
  currentSchedule: z.object({ scheduleId: idSchema, versionId: idSchema, name: z.string() }).nullable(),
  authorizedZones: z.array(z.object({ zoneId: idSchema, versionId: idSchema, name: z.string() })),
});

export const employeeListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  status: employeeStatusSchema.optional(),
});

export const employeeListResponseSchema = paginationMetaSchema.extend({
  items: z.array(employeeSummarySchema),
});

export const createEmployeeRequestSchema = z.object({
  ...employmentFields,
  employeeNumber: z.string().trim().min(1).max(40),
  fullName: z.string().trim().min(1).max(160),
  userId: idSchema.nullable().optional(),
});

export const updateEmployeeRequestSchema = z
  .object({
    ...employmentFields,
    employeeNumber: z.string().trim().min(1).max(40).optional(),
    fullName: z.string().trim().min(1).max(160).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Se requiere al menos un cambio.');

export const linkEmployeeAccountRequestSchema = z.object({ userId: idSchema.nullable() });

export const employeeStatusVersionSchema = z.object({
  id: idSchema,
  employeeId: idSchema,
  previousStatus: employeeStatusSchema.nullable(),
  status: employeeStatusSchema,
  reason: z.string().min(1).max(500).nullable(),
  effectiveFrom: utcInstantSchema,
  suspensionEndDate: localDateSchema.nullable(),
  recordedAt: utcInstantSchema,
  actorId: idSchema.nullable(),
  contentHash: hashSchema,
});

export const changeEmployeeStatusRequestSchema = z
  .object({
    status: employeeStatusSchema,
    reason: z.string().trim().min(1).max(500).nullable().optional(),
    suspensionEndDate: localDateSchema.nullable().optional(),
  })
  .superRefine((value, context) => {
    if (value.status === 'SUSPENDED' && !value.reason) {
      context.addIssue({ code: 'custom', path: ['reason'], message: 'La suspensión requiere un motivo.' });
    }
    if (value.status !== 'SUSPENDED' && value.suspensionEndDate != null) {
      context.addIssue({ code: 'custom', path: ['suspensionEndDate'], message: 'La fecha final sólo aplica a suspensiones.' });
    }
  });

export const employeeStatusHistoryResponseSchema = z.object({ items: z.array(employeeStatusVersionSchema) });

export const phoneBindingActionSchema = z.enum(['BIND', 'UNBIND']);
export const employeePhoneVersionSchema = z.object({
  id: idSchema,
  employeeId: idSchema,
  phoneE164: z.string().regex(/^\+[1-9]\d{7,14}$/),
  action: phoneBindingActionSchema,
  effectiveFrom: utcInstantSchema,
  recordedAt: utcInstantSchema,
  actorId: idSchema.nullable(),
  contentHash: hashSchema,
});
export const bindEmployeePhoneRequestSchema = z.object({ phone: z.string().trim().min(8).max(32) });
export const employeePhoneHistoryResponseSchema = z.object({ items: z.array(employeePhoneVersionSchema) });

export const employeeConfigurationSnapshotSchema = z.object({
  employeeId: idSchema,
  at: utcInstantSchema,
  status: employeeStatusVersionSchema.nullable(),
  phone: employeePhoneVersionSchema.nullable(),
  scheduleAssignment: z.object({ id: idSchema, scheduleId: idSchema, contentHash: hashSchema }).nullable(),
  zoneAssignments: z.array(z.object({ id: idSchema, zoneId: idSchema, contentHash: hashSchema })),
});

export const employeeExamples = {
  summary: {
    id: '00000000-0000-4000-8000-000000000101', employeeNumber: 'EMP-001', fullName: 'Ana Pérez',
    hireDate: '2024-02-01', userId: null, status: 'ACTIVE', phoneE164: '+525512345678',
    createdAt: '2030-01-01T12:00:00.000Z', updatedAt: '2030-01-01T12:00:00.000Z',
  },
  temporarySuspension: { status: 'SUSPENDED', reason: 'Permiso administrativo', suspensionEndDate: '2030-02-10' },
  phoneBinding: { phone: '+52 55 1234 5678' },
} as const;

export type EmployeeStatus = z.infer<typeof employeeStatusSchema>;
export type EmployeeSummary = z.infer<typeof employeeSummarySchema>;
export type EmployeeDetail = z.infer<typeof employeeDetailSchema>;
export type EmployeeListQuery = z.infer<typeof employeeListQuerySchema>;
export type CreateEmployeeRequest = z.infer<typeof createEmployeeRequestSchema>;
export type UpdateEmployeeRequest = z.infer<typeof updateEmployeeRequestSchema>;
export type ChangeEmployeeStatusRequest = z.infer<typeof changeEmployeeStatusRequestSchema>;
