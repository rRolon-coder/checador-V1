import {
  assignedEmployeeListResponseSchema,
  rateSchema,
  scheduleHistoryResponseSchema,
  scheduleSchema,
  scheduleVersionSchema,
  settingsHistoryResponseSchema,
  settingsSnapshotSchema,
  type ScheduleVersion,
  weeklySummarySchema,
  workforceSettingsVersionSchema,
  zoneHistoryResponseSchema,
  zoneSchema,
  zoneVersionSchema,
} from '@checador/contracts';
import type { Route } from '@playwright/test';

import { apiError, expect, jsonResponse, mockCurrentSession, sessions, test as baseTest } from '../auth/fixtures';

export { apiError, expect, sessions };
export const test = baseTest;

export const ids = {
  schedule: '00000000-0000-4000-8000-000000000401',
  scheduleCurrent: '00000000-0000-4000-8000-000000000402',
  schedulePrevious: '00000000-0000-4000-8000-000000000403',
  scheduleSaved: '00000000-0000-4000-8000-000000000404',
  zone: '00000000-0000-4000-8000-000000000405',
  zoneCurrent: '00000000-0000-4000-8000-000000000406',
  zonePrevious: '00000000-0000-4000-8000-000000000407',
  zoneSaved: '00000000-0000-4000-8000-000000000408',
  workforceCurrent: '00000000-0000-4000-8000-000000000409',
  workforceProgrammed: '00000000-0000-4000-8000-000000000410',
  workforcePrevious: '00000000-0000-4000-8000-000000000411',
  rateCurrent: '00000000-0000-4000-8000-000000000412',
  rateProgrammed: '00000000-0000-4000-8000-000000000413',
  assignmentOne: '00000000-0000-4000-8000-000000000414',
  assignmentTwo: '00000000-0000-4000-8000-000000000415',
} as const;

