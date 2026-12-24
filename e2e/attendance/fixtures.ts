import {
  attendanceHistoryDetailSchema,
  attendanceHistoryListResponseSchema,
  attendanceDayListResponseSchema,
  employeeListResponseSchema,
  employeeSummarySchema,
  estimateSchema,
  overtimeBalanceSchema,
  overtimePage,
  operationalDashboardSchema,
  periodSchema,
  personalStateSchema,
  webMovementSchema,
  webReceiptSchema,
  type AttendanceMovementType,
  type PersonalState,
  type WebMovement,
} from '@checador/contracts';
import type { BrowserContext, Route } from '@playwright/test';

import { apiError, expect, jsonResponse, mockCurrentSession, sessions, test as baseTest } from '../auth/fixtures';

export { apiError, expect, sessions };
export const test = baseTest;

export const ids = {
  employee: '00000000-0000-4000-8000-000000000501',
  day: '00000000-0000-4000-8000-000000000502',
  zone: '00000000-0000-4000-8000-000000000503',
  zoneVersion: '00000000-0000-4000-8000-000000000504',
  checkIn: '00000000-0000-4000-8000-000000000505',
  exitOne: '00000000-0000-4000-8000-000000000506',
  returnOne: '00000000-0000-4000-8000-000000000507',
  mealStart: '00000000-0000-4000-8000-000000000508',
  mealEnd: '00000000-0000-4000-8000-000000000509',
  overtimeStart: '00000000-0000-4000-8000-000000000510',
  checkOut: '00000000-0000-4000-8000-000000000511',
  period: '00000000-0000-4000-8000-000000000512',
} as const;

const defaultLocation = { latitude: 19.432608, longitude: -99.133209, accuracyMeters: 8 } satisfies WebMovement['location'];
const employee = employeeSummarySchema.parse({
  id: ids.employee,
  employeeNumber: 'EMP-501',
  fullName: 'Trabajador E2E',
  hireDate: '2030-01-01',
  userId: sessions.employee.user.id,
  status: 'ACTIVE',
  phoneE164: '+525500000501',
  createdAt: '2030-01-01T00:00:00.000Z',
  updatedAt: '2030-01-01T00:00:00.000Z',
});

type HistoryDetail = ReturnType<typeof attendanceHistoryDetailSchema.parse>;
type EffectiveMovement = NonNullable<HistoryDetail['effective']>['movements'][number];
type MovementRequest = { input: WebMovement; csrfToken: string | undefined; idempotencyKey: string | undefined };

export function makeOvertimeBalance(overrides: Partial<ReturnType<typeof overtimeBalanceSchema.parse>> = {}) {
  return overtimeBalanceSchema.parse({
    employeeId: ids.employee, authorized: false, weekStart: '2030-01-14', weekEnd: '2030-01-20',
    dailyLimitMinutes: 240, weeklyLimitMinutes: null, weeklyConsumedMinutes: 0, weeklyRemainingMinutes: 0,
    availableTodayMinutes: 0, canStart: false, restriction: null, status: 'NOT_STARTED',
    startWindowOpensAt: null, startWindowClosesAt: null, startedAt: null, authorizedUntil: null,
    recognizedMinutes: null, ...overrides,
  });
}

export function makePersonalState(overrides: Partial<PersonalState> = {}) {
  return personalStateSchema.parse({
    employeeId: ids.employee, workDate: '2030-01-15', dayId: null, dayStatus: null,
    operationalState: 'OUTSIDE', availableMovements: ['CHECK_IN'], overtime: makeOvertimeBalance(),
    meal: {
      scheduled: false, scheduledStartAt: null, scheduledEndAt: null, startedAt: null, returnedAt: null,
      scheduledMinutes: 0, returnToleranceMinutes: 0, actualMinutes: null, deductibleMinutes: null,
      lateMinutes: null, excessMinutes: null, grossMinutes: null, permissionMinutes: null,
      netMinutes: null, incidents: [],
    },
    nextStateChangeAt: null, employeeStatus: 'ACTIVE', scheduledStartAt: null,
    scheduledEndAt: null, serverTime: '2030-01-15T15:00:00.000Z', restriction: null, ...overrides,
  });
}

function history(current: PersonalState, movements: EffectiveMovement[]): HistoryDetail {
  return attendanceHistoryDetailSchema.parse({
    original: null,
    effective: current.dayId ? {
      employeeId: current.employeeId, workDate: current.workDate, originalDayId: current.dayId,
      disposition: 'ATTENDANCE', status: current.dayStatus, revision: movements.length,
      justification: null, latestInterventionId: null, movements,
    } : null,
    interventions: [],
  });
}

