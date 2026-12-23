import { expect, mockAdminLanding, mockCurrentSession, mockEmployeeLanding, sessions, test } from './fixtures';

test('redirige ADMIN a la pantalla administrativa inicial', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.admin);
  mockAdminLanding(apiMocks);

  await page.goto('/login');

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Estado actual de personal' })).toBeVisible();
});

test('redirige ADMIN + EMPLOYEE a la pantalla administrativa por prioridad de ADMIN', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.combined);
  mockAdminLanding(apiMocks);

  await page.goto('/login');

  await expect(page).toHaveURL(/\/$/);
});

test('redirige EMPLOYEE a su pantalla de asistencia', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.employee);
  mockEmployeeLanding(apiMocks);

  await page.goto('/login');

  await expect(page).toHaveURL(/\/employee$/);
  await expect(page.getByRole('heading', { name: 'Registra tu entrada' })).toBeVisible();
});

test('redirige AUDITOR a su panel autorizado', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.auditor);

  await page.goto('/login');

  await expect(page).toHaveURL(/\/auditor$/);
  await expect(page.getByRole('heading', { name: 'Datos para auditoría' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Extraer datos' })).toBeVisible();
});

test('deniega el acceso directo de EMPLOYEE a una ruta administrativa', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.employee);

  await page.goto('/admin/users');

  await expect(page).toHaveURL(/\/access-denied$/);
  await expect(page.getByRole('heading', { name: 'Acceso denegado' })).toBeVisible();
  await expect(page.getByText('No tienes permisos para consultar esta sección.')).toBeVisible();
});

test('deniega el acceso directo de AUDITOR a administración y permite volver a su inicio', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.auditor);

  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/access-denied$/);
  await page.getByRole('link', { name: 'Volver al inicio' }).click();

  await expect(page).toHaveURL(/\/auditor$/);
  await expect(page.getByRole('heading', { name: 'Datos para auditoría' })).toBeVisible();
});

test('redirige una ruta protegida al login cuando no existe sesión', async ({ page }) => {
  await page.goto('/admin/users');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Inicia sesión' })).toBeVisible();
});
