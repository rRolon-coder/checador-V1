import {
  authenticatedSessionSchema,
  type AuthenticatedSession,
  type Role,
} from '@checador/contracts';
import type { Route } from '@playwright/test';

import { expect, test as baseTest } from '../fixtures';

export { expect };

const csrfToken = 'a'.repeat(64);

const userIds = {
  admin: '00000000-0000-4000-8000-000000000201',
  employee: '00000000-0000-4000-8000-000000000202',
  auditor: '00000000-0000-4000-8000-000000000203',
  combined: '00000000-0000-4000-8000-000000000204',
  forcedChange: '00000000-0000-4000-8000-000000000205',
} as const;

export function createSession(
  role: Role | Role[],
  options: { mustChangePassword?: boolean; displayName?: string } = {},
): AuthenticatedSession {
  const roles = Array.isArray(role) ? role : [role];
  const username = `${roles.join('-').toLowerCase()}-e2e`;
  const id = roles.includes('ADMIN') && roles.includes('EMPLOYEE')
    ? userIds.combined
    : roles[0] === 'ADMIN'
      ? userIds.admin
      : roles[0] === 'AUDITOR'
        ? userIds.auditor
        : userIds.employee;

  return authenticatedSessionSchema.parse({
    user: {
      id,
      username,
      displayName: options.displayName ?? `Usuario ${roles.join(' + ')}`,
      enabled: true,
      mustChangePassword: options.mustChangePassword ?? false,
      roles,
      createdAt: '2030-01-01T00:00:00.000Z',
      updatedAt: '2030-01-01T00:00:00.000Z',
    },
    csrfToken,
  });
}

export const sessions = {
  admin: createSession('ADMIN'),
  employee: createSession('EMPLOYEE'),
  auditor: createSession('AUDITOR'),
  combined: createSession(['ADMIN', 'EMPLOYEE']),
  forcedChange: authenticatedSessionSchema.parse({
    ...createSession('ADMIN'),
    user: {
      ...createSession('ADMIN').user,
      id: userIds.forcedChange,
      username: 'forced-change-e2e',
      displayName: 'Cambio obligatorio',
      mustChangePassword: true,
    },
  }),
} satisfies Record<string, AuthenticatedSession>;

export function jsonResponse(route: Route, status: number, body: unknown): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

export function apiError(code: string, message: string, requestId = `e2e-${code.toLowerCase()}`) {
  return { code, message, requestId };
}

export function mockCurrentSession(
  apiMocks: Map<string, (route: Route) => Promise<void>>,
  session: AuthenticatedSession | null,
) {
  apiMocks.set('GET /api/auth/me', (route) => session === null
    ? jsonResponse(route, 401, apiError('UNAUTHENTICATED', 'No hay una sesión activa.'))
    : jsonResponse(route, 200, session));
}

export function mockLogout(
  apiMocks: Map<string, (route: Route) => Promise<void>>,
  session: AuthenticatedSession,
  onRequest?: (route: Route) => Promise<void>,
) {
  apiMocks.set('POST /api/auth/logout', async (route) => {
    expect((await route.request().allHeaders())['x-csrf-token']).toBe(session.csrfToken);
    await onRequest?.(route);
    if (!onRequest) await route.fulfill({ status: 204 });
    mockCurrentSession(apiMocks, null);
  });
}

export function mockEmployeeLanding(
  apiMocks: Map<string, (route: Route) => Promise<void>>,
  employeeId = '00000000-0000-4000-8000-000000000301',
) {
  const overtime = {
    employeeId,
    authorized: false,
    weekStart: '2030-01-14',
    weekEnd: '2030-01-20',
    dailyLimitMinutes: 240,
    weeklyLimitMinutes: null,
    weeklyConsumedMinutes: 0,
    weeklyRemainingMinutes: 0,
    availableTodayMinutes: 0,
    canStart: false,
    restriction: null,
    status: 'NOT_STARTED',
    startWindowOpensAt: null,
    startWindowClosesAt: null,
    startedAt: null,
    authorizedUntil: null,
    recognizedMinutes: null,
  } as const;
  const state = {
    employeeId,
    workDate: '2030-01-15',
    dayId: null,
    dayStatus: null,
    operationalState: 'OUTSIDE',
    availableMovements: ['CHECK_IN'],
    overtime,
    meal: {
      scheduled: false,
      scheduledStartAt: null,
      scheduledEndAt: null,
      startedAt: null,
      returnedAt: null,
      scheduledMinutes: 0,
      returnToleranceMinutes: 0,
      actualMinutes: null,
      deductibleMinutes: null,
      lateMinutes: null,
      excessMinutes: null,
      grossMinutes: null,
      permissionMinutes: null,
      netMinutes: null,
      incidents: [],
    },
    nextStateChangeAt: null,
    employeeStatus: 'ACTIVE',
    scheduledStartAt: null,
    scheduledEndAt: null,
    serverTime: '2030-01-15T15:00:00.000Z',
    restriction: null,
  };

  apiMocks.set('GET /api/attendance/me/state', (route) => jsonResponse(route, 200, state));
  apiMocks.set('GET /api/attendance/me/overtime', (route) => jsonResponse(route, 200, overtime));
  apiMocks.set('GET /api/push/config', (route) => jsonResponse(route, 200, { enabled: false, publicKey: null }));
  apiMocks.set(`GET /api/attendance/history/${employeeId}/2030-01-15`, (route) =>
    jsonResponse(route, 404, apiError('ATTENDANCE_HISTORY_NOT_FOUND', 'No hay historial para esta jornada.')));
}

export function mockAdminLanding(apiMocks: Map<string, (route: Route) => Promise<void>>) {
  const generatedAt = '2030-01-15T15:00:00.000Z';
  apiMocks.set('GET /api/analytics/dashboard/operational', (route) => jsonResponse(route, 200, {
    localDate: '2030-01-15', timezone: 'UTC', generatedAt,
    workersByLaborStatus: { ACTIVE: 0, SUSPENDED: 0, INACTIVE: 0 },
    working: 0, onMeal: 0, onPermission: 0, completedDays: 0,
    autoClosedDays: 0, expectedWithoutRecord: 0, incidents: 0, justifications: 0,
  }));
  apiMocks.set('GET /api/analytics/calendar', (route) => jsonResponse(route, 200, {
    page: 1, pageSize: 100, total: 0, timezone: 'UTC', generatedAt, items: [],
  }));
  apiMocks.set('GET /api/analytics/dashboard/statistics', (route) => jsonResponse(route, 200, {
    from: '2030-01-15', to: '2030-01-15', view: 'ORIGINAL', timezone: 'UTC', generatedAt,
    days: { expected: 0, withRecord: 0, withoutRecord: 0, completed: 0, incomplete: 0, justified: 0 },
    entries: { onTime: 0, late: 0, ratioOnTime: { numerator: 0, denominator: 0, percentage: null } },
    exits: { early: 0, onTime: 0, afterSchedule: 0, ratioOnTime: { numerator: 0, denominator: 0, percentage: null } },
    temporaryExits: { total: 0, knownDurationCount: 0, knownDurationMinutes: 0 },
    dayDurations: { knownCount: 0, knownMinutes: 0, knownWithoutTemporaryCount: 0, knownWithoutTemporaryMinutes: 0 },
    interventions: { total: 0, JUSTIFY: 0, COMPLETE: 0, CORRECT: 0, INVALIDATE: 0 },
    series: [],
  }));
}

export { csrfToken };
export const test = baseTest;
