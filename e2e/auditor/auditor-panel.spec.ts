import { expect, mockAuditor, test } from './fixtures';

test('presenta el panel de auditor y valida periodos incompletos sin extraer', async ({ page, apiMocks }) => {
  const fixture = mockAuditor(apiMocks);
  await page.goto('/auditor');
  await expect(page.getByRole('heading', { name: 'Datos para auditoría' })).toBeVisible();
  await page.getByLabel('Fecha inicial').fill('2030-01-01');
  await page.getByRole('button', { name: 'Extraer datos', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Selecciona ambas fechas');
  expect(fixture.extractionBodies).toHaveLength(0);
});

test('descarga el ZIP de evidencia y envía filtros y CSRF', async ({ page, apiMocks }) => {
  const fixture = mockAuditor(apiMocks);
  await page.goto('/auditor');
  await page.getByLabel('Fecha inicial').fill('2030-01-01');
  await page.getByLabel('Fecha final').fill('2030-01-15');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Extraer datos', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('evidence-e2e.zip');
  await expect(page.getByRole('status')).toContainText('Archivo recibido');
  const path = await download.path();
  expect(path).not.toBeNull();
  expect(fixture.extractionBodies).toHaveLength(1);
  expect(fixture.extractionBodies[0]).toContain('2030-01-01');
  expect(fixture.extractionBodies[0]).toContain('2030-01-15');
});

test('presenta el error de extracción sin iniciar una descarga', async ({ page, apiMocks }) => {
  const fixture = mockAuditor(apiMocks);
  fixture.failNextExtraction({ status: 403, code: 'ACCESS_DENIED', message: 'No tienes autorización para extraer evidencia.' });
  await page.goto('/auditor');
  await page.getByRole('button', { name: 'Extraer datos', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('No tienes autorización para extraer evidencia.');
  expect(fixture.extractionBodies).toHaveLength(1);
});
