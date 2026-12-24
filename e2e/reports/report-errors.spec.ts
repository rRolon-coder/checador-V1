import { expect, mockReports, test } from './fixtures';

test('presenta el error del reporte y recupera la consulta en un nuevo intento', async ({ page, apiMocks }) => {
  const fixture = mockReports(apiMocks);
  fixture.failNextReport({ status: 503, code: 'REPORT_SERVICE_UNAVAILABLE', message: 'El servicio de reportes no está disponible.' });
  await page.goto('/admin/reports');
  await page.getByLabel('Fecha inicial').fill('2030-01-01');
  await page.getByLabel('Fecha final').fill('2030-01-31');
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('El servicio de reportes no está disponible.');
  await page.getByLabel('Fecha inicial').fill('2030-02-01');
  await page.getByLabel('Fecha final').fill('2030-02-28');
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Ana Reportes');
  expect(fixture.requests).toHaveLength(2);
});
