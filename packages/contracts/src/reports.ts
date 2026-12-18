import {periodSchema} from './overtime.js';import {mealSchema} from './attendance.js';
import { z } from 'zod';

import {
  attendanceClassificationSchema,
  attendanceDayStatusSchema,
  attendanceMovementTypeSchema,
  attendanceOperationalStateSchema,
} from './attendance.js';
import { justificationFields,attendanceInterventionActionSchema } from './corrections.js';
import { idSchema, localDateSchema, paginationMetaSchema, paginationQuerySchema, utcInstantSchema } from './common.js';
import { employeeStatusSchema } from './employees.js';

export const reportingViewSchema = z.enum(['EFFECTIVE', 'ORIGINAL']);
export const reportTypeSchema = z.enum(['ATTENDANCE', 'PUNCTUALITY', 'TEMPORARY_EXITS', 'INCIDENTS', 'INTERVENTIONS','MEALS','OVERTIME','WEEKLY_SUMMARY','OVERTIME_ESTIMATES']);
export const calendarDayCategorySchema = z.enum([
  'FUTURE', 'CURRENT_IN_PROGRESS', 'NOT_EMPLOYED', 'NOT_ACTIVE', 'NO_SCHEDULE',
  'REST_DAY', 'WORKDAY_WITH_RECORD', 'WORKDAY_NO_RECORD', 'JUSTIFIED', 'INVALIDATED',
]);

const dateRangeFields = {
  from: localDateSchema,
  to: localDateSchema,
};

const flag=z.enum(['true','false']).optional();
const metrics=z.record(z.string(),z.number().nullable()).optional();
const detail={...justificationFields,timezone:z.string().optional(),scheduleVersionId:idSchema.nullish(),scheduleAssignmentId:idSchema.nullish(),settingsVersionId:idSchema.nullish(),originalDayId:idSchema.nullish(),meal:mealSchema.optional(),mealStatus:z.string().nullish(),overtime:periodSchema.nullish(),incidentTypes:z.array(z.string()).optional(),justified:z.boolean().optional(),metrics,workerStatus:z.string().optional(),authorized:z.boolean().optional()};
export const dashboardWorkersQuerySchema=paginationQuerySchema.extend({date:localDateSchema,status:z.string().optional(),search:z.string().optional(),incidentType:z.string().optional()});
const reportFilterFields = {
 mealStatus:z.enum(['PENDING','STARTED','COMPLETED','MISSED','INCOMPLETE']).optional(),overtimeStatus:periodSchema.shape.status.optional(),hasOvertime:flag,incidentType:z.string().optional(),hasIncidents:flag,justified:flag,groupBy:z.enum(["DAY","WEEK","MONTH"]).optional(),
  ...dateRangeFields,
  employeeId: idSchema.optional(),
  scheduleId: idSchema.optional(),
  laborStatus: employeeStatusSchema.optional(),
  zoneId: idSchema.optional(),
  dayStatus: attendanceDayStatusSchema.optional(),
  classification: attendanceClassificationSchema.optional(),
  interventionAction: attendanceInterventionActionSchema.optional(),
  view: reportingViewSchema.default('EFFECTIVE'),
};
const validRange = <T extends {from:string;to:string}>(value:T)=>value.from<=value.to;

export const reportFiltersSchema = z.object(reportFilterFields).refine(validRange, {
  message: 'El intervalo de fechas no es válido.', path: ['to'],
});
export const calendarQuerySchema = paginationQuerySchema.extend(reportFilterFields).refine(validRange,{message:'El intervalo de fechas no es válido.',path:['to']});
export const dashboardStatisticsQuerySchema = reportFiltersSchema;
export const operationalDashboardQuerySchema = z.object({ date: localDateSchema.optional() });
export const reportListQuerySchema = paginationQuerySchema.extend(reportFilterFields).refine(validRange,{message:'El intervalo de fechas no es válido.',path:['to']});
export const reportExportQuerySchema = z.object({...reportFilterFields,format:z.enum(['xlsx','pdf'])}).refine(validRange,{message:'El intervalo de fechas no es válido.',path:['to']});

