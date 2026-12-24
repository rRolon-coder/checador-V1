import { readFile } from 'node:fs/promises';

import { expect, makeReportRow, mockReports, test } from './fixtures';

test('genera y descarga un PDF real del reporte consultado', async ({ page, apiMocks }) => {
  const fixture = mockReports(apiMocks, { rows: [makeReportRow('ATTENDANCE')] });
  await page.goto('/admin/reports');
  await page.getByLabel('Fecha inicial').fill('2030-01-01');
  await page.getByLabel('Fecha final').fill('2030-01-31');
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Ana Reportes');

  await page.getByRole('button', { name: 'Extraer datos', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Descargar PDF', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/ON_TIME_Reporte_Asistencia_2030-01-01_al_2030-01-31\.pdf$/);
  const path = await download.path();
  expect(path).not.toBeNull();
  if (path === null) throw new Error('Playwright no proporcionó la ruta temporal de la descarga.');
  const bytes = await readFile(path);
  expect(bytes.byteLength).toBeGreaterThan(0);
  expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
  expect(fixture.requests.filter(request => request.includes('pageSize=100'))).toHaveLength(1);
});
