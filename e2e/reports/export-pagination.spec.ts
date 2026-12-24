import { readFile } from 'node:fs/promises';

import { expect, makeReportRow, mockReports, test } from './fixtures';

test('exporta todas las páginas y no sólo la página visible', async ({ page, apiMocks }) => {
  const rows = Array.from({ length: 201 }, (_, index) => makeReportRow('ATTENDANCE', index + 1));
  const fixture = mockReports(apiMocks, { rows });
  await page.goto('/admin/reports');
  await page.getByLabel('Fecha inicial').fill('2030-01-01');
  await page.getByLabel('Fecha final').fill('2030-01-31');
  await page.getByRole('button', { name: 'Consultar', exact: true }).click();
  await expect(page.getByText('Página 1 de 11', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Extraer datos', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'Descargar Excel', exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).not.toBeNull();
  if (path === null) throw new Error('Playwright no proporcionó la ruta temporal de la descarga.');
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await readFile(path));
  const sheet = workbook.getWorksheet('Asistencia');
  expect(sheet).toBeDefined();
  if (sheet === undefined) throw new Error('No se encontró la hoja Asistencia en el XLSX.');

  // La estructura institucional ocupa las filas 4, 5, 6 y 8; las filas 1–3
  // reservan el logotipo y la fila 7 separa el encabezado de los datos.
  expect(sheet.getCell('A4').text).toContain('Reporte de Asistencia');
  expect(sheet.getRow(8).getCell(1).text).toBe('Fecha');
  expect(sheet.rowCount).toBe(rows.length + 8);
  expect(sheet.actualRowCount).toBe(rows.length + 4);

  const exportedNames = Array.from({ length: rows.length }, (_, index) => sheet.getRow(index + 9).getCell(3).text);
  const expectedNames = rows.map(row => row.employeeName).sort((left, right) => left.localeCompare(right, 'es-MX'));
  expect(exportedNames).toEqual(expectedNames);
  expect(exportedNames).toHaveLength(rows.length);
  expect(new Set(exportedNames).size).toBe(rows.length);
  const firstFixtureName = rows[0]?.employeeName;
  const middleFixtureName = rows[100]?.employeeName;
  const lastFixtureName = rows[200]?.employeeName;
  if (firstFixtureName === undefined || middleFixtureName === undefined || lastFixtureName === undefined) {
    throw new Error('El fixture de exportación no contiene las tres páginas esperadas.');
  }
  expect(exportedNames).toEqual(expect.arrayContaining([firstFixtureName, middleFixtureName, lastFixtureName]));

  const exportRequests = fixture.requests
    .filter(request => new URL(request).searchParams.get('pageSize') === '100')
    .map(request => {
      const params = new URL(request).searchParams;
      return {
        page: params.get('page'),
        pageSize: params.get('pageSize'),
        from: params.get('from'),
        to: params.get('to'),
      };
    });
  expect(exportRequests).toHaveLength(3);
  expect(new Set(exportRequests.map(request => request.page))).toEqual(new Set(['1', '2', '3']));
  for (const request of exportRequests) {
    expect(request.pageSize).toBe('100');
    expect(request.from).toBe('2030-01-01');
    expect(request.to).toBe('2030-01-31');
  }
});
