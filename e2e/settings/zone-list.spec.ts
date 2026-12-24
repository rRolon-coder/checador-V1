import { expect, mockSettings, test } from './fixtures';

test('presenta la zona vigente con coordenadas, radio, estado y versión', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  await page.goto('/admin/settings');
  await page.getByRole('tab', { name: 'Zonas autorizadas' }).click();
  const table = page.getByRole('table');
  await expect(table).toContainText('Oficina central');
  await expect(table).toContainText('19.432608');
  await expect(table).toContainText('-99.133209');
  await expect(table).toContainText('75 m');
  await expect(table).toContainText('Habilitada');
  await expect(table).toContainText('2da versión');
});

test('carga el historial de versiones de la zona y separa la versión anterior', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  await page.goto('/admin/settings');
  await page.getByRole('tab', { name: 'Zonas autorizadas' }).click();
  await page.getByRole('button', { name: 'Editar zona: Oficina central' }).click();
  const dialog = page.getByRole('dialog', { name: 'Editar zona' });
  await dialog.getByText('Historial de versiones').click();
  const currentHeading = dialog.getByRole('heading', { name: 'Versión 2 · Vigente', exact: true });
  const previousHeading = dialog.getByRole('heading', { name: 'Versión 1 · Anterior', exact: true });
  await expect(currentHeading).toBeVisible();
  await expect(previousHeading).toBeVisible();

  const currentVersion = currentHeading.locator('..');
  const previousVersion = previousHeading.locator('..');
  await expect(currentVersion.getByText('19.432608, -99.133209', { exact: true })).toBeVisible();
  await expect(currentVersion.getByText('75 metros', { exact: true })).toBeVisible();
  await expect(previousVersion.getByText('19.4, -99.2', { exact: true })).toBeVisible();
  await expect(previousVersion.getByText('50 metros', { exact: true })).toBeVisible();
});