export const calendarDaySchema = z.object({...detail,
  employeeId: idSchema,
  employeeNumber: z.string().min(1).max(40),
  employeeName: z.string().min(1).max(160),
  localDate: localDateSchema,
  laborStatus: employeeStatusSchema.nullable(),
  scheduleAssignmentId: idSchema.nullable(),
  scheduleId: idSchema.nullable(),
  scheduleVersionId: idSchema.nullable(),
  scheduleName: z.string().min(1).max(120).nullable(),
  isWorkday: z.boolean().nullable(),
  scheduledStartTime: z.string().nullable(),
  scheduledEndTime: z.string().nullable(),
  originalDayId: idSchema.nullable(),
  originalStatus: attendanceDayStatusSchema.nullable(),
  effectiveDisposition: z.enum(['NO_RECORD','ATTENDANCE', 'JUSTIFIED_ABSENCE', 'INVALIDATED']).nullable(),
  effectiveStatus: attendanceDayStatusSchema.nullable(),
  operationalState: attendanceOperationalStateSchema,
  hasInterventions: z.boolean(),
  interventionCount: z.number().int().nonnegative(),
  category: calendarDayCategorySchema,
});
export const calendarResponseSchema = paginationMetaSchema.extend({
  timezone: z.string().min(1), generatedAt: utcInstantSchema, items: z.array(calendarDaySchema),
});

const countByLaborStatusSchema = z.object({ ACTIVE: z.number().int().nonnegative(), SUSPENDED: z.number().int().nonnegative(), INACTIVE: z.number().int().nonnegative() });
export const operationalDashboardSchema = z.object({metrics,
  localDate: localDateSchema,
  timezone: z.string().min(1),
  generatedAt: utcInstantSchema,
  workersByLaborStatus: countByLaborStatusSchema,
  working: z.number().int().nonnegative(),
  onMeal:z.number().int().nonnegative().optional(),onPermission: z.number().int().nonnegative(),
  completedDays: z.number().int().nonnegative(),
  autoClosedDays: z.number().int().nonnegative(),
  expectedWithoutRecord: z.number().int().nonnegative(),
  incidents: z.number().int().nonnegative(),
  justifications: z.number().int().nonnegative(),
});

export const ratioMetricSchema = z.object({
  numerator: z.number().int().nonnegative(),
  denominator: z.number().int().nonnegative(),
  percentage: z.number().min(0).max(100).nullable(),
});
export const statisticsSeriesPointSchema = z.object({metrics,
  localDate: localDateSchema,
  expectedWorkdays: z.number().int().nonnegative(),
  withRecord: z.number().int().nonnegative(),
  withoutRecord: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  incomplete: z.number().int().nonnegative(),
  onTimeEntries: z.number().int().nonnegative(),
  lateEntries: z.number().int().nonnegative(),
});
export const dashboardStatisticsSchema = z.object({metrics,
  from: localDateSchema, to: localDateSchema, view: reportingViewSchema,
  timezone: z.string().min(1), generatedAt: utcInstantSchema,
  days: z.object({ expected: z.number().int().nonnegative(), withRecord: z.number().int().nonnegative(), withoutRecord: z.number().int().nonnegative(), completed: z.number().int().nonnegative(), incomplete: z.number().int().nonnegative(), justified: z.number().int().nonnegative() }),
  entries: z.object({ onTime: z.number().int().nonnegative(), late: z.number().int().nonnegative(), ratioOnTime: ratioMetricSchema }),
  exits: z.object({ early: z.number().int().nonnegative(), onTime: z.number().int().nonnegative(), afterSchedule: z.number().int().nonnegative(), ratioOnTime: ratioMetricSchema }),
  temporaryExits: z.object({ total: z.number().int().nonnegative(), knownDurationCount: z.number().int().nonnegative(), knownDurationMinutes: z.number().int().nonnegative() }),
  dayDurations: z.object({
    knownCount: z.number().int().nonnegative(), knownMinutes: z.number().int().nonnegative(),
    knownWithoutTemporaryCount: z.number().int().nonnegative(), knownWithoutTemporaryMinutes: z.number().int().nonnegative(),
  }),
  interventions: z.object({ total: z.number().int().nonnegative(), REVOKE_JUSTIFICATION:z.number().optional(), JUSTIFY: z.number().int().nonnegative(), COMPLETE: z.number().int().nonnegative(), CORRECT: z.number().int().nonnegative(), INVALIDATE: z.number().int().nonnegative() }),
  series: z.array(statisticsSeriesPointSchema),
});

