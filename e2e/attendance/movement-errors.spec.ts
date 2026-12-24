import { allowLocation, expect, locations, makePersonalState, mockEmployeeAttendance, test } from './fixtures';

test('presenta el rechazo por zona y permite un reintento manual sin éxito falso', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks);
  fixture.failNextMovement('OUTSIDE_AUTHORIZED_ZONE', 'La ubicación no pertenece a una zona autorizada.');
  await allowLocation(context, locations.office);
  await page.goto('/employee');

  await page.getByRole('button', { name: 'Entrar en jornada', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Ubícate en tu zona autorizada para registrar el movimiento.');
  await expect(page.getByRole('heading', { name: 'Registra tu entrada' })).toBeVisible();
  expect(fixture.movementRequests).toHaveLength(1);

  await page.getByRole('button', { name: 'Entrar en jornada', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();
  expect(fixture.movementRequests).toHaveLength(2);
  expect(fixture.movementRequests[0]?.idempotencyKey).not.toBe(fixture.movementRequests[1]?.idempotencyKey);
});

test('conserva el motivo de una salida temporal después de un conflicto recuperable', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, {
    initialState: makePersonalState({
      dayId: '00000000-0000-4000-8000-000000000502', dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT'],
      scheduledStartAt: '2030-01-15T15:00:00.000Z', scheduledEndAt: '2030-01-15T23:00:00.000Z', serverTime: '2030-01-15T16:00:00.000Z',
    }),
  });
  fixture.failNextMovement('ATTENDANCE_CONFLICT', 'La jornada cambió.');
  await allowLocation(context, locations.office);
  await page.goto('/employee');

  await page.getByRole('button', { name: 'Registrar salida temporal', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
  await dialog.getByLabel('Motivo').fill('Asunto personal');
  await dialog.getByRole('button', { name: 'Registrar salida', exact: true }).click();

  const reopened = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
  await expect(reopened.getByLabel('Motivo')).toHaveValue('Asunto personal');
  await expect(page.getByRole('alert')).toContainText('La jornada cambió');
  expect(fixture.movementRequests).toHaveLength(1);

  await reopened.getByRole('button', { name: 'Registrar salida', exact: true }).click();
  await expect(page.getByText('Salida temporal registrado correctamente.', { exact: true })).toBeVisible();
  expect(fixture.movementRequests).toHaveLength(2);
  expect(fixture.movementRequests[1]?.input.reason).toBe('Asunto personal');
});
