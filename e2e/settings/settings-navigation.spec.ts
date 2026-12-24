import { expect, mockSettings, test } from './fixtures';

test('navega entre configuración general, horarios y zonas con una sesión ADMIN', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  await page.goto('/admin/settings');

  const tabs = page.getByRole('tablist', { name: 'Configuración' });
  await expect(tabs.getByRole('tab', { name: 'Configuración general' })).toHaveAttribute('aria-selected', 'true');
  const generalPanel = page.getByRole('tabpanel', { name: 'Configuración general' });
  await expect(generalPanel.getByRole('heading', { name: 'Asistencia y tolerancias' })).toBeVisible();
  await expect(generalPanel.getByRole('spinbutton', { name: 'Tolerancia de entrada tardía minutos' })).toHaveValue('10');

  await tabs.getByRole('tab', { name: 'Horarios laborales' }).click();
  await expect(tabs.getByRole('tab', { name: 'Horarios laborales' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Horarios laborales disponibles' })).toBeVisible();
  await expect(page.getByText('Horario central', { exact: true })).toBeVisible();

  await tabs.getByRole('tab', { name: 'Zonas autorizadas' }).click();
  await expect(tabs.getByRole('tab', { name: 'Zonas autorizadas' })).toHaveAttribute('aria-selected', 'true');
  const zonesPanel = page.getByRole('tabpanel', { name: 'Zonas autorizadas' });
  await expect(zonesPanel.getByRole('heading', { name: 'Zonas activas' })).toBeVisible();
  await expect(zonesPanel.getByText('Oficina central', { exact: true })).toBeVisible();
});

test('cambia de pestaña con el teclado y conserva la pestaña activa', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  await page.goto('/admin/settings');
  const general = page.getByRole('tab', { name: 'Configuración general' });
  await general.focus();
  await general.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Horarios laborales' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Horarios laborales' }).press('End');
  await expect(page.getByRole('tab', { name: 'Zonas autorizadas' })).toHaveAttribute('aria-selected', 'true');
});
