import { expect, mockOvertimeAdmin, test } from './fixtures';

test('consulta balances, periodos y estimaciones de horas extra con sus datos oficiales', async ({ page, apiMocks }) => {
  const fixture = mockOvertimeAdmin(apiMocks);
  await page.goto('/admin/attendance');
  await page.getByRole('button', { name: 'Horas extra', exact: true }).click();

  const balances = page.getByRole('region', { name: 'Tabla de balances' });
  await expect(balances).toContainText('Trabajador E2E');
  await expect(balances).toContainText('10 h');
  await page.getByRole('button', { name: 'Periodos', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Tabla de periods' })).toContainText('Cierre automático');
  await page.getByRole('button', { name: 'Estimaciones', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Tabla de estimates' })).toContainText('656.25');
  expect(fixture.queries.some(query => query.includes('/api/overtime/balances?page=1&pageSize=10'))).toBe(true);
  expect(fixture.queries.some(query => query.includes('/api/overtime/periods?page=1&pageSize=10'))).toBe(true);
  expect(fixture.queries.some(query => query.includes('/api/overtime/estimates?page=1&pageSize=10'))).toBe(true);
});

test('envía el filtro de trabajador sólo a la consulta activa de periodos', async ({ page, apiMocks }) => {
  const fixture = mockOvertimeAdmin(apiMocks);
  await page.goto('/admin/attendance');
  await page.getByRole('button', { name: 'Horas extra', exact: true }).click();
  await page.getByRole('button', { name: 'Periodos', exact: true }).click();
  await page.getByRole('combobox', { name: 'Trabajador', exact: true }).click();
  await page.getByRole('option', { name: /Trabajador E2E · EMP-501/ }).click();
  await expect(page.getByRole('region', { name: 'Tabla de periods' })).toContainText('Cierre automático');
  expect(fixture.queries.some(query => query.includes('employeeId=00000000-0000-4000-8000-000000000501'))).toBe(true);
});