function projectedMovement(type: AttendanceMovementType, id: string, effectiveAt: string, reason: string | null): EffectiveMovement {
  return {
    id, type, effectiveAt, reason, classification: null, origin: 'ORDINARY', originalMovementId: null,
    lastInterventionId: null, includedInEffective: true, justification: null, originalEvidence: null,
  };
}

function stateForMovement(current: PersonalState, input: WebMovement): PersonalState {
  const next = (operationalState: PersonalState['operationalState'], availableMovements: AttendanceMovementType[], serverTime: string) => personalStateSchema.parse({
    ...current, dayId: ids.day, dayStatus: 'OPEN', operationalState, availableMovements, serverTime,
  });
  switch (input.type) {
    case 'CHECK_IN':
      return next('WORKING', ['TEMPORARY_EXIT'], '2030-01-15T15:01:00.000Z');
    case 'TEMPORARY_EXIT':
      return next('ON_PERMISSION', ['TEMPORARY_RETURN'], '2030-01-15T16:01:00.000Z');
    case 'TEMPORARY_RETURN':
      return next('WORKING', ['TEMPORARY_EXIT'], '2030-01-15T17:01:00.000Z');
    case 'MEAL_START':
      return personalStateSchema.parse({ ...current, dayId: ids.day, dayStatus: 'OPEN', operationalState: 'ON_MEAL', availableMovements: ['MEAL_END'], serverTime: '2030-01-15T19:01:00.000Z', meal: { ...current.meal, scheduled: true, scheduledStartAt: '2030-01-15T19:00:00.000Z', scheduledEndAt: '2030-01-15T20:00:00.000Z', startedAt: '2030-01-15T19:01:00.000Z', scheduledMinutes: 60 } });
    case 'MEAL_END':
      return personalStateSchema.parse({ ...current, operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT', 'CHECK_OUT'], serverTime: '2030-01-15T20:01:00.000Z', meal: { ...current.meal, returnedAt: '2030-01-15T20:01:00.000Z', actualMinutes: 60, grossMinutes: 60, deductibleMinutes: 60, netMinutes: 0 } });
    case 'OVERTIME_START':
      return personalStateSchema.parse({ ...current, operationalState: 'WORKING', availableMovements: ['CHECK_OUT'], serverTime: '2030-01-15T20:01:00.000Z', overtime: makeOvertimeBalance({ ...current.overtime, authorized: true, status: 'ACTIVE', startedAt: '2030-01-15T20:01:00.000Z', authorizedUntil: '2030-01-16T00:00:00.000Z', recognizedMinutes: null, canStart: false }) });
    case 'CHECK_OUT':
      return personalStateSchema.parse({ ...current, dayStatus: 'COMPLETED', operationalState: 'OUTSIDE', availableMovements: [], serverTime: '2030-01-16T00:01:00.000Z', overtime: current.overtime.status === 'ACTIVE' ? makeOvertimeBalance({ ...current.overtime, status: 'COMPLETED', recognizedMinutes: 240 }) : current.overtime });
    default:
      return current;
  }
}

export type EmployeeAttendanceFixture = {
  get state(): PersonalState;
  get history(): HistoryDetail;
  get movementRequests(): readonly MovementRequest[];
  failNextMovement(code: string, message: string, status?: number): void;
};

export function mockEmployeeAttendance(
  apiMocks: Map<string, (route: Route) => Promise<void>>,
  options: { session?: typeof sessions.employee; initialState?: PersonalState } = {},
): EmployeeAttendanceFixture {
  mockCurrentSession(apiMocks, options.session ?? sessions.employee);
  let current = options.initialState ?? makePersonalState();
  let movements: EffectiveMovement[] = [];
  let failure: { code: string; message: string; status: number } | undefined;
  const requests: MovementRequest[] = [];

  apiMocks.set('GET /api/attendance/me/state', route => jsonResponse(route, 200, current));
  apiMocks.set('GET /api/attendance/me/overtime', route => jsonResponse(route, 200, current.overtime));
  apiMocks.set('GET /api/push/config', route => jsonResponse(route, 200, { enabled: false, publicKey: null }));
  apiMocks.set(`GET /api/attendance/history/${ids.employee}/2030-01-15`, route => jsonResponse(route, 200, history(current, movements)));
  apiMocks.set('GET /api/attendance/history', route => jsonResponse(route, 200, attendanceHistoryListResponseSchema.parse({
    page: 1,
    pageSize: 10,
    total: current.dayId ? 1 : 0,
    items: current.dayId ? [{
      employeeId: current.employeeId,
      workDate: current.workDate,
      originalDayId: current.dayId,
      disposition: 'ATTENDANCE',
      status: current.dayStatus,
      revision: movements.length,
      hasInterventions: false,
    }] : [],
  })));
  apiMocks.set('POST /api/attendance/me/movements', async route => {
    const input = webMovementSchema.parse(JSON.parse(route.request().postData() ?? '{}'));
    const headers = await route.request().allHeaders();
    const request: MovementRequest = { input, csrfToken: headers['x-csrf-token'], idempotencyKey: headers['idempotency-key'] };
    requests.push(request);
    if (failure) {
      const error = failure;
      failure = undefined;
      await jsonResponse(route, error.status, apiError(error.code, error.message));
      return;
    }
    const movementId = [ids.checkIn, ids.exitOne, ids.returnOne, ids.mealStart, ids.mealEnd, ids.overtimeStart, ids.checkOut][movements.length] ?? `00000000-0000-4000-8000-00000000052${movements.length}`;
    const effectiveAt = current.serverTime;
    movements = [...movements, projectedMovement(input.type, movementId, effectiveAt, input.reason ?? null)];
    current = stateForMovement(current, input);
    const receipt = webReceiptSchema.parse({ movement: { id: movementId, type: input.type, effectiveAt, classification: null, zoneName: 'Oficina E2E' }, operationalState: current.operationalState, availableMovements: current.availableMovements });
    await jsonResponse(route, 201, receipt);
  });

  return {
    get state() { return current; },
    get history() { return history(current, movements); },
    get movementRequests() { return requests; },
    failNextMovement(code, message, status = 409) { failure = { code, message, status }; },
  };
}

export async function allowLocation(context: BrowserContext, location = defaultLocation) {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: location.latitude, longitude: location.longitude, accuracy: location.accuracyMeters });
}

