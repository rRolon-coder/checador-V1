import { allowLocation, expect, ids, locations, makePersonalState, mockEmployeeAttendance, sessions, test } from './fixtures';

const workingState = makePersonalState({
  dayId: ids.day, dayStatus: 'OPEN', operationalState: 'WORKING', availableMovements: ['TEMPORARY_EXIT'],
  scheduledStartAt: '2030-01-15T15:00:00.000Z', scheduledEndAt: '2030-01-15T23:00:00.000Z', serverTime: '2030-01-15T16:00:00.000Z',
});

test('valida el motivo y registra una salida temporal con ubicación y CSRF', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, { initialState: workingState });
  await allowLocation(context, locations.office);
  await page.goto('/employee');
  await page.getByRole('button', { name: 'Registrar salida temporal', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
  const submit = dialog.getByRole('button', { name: 'Registrar salida', exact: true });
  await expect(submit).toBeDisabled();
  await dialog.getByLabel('Motivo').fill('Trámite personal');
  await expect(submit).toBeEnabled();
  await submit.click();

  await expect(page.getByText('Salida temporal registrado correctamente.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finalizar salida temporal', exact: true })).toBeVisible();
  const request = fixture.movementRequests[0];
  expect(request?.input).toEqual({ type: 'TEMPORARY_EXIT', reason: 'Trámite personal', location: locations.office });
  expect(request?.csrfToken).toBe(sessions.employee.csrfToken);
  expect(request?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  expect(fixture.state.operationalState).toBe('ON_PERMISSION');
});

test('registra dos ciclos de salida y regreso con claves y ubicaciones independientes', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, { initialState: workingState });
  await allowLocation(context, locations.office);
  await page.goto('/employee');

  await registerExit(page, 'Primera salida');
  await page.getByRole('button', { name: 'Finalizar salida temporal', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();
  await allowLocation(context, locations.secondOffice);

  await registerExit(page, 'Segunda salida');
  await page.getByRole('button', { name: 'Finalizar salida temporal', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();

  expect(fixture.movementRequests).toHaveLength(4);
  expect(fixture.movementRequests[0]?.input.type).toBe('TEMPORARY_EXIT');
  expect(fixture.movementRequests[1]?.input.type).toBe('TEMPORARY_RETURN');
  expect(fixture.movementRequests[2]?.input.type).toBe('TEMPORARY_EXIT');
  expect(fixture.movementRequests[3]?.input.type).toBe('TEMPORARY_RETURN');
  expect(new Set(fixture.movementRequests.map(request => request.idempotencyKey)).size).toBe(4);
  expect(fixture.movementRequests[0]?.input.location).toEqual(locations.office);
  expect(fixture.movementRequests[1]?.input.location).toEqual(locations.office);
  expect(fixture.movementRequests[2]?.input.location).toEqual(locations.secondOffice);
  expect(fixture.movementRequests[3]?.input.location).toEqual(locations.secondOffice);
  expect(fixture.state.operationalState).toBe('WORKING');
  await page.getByRole('link', { name: 'Historial' }).click();
  await expect(page.getByText('Primera salida', { exact: true })).toBeVisible();
  await expect(page.getByText('Segunda salida', { exact: true })).toBeVisible();
});

async function registerExit(page: import('@playwright/test').Page, reason: string) {
  await page.getByRole('button', { name: 'Registrar salida temporal', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
  await dialog.getByLabel('Motivo').fill(reason);
  await dialog.getByRole('button', { name: 'Registrar salida', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Finalizar salida temporal', exact: true })).toBeVisible();
}
