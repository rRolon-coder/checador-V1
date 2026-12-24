import { expect, ids, makeReportRow, mockReports, test } from './fixtures';

test('aplica filtros de trabajador, fechas y estado sin enviar parámetros pendientes', async ({ page, apiMocks }) => {
  const fixture = mockReports(apiMocks, { rows: [makeReportRow('ATTENDANCE')] });
  await page.goto('/admin/reports');
  await page.getByRole('combobox', { name: 'Trabajador', exact: true }).click();
  await page.getByRole('option', { name: 'EMP-701 · Ana Reportes', exact: true }).click();
  await page.getByRole('button', { name: /Filtros avanzados/ }).click();
  await page.getByRole('combobox', { name: 'Estado laboral', exact: true }).click();
  await page.getByRole('option', { name: 'Activo', exact: true }).click();
  await page.getByLabel('Fecha inicial').fill('2030-01-01');
  await page.getByLabel('Fecha final').fill('2030-01-31');
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Ana Reportes');

  const request = fixture.requests.at(-1);
  expect(request).toContain(`employeeId=${ids.employee}`);
  expect(request).toContain('laborStatus=ACTIVE');
  expect(request).toContain('from=2030-01-01');
  expect(request).toContain('to=2030-01-31');
});

test('rechaza un rango invertido sin consultar el reporte y permite limpiar filtros', async ({ page, apiMocks }) => {
  const fixture = mockReports(apiMocks);
  await page.goto('/admin/reports');
  await page.getByLabel('Fecha inicial').fill('2030-02-01');
  await page.getByLabel('Fecha final').fill('2030-01-31');
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  expect(await page.getByLabel('Fecha final').evaluate((element) => (element as HTMLInputElement).validity.valid)).toBe(false);
  expect(fixture.requests).toHaveLength(0);
  await page.getByRole('button', { name: 'Limpiar filtros', exact: true }).click();
  await expect(page.getByLabel('Fecha inicial')).toHaveValue('');
  await expect(page.getByLabel('Fecha final')).toHaveValue('');
});
