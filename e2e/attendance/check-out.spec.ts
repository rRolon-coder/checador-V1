import { allowLocation, expect, ids, makePersonalState, mockEmployeeAttendance, test } from './fixtures';

test('oculta Finalizar jornada antes de scheduledEndAt aunque CHECK_OUT esté disponible', async ({ page, context, apiMocks }) => {
  mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: ids.day, dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['CHECK_OUT'],
      scheduledStartAt: '2030-01-15T15:00:00.000Z', scheduledEndAt: '2030-01-15T18:00:00.000Z', serverTime: '2030-01-15T17:59:00.000Z',
    }),
  });
  await allowLocation(context);
  await page.goto('/employee');

  await expect(page.getByRole('button', { name: 'Finalizar jornada', exact: true })).toHaveCount(0);
  await expect(page.getByText('En jornada', { exact: true })).toBeVisible();
});

test('registra CHECK_OUT después de scheduledEndAt y actualiza la jornada e historial', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: ids.day, dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['CHECK_OUT'],
      scheduledStartAt: '2030-01-15T15:00:00.000Z', scheduledEndAt: '2030-01-15T18:00:00.000Z', serverTime: '2030-01-15T18:01:00.000Z',
    }),
  });
  await allowLocation(context);
  await page.goto('/employee');
  await page.getByRole('button', { name: 'Finalizar jornada', exact: true }).click();

  await expect(page.getByText('Para registrar tu siguiente asistencia espera tu siguiente turno laboral.', { exact: true })).toBeVisible();
  await expect(page.getByText('Salida definitiva', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finalizar jornada', exact: true })).toHaveCount(0);
  expect(fixture.movementRequests).toHaveLength(1);
  expect(fixture.movementRequests[0]?.input.type).toBe('CHECK_OUT');
  expect(fixture.state.dayStatus).toBe('COMPLETED');
});