export const locations = {
  office: defaultLocation,
  secondOffice: { latitude: 19.4327, longitude: -99.1331, accuracyMeters: 6 } satisfies WebMovement['location'],
};

export const adminEmployee = employee;

export function mockOvertimeAdmin(apiMocks: Map<string, (route: Route) => Promise<void>>) {
  mockCurrentSession(apiMocks, sessions.admin);
  const balances = overtimePage(overtimeBalanceSchema).parse({ page: 1, pageSize: 10, total: 1, items: [makeOvertimeBalance({ authorized: true, weeklyLimitMinutes: 600, weeklyConsumedMinutes: 120, weeklyRemainingMinutes: 480, availableTodayMinutes: 120, canStart: true, status: 'NOT_STARTED' })] });
  const period = periodSchema.parse({ id: ids.period, employeeId: ids.employee, workDate: '2030-01-15', status: 'AUTO_CLOSED', startedAt: '2030-01-15T20:00:00.000Z', endedAt: null, authorizedUntil: '2030-01-16T00:00:00.000Z', authorizedMinutes: 240, permissionMinutes: 0, recognizedMinutes: 210, incidents: [] });
  const periods = overtimePage(periodSchema).parse({ page: 1, pageSize: 10, total: 1, items: [period] });
  const estimates = overtimePage(estimateSchema).parse({ page: 1, pageSize: 10, total: 1, items: [{ ...period, currency: 'MXN', amount: '656.25', hourlyRate: '187.50' }] });
  const queries: string[] = [];
  apiMocks.set('GET /api/employees', route => jsonResponse(route, 200, employeeListResponseSchema.parse({ page: 1, pageSize: 100, total: 1, items: [adminEmployee] })));
  apiMocks.set('GET /api/analytics/dashboard/operational', route => jsonResponse(route, 200, operationalDashboardSchema.parse({
    localDate: '2030-01-15', timezone: 'UTC', generatedAt: '2030-01-15T15:00:00.000Z',
    workersByLaborStatus: { ACTIVE: 1, SUSPENDED: 0, INACTIVE: 0 }, working: 0,
    onMeal: 0, onPermission: 0, completedDays: 0, autoClosedDays: 0,
    expectedWithoutRecord: 0, incidents: 0, justifications: 0,
  })));
  apiMocks.set('GET /api/attendance/days', route => jsonResponse(route, 200, attendanceDayListResponseSchema.parse({
    page: 1, pageSize: 10, total: 0, items: [],
  })));
  apiMocks.set('GET /api/overtime/balances', route => { queries.push(route.request().url()); return jsonResponse(route, 200, balances); });
  apiMocks.set('GET /api/overtime/periods', route => { queries.push(route.request().url()); return jsonResponse(route, 200, periods); });
  apiMocks.set('GET /api/overtime/estimates', route => { queries.push(route.request().url()); return jsonResponse(route, 200, estimates); });
  return { queries };
}
