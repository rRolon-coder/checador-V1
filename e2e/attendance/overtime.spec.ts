import { allowLocation, expect, ids, makeOvertimeBalance, makePersonalState, mockEmployeeAttendance, test } from './fixtures';

test('inicia y finaliza horas extraordinarias según availableMovements y los límites del backend', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: ids.day, dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['OVERTIME_START'],
      scheduledStartAt: '2030-01-15T15:00:00.000Z', scheduledEndAt: '2030-01-15T18:00:00.000Z', serverTime: '2030-01-15T20:00:00.000Z',
      overtime: makeOvertimeBalance({ authorized: true, weeklyLimitMinutes: 600, weeklyConsumedMinutes: 120, weeklyRemainingMinutes: 480, availableTodayMinutes: 120, canStart: true, status: 'NOT_STARTED', authorizedUntil: null }),
    }),
  });
  await allowLocation(context);
  await page.goto('/employee');

  await expect(page.getByText('Disponible hoy', { exact: true })).toBeVisible();
  await expect(page.getByText('2 h', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Realizar horas extras (+2 h)', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Horas extras en curso' })).toBeVisible();
  await expect(page.getByText('20:01 UTC', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finalizar jornada', exact: true })).toBeVisible();

  await allowLocation(context, { latitude: 19.4327, longitude: -99.1331, accuracyMeters: 6 });
  await page.getByRole('button', { name: 'Finalizar jornada', exact: true }).click();
  await expect(page.getByText('Salida definitiva', { exact: true })).toBeVisible();
  expect(fixture.movementRequests).toHaveLength(2);
  expect(fixture.movementRequests[0]?.input.type).toBe('OVERTIME_START');
  expect(fixture.movementRequests[1]?.input.type).toBe('CHECK_OUT');
  expect(fixture.state.dayStatus).toBe('COMPLETED');
});

test('presenta un cierre automático sin generar CHECK_OUT ni solicitar geolocalización', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: ids.day, dayStatus: 'INCOMPLETE', operationalState: 'OUTSIDE', availableMovements: [],
      serverTime: '2030-01-16T00:01:00.000Z', overtime: makeOvertimeBalance({ authorized: true, status: 'AUTO_CLOSED', weeklyLimitMinutes: 600, weeklyConsumedMinutes: 240, weeklyRemainingMinutes: 360, recognizedMinutes: 240 }),
    }),
  });
  await context.clearPermissions();
  await page.goto('/employee');

  await expect(page.getByText('Jornada cerrada automáticamente; no se registró una salida definitiva.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finalizar jornada', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Realizar horas extras', exact: true })).toHaveCount(0);
  expect(fixture.movementRequests).toHaveLength(0);
});
