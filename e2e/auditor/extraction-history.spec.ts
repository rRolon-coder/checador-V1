import { expect, makeExtractionPage, mockAuditor, test } from './fixtures';

test('presenta el historial de extracciones con responsable, periodo, estado y hash', async ({ page, apiMocks }) => {
  mockAuditor(apiMocks, { history: makeExtractionPage() });
  await page.goto('/auditor');
  await page.getByText('Historial de extracciones', { exact: true }).click();
  const record = page.locator('details.auditor-history-item');
  await record.locator('summary').click();
  await expect(record).toContainText('Generada');
  await expect(record).toContainText('2030-01-01 a 2030-01-15');
  await expect(record).toContainText('a'.repeat(64));
  await expect(record).toContainText('00000000-0000-4000-8000-000000000203');
});

test('presenta el estado vacío del historial sin inventar extracciones', async ({ page, apiMocks }) => {
  const empty = makeExtractionPage();
  const response = { ...empty, total: 0, items: [] };
  mockAuditor(apiMocks, { history: response });
  await page.goto('/auditor');
  await page.getByText('Historial de extracciones', { exact: true }).click();
  await expect(page.getByText('No hay extracciones registradas.', { exact: true })).toBeVisible();
  await expect(page.locator('details.auditor-history-item')).toHaveCount(0);
});
