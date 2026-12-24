import { expect, mockSettings, test, zoneSaved } from './fixtures';

test('crea una zona con coordenadas decimales, descripción y CSRF', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let payload: unknown;
  let csrf = '';
  apiMocks.set('POST /api/zones', async route => {
    payload = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(zoneSaved) });
  });
  await page.goto('/admin/settings');
  await page.getByRole('tab', { name: 'Zonas autorizadas' }).click();
  await page.getByRole('button', { name: '+ Agregar nueva zona' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva zona' });
  await dialog.getByLabel('Nombre de la zona').fill('Sucursal norte');
  await dialog.getByLabel('Descripción (opcional)').fill('Acceso lateral');
  await dialog.getByLabel('Latitud').fill('-19.4326');
  await dialog.getByLabel('Longitud').fill('99.1332');
  await dialog.getByLabel('Radio permitido en metros').fill('100');
  await dialog.getByRole('button', { name: 'Agregar zona' }).click();
  await expect(page.getByRole('status')).toContainText('Zona guardada');
  expect(payload).toEqual({ name: 'Sucursal norte', description: 'Acceso lateral', latitude: '-19.4326', longitude: '99.1332', radiusMeters: '100' });
  expect(csrf).toBe('a'.repeat(64));
});

test('rechaza una latitud fuera de rango sin escribir', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let writes = 0;
  apiMocks.set('POST /api/zones', async route => { writes += 1; await route.fulfill({ status: 500 }); });
  await page.goto('/admin/settings');
  await page.getByRole('tab', { name: 'Zonas autorizadas' }).click();
  await page.getByRole('button', { name: '+ Agregar nueva zona' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva zona' });
  await dialog.getByLabel('Nombre de la zona').fill('Zona inválida');
  await dialog.getByLabel('Latitud').fill('91');
  await dialog.getByLabel('Longitud').fill('-99');
  await dialog.getByLabel('Radio permitido en metros').fill('50');
  await dialog.getByRole('button', { name: 'Agregar zona' }).click();
  await expect(dialog.getByRole('alert')).toContainText('latitud');
  expect(writes).toBe(0);
});
