import {
  employeeListResponseSchema,
  employeeSummarySchema,
  reportListResponseSchema,
  reportRowSchema,
  scheduleListResponseSchema,
  type ReportRow,
  type ReportType,
  zoneListResponseSchema,
} from '@checador/contracts';
import type { Route } from '@playwright/test';

import { apiError, expect, jsonResponse, mockCurrentSession, sessions, test as baseTest } from '../auth/fixtures';

export { apiError, expect };
export const test = baseTest;

export const reportCases: Array<[ReportType, string]> = [
  ['ATTENDANCE', 'Asistencia'],
  ['PUNCTUALITY', 'Puntualidad'],
  ['TEMPORARY_EXITS', 'Salidas temporales'],
  ['INCIDENTS', 'Incidencias'],
  ['INTERVENTIONS', 'Intervenciones administrativas'],
  ['MEALS', 'Comidas'],
  ['OVERTIME', 'Horas extra'],
  ['WEEKLY_SUMMARY', 'Resumen semanal'],
  ['OVERTIME_ESTIMATES', 'Estimaciones de horas extra'],
];

export const ids = {
  employee: '00000000-0000-4000-8000-000000000701',
  schedule: '00000000-0000-4000-8000-000000000702',
  zone: '00000000-0000-4000-8000-000000000703',
} as const;

const employee = employeeSummarySchema.parse({
  id: ids.employee,
  employeeNumber: 'EMP-701',
  fullName: 'Ana Reportes',
  hireDate: '2030-01-01',
  userId: sessions.employee.user.id,
  status: 'ACTIVE',
  phoneE164: '+525500000701',
  createdAt: '2030-01-01T00:00:00.000Z',
  updatedAt: '2030-01-01T00:00:00.000Z',
});

export function makeReportRow(type: ReportType, index = 1): ReportRow {
  return reportRowSchema.parse({
    rowId: `${type.toLowerCase()}:e2e-${index}`,
    reportType: type,
    employeeId: ids.employee,
    employeeNumber: employee.employeeNumber,
    employeeName: index === 1 ? employee.fullName : `Trabajador ${index}`,
    workDate: '2030-01-15',
    weekStart: '2030-01-14',
    laborStatus: 'ACTIVE',
    scheduleId: ids.schedule,
    scheduleName: 'Horario E2E',
    zoneId: ids.zone,
    dayStatus: 'COMPLETED',
    category: 'WORKDAY_WITH_RECORD',
    movementType: type === 'PUNCTUALITY' ? 'CHECK_IN' : null,
    classification: type === 'PUNCTUALITY' ? 'ON_TIME' : null,
    effectiveAt: '2030-01-15T15:00:00.000Z',
    endAt: '2030-01-15T23:00:00.000Z',
    durationMinutes: 480,
    temporaryDurationMinutes: 0,
    durationWithoutTemporaryMinutes: 480,
    durationKnown: true,
    origin: type === 'INTERVENTIONS' ? 'ADMINISTRATIVE' : 'ORDINARY',
    interventionAction: type === 'INTERVENTIONS' ? 'CORRECT' : null,
    reason: type === 'INTERVENTIONS' ? 'Corrección administrativa E2E' : null,
    actorUserId: type === 'INTERVENTIONS' ? sessions.admin.user.id : null,
    actorName: type === 'INTERVENTIONS' ? 'Administrador E2E' : null,
    hasInterventions: type === 'INTERVENTIONS',
    mealStatus: type === 'MEALS' ? 'COMPLETED' : null,
    hourlyRate: type === 'OVERTIME_ESTIMATES' ? '187.50' : null,
    amount: type === 'OVERTIME_ESTIMATES' ? '656.25' : null,
  });
}

type ReportFixtureOptions = {
  rows?: ReportRow[];
  failNext?: { status: number; code: string; message: string };
};

export type ReportFixture = {
  readonly requests: readonly string[];
  failNextReport(error: { status: number; code: string; message: string }): void;
};

export function mockReports(apiMocks: Map<string, (route: Route) => Promise<void>>, options: ReportFixtureOptions = {}): ReportFixture {
  mockCurrentSession(apiMocks, sessions.admin);
  const requests: string[] = [];
  let rows = options.rows ?? [makeReportRow('ATTENDANCE')];
  let failure = options.failNext;

  apiMocks.set('GET /api/employees', route => jsonResponse(route, 200, employeeListResponseSchema.parse({ page: 1, pageSize: 100, total: 1, items: [employee] })));
  apiMocks.set('GET /api/schedules', route => jsonResponse(route, 200, scheduleListResponseSchema.parse({ page: 1, pageSize: 100, total: 0, items: [] })));
  apiMocks.set('GET /api/zones', route => jsonResponse(route, 200, zoneListResponseSchema.parse({ page: 1, pageSize: 100, total: 0, items: [] })));
  apiMocks.set('GET /api/analytics/reports/ATTENDANCE', route => respondReport(route, 'ATTENDANCE'));
  apiMocks.set('GET /api/analytics/reports/PUNCTUALITY', route => respondReport(route, 'PUNCTUALITY'));
  apiMocks.set('GET /api/analytics/reports/TEMPORARY_EXITS', route => respondReport(route, 'TEMPORARY_EXITS'));
  apiMocks.set('GET /api/analytics/reports/INCIDENTS', route => respondReport(route, 'INCIDENTS'));
  apiMocks.set('GET /api/analytics/reports/INTERVENTIONS', route => respondReport(route, 'INTERVENTIONS'));
  apiMocks.set('GET /api/analytics/reports/MEALS', route => respondReport(route, 'MEALS'));
  apiMocks.set('GET /api/analytics/reports/OVERTIME', route => respondReport(route, 'OVERTIME'));
  apiMocks.set('GET /api/analytics/reports/WEEKLY_SUMMARY', route => respondReport(route, 'WEEKLY_SUMMARY'));
  apiMocks.set('GET /api/analytics/reports/OVERTIME_ESTIMATES', route => respondReport(route, 'OVERTIME_ESTIMATES'));

  async function respondReport(route: Route, type: ReportType) {
    const url = new URL(route.request().url());
    requests.push(url.toString());
    if (failure) {
      const error = failure;
      failure = undefined;
      await jsonResponse(route, error.status, apiError(error.code, error.message));
      return;
    }
    const page = Number(url.searchParams.get('page') ?? '1');
    const pageSize = Number(url.searchParams.get('pageSize') ?? '20');
    const start = (page - 1) * pageSize;
    const items = rows.slice(start, start + pageSize).map((row) => reportRowSchema.parse({ ...row, reportType: type, rowId: `${type.toLowerCase()}:e2e-${start + rows.indexOf(row) + 1}` }));
    await jsonResponse(route, 200, reportListResponseSchema.parse({
      page, pageSize, total: rows.length, reportType: type, view: url.searchParams.get('view') === 'ORIGINAL' ? 'ORIGINAL' : 'EFFECTIVE',
      from: url.searchParams.get('from') ?? '2030-01-01', to: url.searchParams.get('to') ?? '2030-01-31', timezone: 'UTC',
      generatedAt: '2030-01-31T18:00:00.000Z', items,
    }));
  }

  return {
    requests,
    failNextReport(error) { failure = error; },
  };
}
