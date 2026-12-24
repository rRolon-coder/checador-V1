import { allowLocation, expect, locations, makePersonalState, mockEmployeeAttendance, test } from './fixtures';

test('agrupa en el historial personal los movimientos registrados y conserva su orden', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, { initialState: makePersonalState() });
  await allowLocation(context, locations.office);
  await page.goto('/employee');

  await page.getByRole('button', { name: 'Entrar en jornada', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Registrar salida temporal', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
  await dialog.getByLabel('Motivo').fill('Trámite de historial');
  await dialog.getByRole('button', { name: 'Registrar salida', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Finalizar salida temporal', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Historial' }).click();
  await expect(page.getByRole('heading', { name: 'Historial de asistencia' })).toBeVisible();
  await expect(page.getByText('Entrada a jornada', { exact: true })).toBeVisible();
  await expect(page.getByText('Salida temporal', { exact: true })).toBeVisible();
  await expect(page.getByText('Trámite de historial', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  expect(fixture.movementRequests).toHaveLength(2);
});

test('permite filtrar el historial personal por tipo de movimiento sin consultar otro trabajador', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks, { initialState: makePersonalState() });
  await allowLocation(context);
  await page.goto('/employee');
  await page.getByRole('button', { name: 'Entrar en jornada', exact: true }).click();
  await page.getByRole('link', { name: 'Historial' }).click();
  await expect(page.getByRole('heading', { name: 'Historial de asistencia' })).toBeVisible();

  const movementSelect = page.getByRole('combobox', { name: 'Tipo de movimiento' });
  await movementSelect.click();
  await page.getByRole('option', { name: 'Entrada a jornada', exact: true }).click();
  const movementRegion = page.getByRole('region', { name: /Movimientos del/ });
  await expect(movementRegion.getByText('Entrada a jornada', { exact: true })).toBeVisible();
  await expect(movementRegion.getByRole('listitem')).toHaveCount(1);
  await expect(movementRegion).not.toContainText('Salida temporal');
  expect(fixture.state.employeeId).toBe('00000000-0000-4000-8000-000000000501');
});
