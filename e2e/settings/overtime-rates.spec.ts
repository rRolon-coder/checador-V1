import { expect, mockSettings, test } from './fixtures';

test('guarda una tarifa decimal independiente de la configuración laboral', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let payload: unknown;
  let csrf = '';
  apiMocks.set('POST /api/settings/overtime-rate', async route => {
    payload = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: '00000000-0000-4000-8000-000000000421', currency: 'MXN', hourlyRate: '150.25', effectiveFromDate: '2030-01-16' }) });
  });
  await page.goto('/admin/settings');
  const rate = page.getByLabel('Importe por hora');
  await expect(rate).toHaveValue('125.50');
  await expect(page.getByRole('button', { name: 'Guardar tarifa' })).toBeEnabled();
  await rate.fill('150.25');
  await page.getByRole('button', { name: 'Guardar tarifa' }).click();
  await expect(page.getByText(/Tarifa guardada\. La versión entrará en vigor el 16\/01\/2030/)).toBeVisible();
  expect(payload).toEqual({ currency: 'MXN', hourlyRate: '150.25' });
  expect(csrf).toBe('a'.repeat(64));
  await expect(page.getByLabel('Tolerancia de entrada tardía')).toHaveValue('10');
});

test('rechaza una tarifa inválida sin enviar una escritura y conserva el importe', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let writes = 0;
  apiMocks.set('POST /api/settings/overtime-rate', async route => { writes += 1; await route.fulfill({ status: 500 }); });
  await page.goto('/admin/settings');
  const rate = page.getByLabel('Importe por hora');
  await rate.fill('0.00');
  await page.getByRole('button', { name: 'Guardar tarifa' }).click();
  await expect(page.getByRole('alert')).toContainText('La tarifa debe ser positiva');
  await expect(rate).toHaveValue('0.00');
  expect(writes).toBe(0);
});

test('abre y cierra los historiales de configuración y tarifas', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  await page.goto('/admin/settings');
  await page.getByRole('button', { name: 'Historial de configuración' }).click();
  const settingsHistory = page.getByRole('dialog', { name: 'Historial de configuración' });
  await expect(settingsHistory.getByText('Versión 2 · Vigente')).toBeVisible();
  await expect(settingsHistory.getByText('Versión 1 · Anterior')).toBeVisible();
  await settingsHistory.getByRole('button', { name: 'Cerrar historial' }).click();
  await page.getByRole('button', { name: 'Historial de tarifas' }).click();
  await expect(page.getByText('MXN 125.50')).toBeVisible();
  await expect(page.getByText(/Programada · 01\/02\/2030/)).toBeVisible();
  await page.getByRole('button', { name: 'Ocultar historial de tarifas' }).click();
});
