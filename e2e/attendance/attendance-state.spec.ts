import { expect, ids, makePersonalState, mockEmployeeAttendance, test } from './fixtures';

test('presenta el estado operativo y las acciones autorizadas por el backend', async ({ page, apiMocks }) => {
  mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: ids.day, dayStatus: 'OPEN', operationalState: 'ON_PERMISSION', availableMovements: ['TEMPORARY_RETURN'],
      employeeStatus: 'ACTIVE', restriction: null, serverTime: '2030-01-15T16:00:00.000Z',
    }),
  });
  await page.goto('/employee');

  await expect(page.getByText('En salida temporal', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finalizar salida temporal', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tomar almuerzo', exact: true })).toHaveCount(0);
});

test('no presenta movimientos cuando el trabajador está suspendido y el backend devuelve una restricción', async ({ page, apiMocks }) => {
  mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      employeeStatus: 'SUSPENDED', operationalState: 'OUTSIDE', availableMovements: [],
      restriction: 'El trabajador está suspendido.', serverTime: '2030-01-15T16:00:00.000Z',
    }),
  });
  await page.goto('/employee');

  await expect(page.getByText('El trabajador está suspendido.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar en jornada', exact: true })).toHaveCount(0);
  await expect(page.getByText('Fuera de jornada', { exact: true })).toBeVisible();
});
