import { allowLocation, expect, ids, locations, makePersonalState, mockEmployeeAttendance, test } from './fixtures';

const mealState = makePersonalState({
  dayId: ids.day, dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['MEAL_START'],
  scheduledStartAt: '2030-01-15T15:00:00.000Z', scheduledEndAt: '2030-01-15T23:00:00.000Z', serverTime: '2030-01-15T19:00:00.000Z',
  meal: {
    scheduled: true, scheduledStartAt: '2030-01-15T19:00:00.000Z', scheduledEndAt: '2030-01-15T20:00:00.000Z',
    startedAt: null, returnedAt: null, scheduledMinutes: 60, returnToleranceMinutes: 5, actualMinutes: null,
    deductibleMinutes: null, lateMinutes: null, excessMinutes: null, grossMinutes: null, permissionMinutes: null,
    netMinutes: null, incidents: [],
  },
});

test('registra inicio y regreso de comida con ubicaciones nuevas y sin motivo de salida', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, { initialState: mealState });
  await allowLocation(context, locations.office);
  await page.goto('/employee');

  const reminder = page.getByRole('dialog', { name: 'Recuerda no saltar tu horario de comida' });
  await expect(reminder).toBeVisible();
  await reminder.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(reminder).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tomar almuerzo', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tomar almuerzo', exact: true }).click();
  await expect(page.getByText('Inicio de comida registrado correctamente.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finalizar almuerzo', exact: true })).toBeVisible();

  await allowLocation(context, locations.secondOffice);
  await page.getByRole('button', { name: 'Finalizar almuerzo', exact: true }).click();
  await expect(page.getByText('Regreso de comida registrado correctamente.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();

  expect(fixture.movementRequests).toHaveLength(2);
  expect(fixture.movementRequests[0]?.input).toEqual({ type: 'MEAL_START', location: locations.office });
  expect(fixture.movementRequests[1]?.input).toEqual({ type: 'MEAL_END', location: locations.secondOffice });
  expect(fixture.movementRequests[0]?.csrfToken).toBe('a'.repeat(64));
  expect(fixture.movementRequests[0]?.idempotencyKey).not.toBe(fixture.movementRequests[1]?.idempotencyKey);
  expect(fixture.state.operationalState).toBe('WORKING');
  await expect(page.getByText('Inicio de comida', { exact: true })).toBeVisible();
  await expect(page.getByText('Regreso de comida', { exact: true })).toBeVisible();
});

test('no ofrece iniciar comida cuando el backend no autoriza MEAL_START', async ({ page, context, apiMocks }) => {
  mockEmployeeAttendance(apiMocks, { initialState: makePersonalState({ dayId: ids.day, dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT'] }) });
  await allowLocation(context);
  await page.goto('/employee');

  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tomar almuerzo', exact: true })).toHaveCount(0);
  await expect(page.getByText('No programado', { exact: true })).toBeVisible();
});
