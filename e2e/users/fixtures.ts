import {
  calendarDaySchema,
  employeeDetailSchema,
  operationalDashboardSchema,
  publicUserSchema,
  scheduleSchema,
  type AuthenticatedSession,
  type PublicUser,
} from '@checador/contracts';
import type { Route } from '@playwright/test';

import {
  apiError,
  csrfToken,
  expect,
  jsonResponse,
  mockCurrentSession,
  sessions,
  test as baseTest,
} from '../auth/fixtures';

export { expect, jsonResponse, sessions };
export const test = baseTest;

export const ids = {
  employee: '00000000-0000-4000-8000-000000000301',
  schedule: '00000000-0000-4000-8000-000000000302',
  scheduleVersion: '00000000-0000-4000-8000-000000000303',
  zone: '00000000-0000-4000-8000-000000000304',
  zoneVersion: '00000000-0000-4000-8000-000000000305',
  user: '00000000-0000-4000-8000-000000000306',
  employeeDetail: '00000000-0000-4000-8000-000000000307',
  disabledUser: '00000000-0000-4000-8000-000000000308',
  newEmployeeUser: '00000000-0000-4000-8000-000000000316',
} as const;

const hash = 'b'.repeat(64);

export const employeeSummary = {
  id: ids.employee,
  employeeNumber: 'EMP-001',
  fullName: 'Ana Pérez',
  hireDate: '2030-01-10',
  userId: ids.user,
  status: 'ACTIVE' as const,
  phoneE164: '+525512345678',
  createdAt: '2030-01-01T00:00:00.000Z',
  updatedAt: '2030-01-01T00:00:00.000Z',
};

export const employeeDetail = employeeDetailSchema.parse({
  ...employeeSummary,
  socialSecurityNumber: '01234567890',
  currentSchedule: { scheduleId: ids.schedule, versionId: ids.scheduleVersion, name: 'Oficina central' },
  authorizedZones: [{ zoneId: ids.zone, versionId: ids.zoneVersion, name: 'Oficina central' }],
});

const schedule = scheduleSchema.parse({
  id: ids.schedule,
  createdAt: '2030-01-01T00:00:00.000Z',
  currentVersion: {
    id: ids.scheduleVersion,
    scheduleId: ids.schedule,
    version: 1,
    name: 'Oficina central',
    enabled: true,
    effectiveFromDate: '2030-01-01',
    recordedAt: '2030-01-01T00:00:00.000Z',
    actorId: sessions.admin.user.id,
    contentHash: hash,
    days: [
      { weekday: 1, isWorkday: true, startTime: '09:00', endTime: '18:00' },
      { weekday: 2, isWorkday: true, startTime: '09:00', endTime: '18:00' },
      { weekday: 3, isWorkday: true, startTime: '09:00', endTime: '18:00' },
      { weekday: 4, isWorkday: true, startTime: '09:00', endTime: '18:00' },
      { weekday: 5, isWorkday: true, startTime: '09:00', endTime: '18:00' },
      { weekday: 6, isWorkday: false, startTime: null, endTime: null },
      { weekday: 7, isWorkday: false, startTime: null, endTime: null },
    ],
  },
});

export const users = {
  admin: publicUserSchema.parse(sessions.admin.user),
  employee: publicUserSchema.parse({
    ...sessions.employee.user,
    id: ids.user,
    displayName: 'Ana Cuenta',
    username: 'ana-cuenta-e2e',
  }),
  auditor: publicUserSchema.parse(sessions.auditor.user),
  disabled: publicUserSchema.parse({
    ...sessions.employee.user,
    id: ids.disabledUser,
    displayName: 'Cuenta deshabilitada',
    username: 'cuenta-deshabilitada-e2e',
    enabled: false,
  }),
};

