import { readFile } from 'node:fs/promises';

import { expect, makeReportRow, mockReports, test } from './fixtures';

test('genera un XLSX real con encabezados y registros del reporte', async ({ page, apiMocks }) => {
  const fixture = mockReports(apiMocks, { rows: [makeReportRow('OVERTIME_ESTIMATES')] });
  await page.goto('/admin/reports');
  await page.getByRole('tab', { name: 'Estimaciones de horas extra', exact: true }).click();
  await page.getByLabel('Fecha inicial').fill('2030-01-01');
  await page.getByLabel('Fecha final').fill('2030-01-31');
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('656.25');

  await page.getByRole('button', { name: 'Extraer datos', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Descargar Excel', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  const path = await download.path();
  expect(path).not.toBeNull();
  if (path === null) throw new Error('Playwright no proporcionó la ruta temporal de la descarga.');
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await readFile(path));
  const sheet = workbook.getWorksheet('Estimaciones de horas extra');
  expect(sheet).toBeDefined();
  expect(sheet?.getCell('A4').text).toContain('Estimaciones de horas extra');
  expect(sheet?.getRow(8).getCell(1).text).toBe('Fecha');
  expect(sheet?.getRow(9).values).toEqual(expect.arrayContaining(['Ana Reportes']));
  expect(sheet?.getRow(9).values).toEqual(expect.arrayContaining([656.25]));
  expect(fixture.requests.filter(request => request.includes('pageSize=100'))).toHaveLength(1);
});