const hash = 'c'.repeat(64);
const days = [
  { weekday: 1, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: '14:00', mealEndTime: '15:00' },
  { weekday: 2, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: null, mealEndTime: null },
  { weekday: 3, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: null, mealEndTime: null },
  { weekday: 4, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: null, mealEndTime: null },
  { weekday: 5, isWorkday: true, startTime: '09:00', endTime: '18:00', mealStartTime: null, mealEndTime: null },
  { weekday: 6, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
  { weekday: 7, isWorkday: false, startTime: null, endTime: null, mealStartTime: null, mealEndTime: null },
] as const;

export const workforceCurrent = workforceSettingsVersionSchema.parse({
  id: ids.workforceCurrent, version: 2, effectiveFromDate: '2030-01-01', recordedAt: '2030-01-01T15:00:00.000Z', actorId: sessions.admin.user.id, contentHash: hash,
  entryLateMinutes: 10, exitEarlyMinutes: 15, cutoffGraceMinutes: 30, weeklyOrdinaryLimitMinutes: 2400, mealReturnToleranceMinutes: 5,
  mealStartReminderEnabled: true, mealReturnReminderEnabled: true, checkOutReminderEnabled: true, mealReturnReminderMinutes: 5, checkOutReminderMinutes: 10,
  weeklyOvertimeLimitMinutes: null, overtimeStartWindowMinutes: 15, overtimeAvailableReminderMinutes: 10, overtimeLimitReminderMinutes: 10,
  overtimeAvailableReminderEnabled: true, overtimeLimitReminderEnabled: true,
});
export const workforcePrevious = workforceSettingsVersionSchema.parse({ ...workforceCurrent, id: ids.workforcePrevious, version: 1, effectiveFromDate: '2029-12-01', entryLateMinutes: 5 });
export const workforceProgrammed = workforceSettingsVersionSchema.parse({ ...workforceCurrent, id: ids.workforceProgrammed, version: 3, effectiveFromDate: '2030-02-01', weeklyOvertimeLimitMinutes: 600 });

export const rateCurrent = rateSchema.parse({ id: ids.rateCurrent, currency: 'MXN', hourlyRate: '125.50', effectiveFromDate: '2030-01-01' });
export const rateProgrammed = rateSchema.parse({ id: ids.rateProgrammed, currency: 'MXN', hourlyRate: '150.25', effectiveFromDate: '2030-02-01' });

export const scheduleCurrent = scheduleVersionSchema.parse({
  id: ids.scheduleCurrent, scheduleId: ids.schedule, version: 2, name: 'Horario central', enabled: true,
  effectiveFromDate: '2030-01-01', recordedAt: '2030-01-01T15:00:00.000Z', actorId: sessions.admin.user.id, contentHash: hash, days,
});
export const schedulePrevious = scheduleVersionSchema.parse({ ...scheduleCurrent, id: ids.schedulePrevious, version: 1, name: 'Horario anterior', effectiveFromDate: '2029-12-01' });
export const scheduleSaved = scheduleVersionSchema.parse({ ...scheduleCurrent, id: ids.scheduleSaved, version: 3, name: 'Horario actualizado', effectiveFromDate: '2030-01-16' });
export const zoneCurrent = zoneVersionSchema.parse({
  id: ids.zoneCurrent, zoneId: ids.zone, version: 2, name: 'Oficina central', description: 'Acceso principal', latitude: '19.432608', longitude: '-99.133209', radiusMeters: '75', enabled: true,
  effectiveFrom: '2030-01-01T15:00:00.000Z', recordedAt: '2030-01-01T15:00:00.000Z', actorId: sessions.admin.user.id, contentHash: hash,
});
export const zonePrevious = zoneVersionSchema.parse({ ...zoneCurrent, id: ids.zonePrevious, version: 1, name: 'Oficina anterior', latitude: '19.4', longitude: '-99.2', radiusMeters: '50', effectiveFrom: '2020-01-01T15:00:00.000Z', recordedAt: '2020-01-01T15:00:00.000Z' });
export const zoneSaved = zoneVersionSchema.parse({ ...zoneCurrent, id: ids.zoneSaved, version: 3, name: 'Sucursal norte', latitude: '19.5', radiusMeters: '100', effectiveFrom: '2030-01-16T15:00:00.000Z' });

export const schedule = scheduleSchema.parse({ id: ids.schedule, createdAt: '2030-01-01T15:00:00.000Z', currentVersion: scheduleCurrent });
export const zone = zoneSchema.parse({ id: ids.zone, createdAt: '2030-01-01T15:00:00.000Z', currentVersion: zoneCurrent });
export const weeklySummary = weeklySummarySchema.parse({ workdayCount: 5, restDayCount: 2, restWeekdays: [6, 7], weeklyGrossMinutes: 2700, weeklyMealMinutes: 60, weeklyOrdinaryMinutes: 2640, weeklyLimitMinutes: 2400, exceedsWeeklyLimit: true });

export function mockSettings(apiMocks: Map<string, (route: Route) => Promise<void>>, session = sessions.admin) {
  mockCurrentSession(apiMocks, session);
  let currentWorkforce = workforceCurrent;
  let programmedWorkforce = workforceProgrammed;
  let currentRate: typeof rateCurrent | null = rateCurrent;
  let programmedRate = rateProgrammed;
  let currentSchedule: ScheduleVersion = scheduleCurrent;
  let programmedSchedule = scheduleSaved;
  let currentZone = zoneCurrent;
  let programmedZone = zoneSaved;

  apiMocks.set('GET /api/settings/current', route => jsonResponse(route, 200, settingsSnapshotSchema.parse({ at: '2030-01-15T15:00:00.000Z', workforce: currentWorkforce, whatsapp: null })));
  apiMocks.set('GET /api/settings/programmed', route => jsonResponse(route, 200, settingsHistoryResponseSchema.parse({ workforce: [programmedWorkforce], whatsapp: [] })));
  apiMocks.set('GET /api/settings/history', route => jsonResponse(route, 200, settingsHistoryResponseSchema.parse({ workforce: [currentWorkforce, programmedWorkforce, workforcePrevious], whatsapp: [] })));
  apiMocks.set('GET /api/settings/overtime-rate', route => jsonResponse(route, 200, currentRate));
  apiMocks.set('GET /api/settings/overtime-rate/history', route => jsonResponse(route, 200, { items: currentRate ? [currentRate, programmedRate] : [] }));
  apiMocks.set('POST /api/settings/initialize', route => jsonResponse(route, 201, settingsSnapshotSchema.parse({ at: '2030-01-15T15:00:00.000Z', workforce: currentWorkforce, whatsapp: null })));
  apiMocks.set('POST /api/settings/workforce', async route => {
    const saved = workforceSettingsVersionSchema.parse({ ...currentWorkforce, id: ids.workforceProgrammed, version: currentWorkforce.version + 1, effectiveFromDate: '2030-01-16', recordedAt: '2030-01-15T15:00:00.000Z', ...JSON.parse(route.request().postData() ?? '{}') });
    programmedWorkforce = saved;
    await jsonResponse(route, 201, saved);
  });
  apiMocks.set('POST /api/settings/overtime-rate', async route => {
    const saved = rateSchema.parse({ ...rateCurrent, id: ids.rateProgrammed, effectiveFromDate: '2030-01-16', ...JSON.parse(route.request().postData() ?? '{}') });
    programmedRate = saved;
    await jsonResponse(route, 201, saved);
  });

  apiMocks.set('GET /api/schedules', route => jsonResponse(route, 200, { page: 1, pageSize: 10, total: 1, items: [scheduleSchema.parse({ ...schedule, currentVersion: currentSchedule })] }));
  apiMocks.set(`GET /api/schedules/${ids.schedule}`, route => jsonResponse(route, 200, scheduleSchema.parse({ ...schedule, currentVersion: currentSchedule } )));
  apiMocks.set(`GET /api/schedules/${ids.schedule}/versions`, route => jsonResponse(route, 200, scheduleHistoryResponseSchema.parse({ items: [currentSchedule, programmedSchedule, schedulePrevious] })));
  apiMocks.set(`GET /api/schedules/${ids.schedule}/employees`, route => jsonResponse(route, 200, assignedEmployeeListResponseSchema.parse({ page: 1, pageSize: 10, total: 0, items: [] })));
  apiMocks.set('POST /api/schedules/preview', route => jsonResponse(route, 200, weeklySummary));
  apiMocks.set('POST /api/schedules', async route => jsonResponse(route, 201, currentSchedule));
  apiMocks.set(`POST /api/schedules/${ids.schedule}/versions`, async route => { programmedSchedule = scheduleSaved; await jsonResponse(route, 201, programmedSchedule); });
  apiMocks.set(`POST /api/schedules/${ids.schedule}/deactivate`, route => jsonResponse(route, 201, { ...currentSchedule, enabled: false }));

  apiMocks.set('GET /api/zones', route => jsonResponse(route, 200, { page: 1, pageSize: 10, total: 1, items: [zoneSchema.parse({ ...zone, currentVersion: currentZone })] }));
  apiMocks.set(`GET /api/zones/${ids.zone}`, route => jsonResponse(route, 200, zoneSchema.parse({ ...zone, currentVersion: currentZone })));
  apiMocks.set(`GET /api/zones/${ids.zone}/versions`, route => jsonResponse(route, 200, zoneHistoryResponseSchema.parse({ items: [currentZone, programmedZone, zonePrevious] })));
  apiMocks.set('POST /api/zones', route => jsonResponse(route, 201, currentZone));
  apiMocks.set(`POST /api/zones/${ids.zone}/versions`, async route => { programmedZone = zoneSaved; await jsonResponse(route, 201, programmedZone); });
  apiMocks.set(`POST /api/zones/${ids.zone}/deactivate`, route => jsonResponse(route, 201, { ...currentZone, enabled: false }));

  return { get currentWorkforce() { return currentWorkforce; }, get currentRate() { return currentRate; } };
}