export function mockUserManagement(
  apiMocks: Map<string, (route: Route) => Promise<void>>,
  session: AuthenticatedSession = sessions.admin,
) {
  mockCurrentSession(apiMocks, session);
  let listedUsers: PublicUser[] = [users.admin, users.employee, users.auditor, users.disabled];
  let currentEmployee = employeeDetail;

  apiMocks.set('GET /api/users', route => jsonResponse(route, 200, { users: listedUsers }));
  apiMocks.set('POST /api/users', async route => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { username?: string; displayName?: string; roles?: PublicUser['roles'] };
    const created = publicUserSchema.parse({
      id: '00000000-0000-4000-8000-000000000313', username: body.username ?? 'nuevo-usuario-e2e',
      displayName: body.displayName ?? 'Nuevo usuario', enabled: true, mustChangePassword: true,
      roles: body.roles ?? ['EMPLOYEE'], createdAt: '2030-01-15T15:00:00.000Z', updatedAt: '2030-01-15T15:00:00.000Z',
    });
    listedUsers = [...listedUsers, created];
    await jsonResponse(route, 201, created);
  });
  apiMocks.set('GET /api/employees', route => jsonResponse(route, 200, {
    page: 1, pageSize: 100, total: 1, items: [currentEmployee],
  }));
  apiMocks.set('GET /api/schedules', route => jsonResponse(route, 200, {
    page: 1, pageSize: 100, total: 1, items: [schedule],
  }));
  apiMocks.set('GET /api/zones', route => jsonResponse(route, 200, {
    page: 1, pageSize: 100, total: 0, items: [],
  }));
  apiMocks.set('GET /api/analytics/dashboard/operational', route => jsonResponse(route, 200, operationalDashboardSchema.parse({
    localDate: '2030-01-15', timezone: 'UTC', generatedAt: '2030-01-15T15:00:00.000Z',
    workersByLaborStatus: { ACTIVE: 1, SUSPENDED: 0, INACTIVE: 0 }, working: 0,
    onMeal: 0, onPermission: 0, completedDays: 0, autoClosedDays: 0,
    expectedWithoutRecord: 0, incidents: 0, justifications: 0,
  })));
  apiMocks.set('GET /api/analytics/calendar', route => jsonResponse(route, 200, {
    page: 1, pageSize: 100, total: 1, timezone: 'UTC', generatedAt: '2030-01-15T15:00:00.000Z',
    items: [calendarDaySchema.parse({
      employeeId: ids.employee, employeeNumber: employeeSummary.employeeNumber, employeeName: employeeSummary.fullName,
      localDate: '2030-01-15', laborStatus: 'ACTIVE', scheduleAssignmentId: null, scheduleId: ids.schedule,
      scheduleVersionId: ids.scheduleVersion, scheduleName: 'Oficina central', isWorkday: true,
      scheduledStartTime: '09:00', scheduledEndTime: '18:00', originalDayId: null, originalStatus: null,
      effectiveDisposition: 'NO_RECORD', effectiveStatus: null, operationalState: 'OUTSIDE',
      hasInterventions: false, interventionCount: 0, category: 'WORKDAY_NO_RECORD',
    })],
  }));
  apiMocks.set('GET /api/employees/00000000-0000-4000-8000-000000000301', route => jsonResponse(route, 200, currentEmployee));
  apiMocks.set(`GET /api/employees/${ids.employee}/schedule/history`, route => jsonResponse(route, 200, { items: [] }));
  apiMocks.set(`GET /api/employees/${ids.employee}/zones/history`, route => jsonResponse(route, 200, { items: [] }));
  apiMocks.set(`GET /api/employees/${ids.employee}/overtime`, route => jsonResponse(route, 200, {
    employeeId: ids.employee, authorized: false, weekStart: '2030-01-14', weekEnd: '2030-01-20',
    dailyLimitMinutes: 240, weeklyLimitMinutes: null, weeklyConsumedMinutes: 0, weeklyRemainingMinutes: 0,
    availableTodayMinutes: 0, canStart: false, restriction: null, status: 'NOT_STARTED',
    startWindowOpensAt: null, startWindowClosesAt: null, startedAt: null, authorizedUntil: null, recognizedMinutes: null,
  }));
  apiMocks.set(`GET /api/employees/${ids.employee}/overtime/authorization/history`, route => jsonResponse(route, 200, { items: [] }));
  apiMocks.set('GET /api/settings/overtime-rate', route => jsonResponse(route, 200, null));
  apiMocks.set(`GET /api/schedules/${ids.schedule}/employees`, route => jsonResponse(route, 200, { page: 1, pageSize: 100, total: 0, items: [] }));

  apiMocks.set('PATCH /api/users/00000000-0000-4000-8000-000000000306', async route => {
    const body = JSON.parse(route.request().postData() ?? '{}') as Partial<PublicUser>;
    listedUsers = listedUsers.map(user => user.id === ids.user ? publicUserSchema.parse({ ...user, ...body, updatedAt: '2030-01-15T00:00:00.000Z' }) : user);
    await jsonResponse(route, 200, listedUsers.find(user => user.id === ids.user));
  });
  apiMocks.set(`PATCH /api/users/${ids.disabledUser}`, async route => {
    const body = JSON.parse(route.request().postData() ?? '{}') as Partial<PublicUser>;
    const updated = publicUserSchema.parse({ ...users.disabled, ...body, updatedAt: '2030-01-15T00:00:00.000Z' });
    listedUsers = listedUsers.map(user => user.id === ids.disabledUser ? updated : user);
    await jsonResponse(route, 200, updated);
  });
  apiMocks.set('POST /api/employees', route => jsonResponse(route, 201, currentEmployee));
  apiMocks.set(`PATCH /api/employees/${ids.employee}`, route => jsonResponse(route, 200, currentEmployee));
  apiMocks.set(`POST /api/employees/${ids.employee}/status`, route => jsonResponse(route, 201, {
    id: '00000000-0000-4000-8000-000000000309', employeeId: ids.employee, previousStatus: 'ACTIVE', status: 'SUSPENDED',
    reason: 'Prueba administrativa', effectiveFrom: '2030-01-15T15:00:00.000Z', suspensionEndDate: null,
    recordedAt: '2030-01-15T15:00:00.000Z', actorId: sessions.admin.user.id, contentHash: hash,
  }));
  apiMocks.set(`PUT /api/employees/${ids.employee}/overtime/authorization`, route => jsonResponse(route, 200, {
    id: '00000000-0000-4000-8000-000000000310', employeeId: ids.employee, overtimeEnabled: true,
    effectiveFrom: '2030-01-15T15:00:00.000Z', actorId: sessions.admin.user.id, version: 1,
  }));
  apiMocks.set(`POST /api/employees/${ids.employee}/schedule`, route => jsonResponse(route, 201, {
    id: '00000000-0000-4000-8000-000000000311', employeeId: ids.employee, scheduleId: ids.schedule,
    action: 'ASSIGN', effectiveFromDate: '2030-01-16', recordedAt: '2030-01-15T15:00:00.000Z', actorId: sessions.admin.user.id, contentHash: hash,
  }));
  apiMocks.set(`POST /api/employees/${ids.employee}/zones`, route => jsonResponse(route, 201, {
    id: '00000000-0000-4000-8000-000000000312', employeeId: ids.employee, zoneId: ids.zone,
    action: 'GRANT', effectiveFrom: '2030-01-15T15:00:00.000Z', recordedAt: '2030-01-15T15:00:00.000Z', actorId: sessions.admin.user.id, contentHash: hash,
  }));
  apiMocks.set(`POST /api/users/${ids.user}/reset-password`, route => jsonResponse(route, 204, {}));
  apiMocks.set(`POST /api/users/${ids.user}/revoke-sessions`, route => jsonResponse(route, 204, {}));

  return {
    get users() { return listedUsers; },
    setEmployee(value: typeof currentEmployee) { currentEmployee = employeeDetailSchema.parse(value); },
  };
}

export { apiError, csrfToken };
