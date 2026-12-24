import { expect, makeReportRow, mockReports, reportCases, test } from './fixtures';

for (const [type, label] of reportCases) {
  test(`consulta el reporte ${label} con sus parámetros y columnas`, async ({ page, apiMocks }) => {
    const fixture = mockReports(apiMocks, { rows: [makeReportRow(type)] });
    await page.goto('/admin/reports');
    await page.getByRole('tab', { name: label, exact: true }).click();
    await page.getByLabel('Fecha inicial').fill('2030-01-01');
    await page.getByLabel('Fecha final').fill('2030-01-31');
    await page.getByRole('button', { name: 'Consultar', exact: true }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByRole('table')).toContainText('Ana Reportes');
    expect(fixture.requests.some(request => request.includes(`/api/analytics/reports/${type}?`))).toBe(true);
    expect(fixture.requests.some(request => request.includes('from=2030-01-01') && request.includes('to=2030-01-31'))).toBe(true);
  });
}