export const reportRowSchema = z.object({...detail,
 weekStart:localDateSchema.optional(),partialWeek:z.boolean().optional(),extraPermission:z.boolean().optional(),
 hourlyRate:z.string().nullish(),amount:z.string().nullish(),employeeSubtotal:z.string().optional(),grandTotal:z.string().optional(),
  rowId: z.string().min(1), reportType: reportTypeSchema,
  employeeId: idSchema, employeeNumber: z.string(), employeeName: z.string(), workDate: localDateSchema,
  laborStatus: employeeStatusSchema.nullable(), scheduleId: idSchema.nullable(), scheduleName: z.string().nullable(),
  zoneId: idSchema.nullable(), dayStatus: attendanceDayStatusSchema.nullable(), category: calendarDayCategorySchema,
  movementType: attendanceMovementTypeSchema.nullable(), classification: attendanceClassificationSchema.nullable(),
  effectiveAt: utcInstantSchema.nullable(), endAt: utcInstantSchema.nullable(), durationMinutes: z.number().int().nonnegative().nullable(),
  temporaryDurationMinutes: z.number().int().nonnegative().nullable(),
  durationWithoutTemporaryMinutes: z.number().int().nonnegative().nullable(),
  durationKnown: z.boolean(), origin: z.enum(['ORDINARY', 'ADMINISTRATIVE']).nullable(),
  interventionAction: attendanceInterventionActionSchema.nullable(), reason: z.string().nullable(),
  actorUserId: idSchema.nullable(), actorName: z.string().nullable(),
  hasInterventions: z.boolean(),
});
export const reportListResponseSchema = paginationMetaSchema.extend({
  reportType: reportTypeSchema, view: reportingViewSchema, from: localDateSchema, to: localDateSchema,
  timezone: z.string().min(1), generatedAt: utcInstantSchema, items: z.array(reportRowSchema),
});

export const reportExamples = {
  calendar: {
    employeeId: '00000000-0000-4000-8000-000000000101', employeeNumber: 'EMP-001', employeeName: 'Ana Pérez',
    localDate: '2030-01-15', laborStatus: 'ACTIVE', scheduleAssignmentId: '00000000-0000-4000-8000-000000000501',
    scheduleId: '00000000-0000-4000-8000-000000000201', scheduleVersionId: '00000000-0000-4000-8000-000000000202',
    scheduleName: 'Oficina', isWorkday: true, scheduledStartTime: '09:00', scheduledEndTime: '18:00',
    originalDayId: null, originalStatus: null, effectiveDisposition: null, effectiveStatus: null,
    operationalState: 'OUTSIDE', hasInterventions: false, interventionCount: 0, category: 'WORKDAY_NO_RECORD',
  },
  operational: {
    localDate:'2030-01-15',timezone:'America/Mexico_City',generatedAt:'2030-01-15T18:00:00.000Z',
    workersByLaborStatus:{ACTIVE:10,SUSPENDED:1,INACTIVE:1},working:4,onPermission:1,completedDays:3,
    autoClosedDays:1,expectedWithoutRecord:1,incidents:2,justifications:1,
  },
  reportRow: {
    rowId:'day:00000000-0000-4000-8000-000000000101:2030-01-15',reportType:'ATTENDANCE',
    employeeId:'00000000-0000-4000-8000-000000000101',employeeNumber:'EMP-001',employeeName:'Ana Pérez',
    workDate:'2030-01-15',laborStatus:'ACTIVE',scheduleId:'00000000-0000-4000-8000-000000000201',scheduleName:'Oficina',
    zoneId:null,dayStatus:null,category:'WORKDAY_NO_RECORD',movementType:null,classification:null,effectiveAt:null,endAt:null,
    durationMinutes:null,temporaryDurationMinutes:null,durationWithoutTemporaryMinutes:null,durationKnown:false,origin:null,
    interventionAction:null,reason:null,actorUserId:null,actorName:null,hasInterventions:false,
  },
} as const;

export type ReportingView = z.infer<typeof reportingViewSchema>;
export type ReportType = z.infer<typeof reportTypeSchema>;
export type ReportFilters = z.infer<typeof reportFiltersSchema>;
export type CalendarQuery = z.infer<typeof calendarQuerySchema>;
export type CalendarDay = z.infer<typeof calendarDaySchema>;
export type DashboardStatisticsQuery = z.infer<typeof dashboardStatisticsQuerySchema>;
export type ReportListQuery = z.infer<typeof reportListQuerySchema>;
export type ReportRow = z.infer<typeof reportRowSchema>;
