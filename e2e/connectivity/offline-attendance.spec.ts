import { allowLocation, ids, locations, makePersonalState, mockEmployeeAttendance } from '../attendance/fixtures';
import { expect, test } from '../auth/fixtures';

test('no confirma ni encola una salida temporal cuando el navegador está sin conexión', async ({ page, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: ids.day,
      dayStatus: 'OPEN',
      operationalState: 'WORKING',
      availableMovements: ['TEMPORARY_EXIT'],
      serverTime: '2030-01-15T16:00:00.000Z',
    }),
  });
  await allowLocation(page.context());
  await page.goto('/employee');

  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();
  // El interceptor global de fixtures puede responder aunque el contexto esté
  // offline; abortar sólo este POST evita fabricar un éxito en este escenario.
  await page.route('**/api/attendance/me/movements', route => route.abort('connectionfailed'));
  await page.context().setOffline(true);
  try {
    await page.getByRole('button', { name: 'Registrar salida temporal', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
    await dialog.getByLabel('Motivo').fill('Sin conexión');
    await dialog.getByRole('button', { name: 'Registrar salida', exact: true }).click();

    await expect(page.getByText('Sin conexión. Necesitas internet para registrar asistencia; no se guardó ningún registro local.', { exact: true })).toBeVisible();
    await expect(page.getByText('En jornada', { exact: true })).toBeVisible();
    await expect(page.getByText('Salida temporal registrado correctamente.', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Motivo de salida temporal' }).getByLabel('Motivo')).toHaveValue('Sin conexión');
    expect(fixture.movementRequests).toHaveLength(0);
    expect(fixture.history.effective?.movements).toHaveLength(0);
  } finally {
    if (!page.isClosed()) {
      await page.unroute('**/api/attendance/me/movements');
      await page.context().setOffline(false);
    }
  }
  await expect(page.getByText('En jornada', { exact: true })).toBeVisible();
  expect(fixture.movementRequests).toHaveLength(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.includes('movement')))).toHaveLength(0);
});

test('recupera la conexión y permite un nuevo intento confirmado por el backend', async ({ page, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: ids.day,
      dayStatus: 'OPEN',
      operationalState: 'WORKING',
      availableMovements: ['TEMPORARY_EXIT'],
      serverTime: '2030-01-15T16:00:00.000Z',
    }),
  });
  await allowLocation(page.context());
  await page.goto('/employee');

  let networkAttempts = 0;
  await page.route('**/api/attendance/me/movements', async route => {
    networkAttempts += 1;
    await route.abort('connectionfailed');
  });
  try {
    await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Registrar salida temporal', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
    await dialog.getByLabel('Motivo').fill('Reintento posterior');
    await dialog.getByRole('button', { name: 'Registrar salida', exact: true }).click();
    await expect(page.getByText('No fue posible registrar la asistencia. Revisa tu conexión e intenta nuevamente.', { exact: true })).toBeVisible();
    const retryDialog = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
    await expect(retryDialog.getByLabel('Motivo')).toHaveValue('Reintento posterior');
    const attemptsBeforeRetry = networkAttempts;
    if (!page.isClosed()) await page.unroute('**/api/attendance/me/movements');
    await page.context().setGeolocation({ latitude: locations.secondOffice.latitude, longitude: locations.secondOffice.longitude, accuracy: locations.secondOffice.accuracyMeters });
    await retryDialog.getByRole('button', { name: 'Registrar salida', exact: true }).click();
    await expect(page.getByText('En salida temporal', { exact: true })).toBeVisible();
    expect(networkAttempts).toBe(attemptsBeforeRetry);
    expect(fixture.movementRequests).toHaveLength(1);
    expect(fixture.movementRequests[0]?.input.reason).toBe('Reintento posterior');
    expect(fixture.movementRequests[0]?.input.location.accuracyMeters).toBe(locations.secondOffice.accuracyMeters);
  } finally {
    if (!page.isClosed()) await page.unroute('**/api/attendance/me/movements');
  }
});
