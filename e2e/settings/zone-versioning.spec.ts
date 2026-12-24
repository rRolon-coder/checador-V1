import { expect, mockSettings, test, zoneSaved } from './fixtures';

test('crea una versión de zona y conserva el historial tras editar', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let payload: unknown;
  apiMocks.set('POST /api/zones/00000000-0000-4000-8000-000000000405/versions', async route => {
    payload = JSON.parse(route.request().postData() ?? '{}');
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(zoneSaved) });
  });
  await page.goto('/admin/settings');
  await page.getByRole('tab', { name: 'Zonas autorizadas' }).click();
  await page.getByRole('button', { name: 'Editar zona: Oficina central' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar zona' });
  await dialog.getByLabel('Nombre de la zona').fill('Sucursal norte');
  await dialog.getByLabel('Latitud').fill('19.5');
  await dialog.getByLabel('Radio permitido en metros').fill('100');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toContainText('Zona guardada');
  expect(payload).toEqual(expect.objectContaining({ name: 'Sucursal norte', latitude: '19.5', longitude: '-99.133209', radiusMeters: '100', enabled: true }));
});

test('pide confirmación para deshabilitar una zona sin eliminarla', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let deactivations = 0;
  apiMocks.set('POST /api/zones/00000000-0000-4000-8000-000000000405/deactivate', async route => { deactivations += 1; await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(zoneSaved) }); });
  await page.goto('/admin/settings');
  await page.getByRole('tab', { name: 'Zonas autorizadas' }).click();
  await page.getByRole('button', { name: 'Editar zona: Oficina central' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar zona' });
  await dialog.getByRole('switch', { name: 'Zona habilitada' }).uncheck();
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  const confirmation = page.getByRole('dialog', { name: 'Desactivar zona' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancelar' }).click();
  expect(deactivations).toBe(0);
  await expect(dialog).toBeVisible();
});
