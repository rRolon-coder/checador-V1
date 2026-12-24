import { expect, makeReportRow, mockReports, test } from './fixtures';

test('pagina los reportes conservando la consulta aplicada', async ({ page, apiMocks }) => {
  const rows = Array.from({ length: 21 }, (_, index) => makeReportRow('ATTENDANCE', index + 1));
  const fixture = mockReports(apiMocks, { rows });
  await page.goto('/admin/reports');
  await page.getByLabel('Fecha inicial').fill('2030-01-01');
  await page.getByLabel('Fecha final').fill('2030-01-31');
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  await expect(page.getByText('Página 1 de 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Página siguiente', exact: true }).click();
  await expect(page.getByText('Página 2 de 2', { exact: true })).toBeVisible();
  await expect(page.getByRole('table')).toContainText('Trabajador 21');
  expect(fixture.requests.filter(request => request.includes('/api/analytics/reports/ATTENDANCE?')).some(request => request.includes('page=2&pageSize=20'))).toBe(true);
});
