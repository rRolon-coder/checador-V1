import { expect, test } from '../auth/fixtures';
import { mockEmployeeAttendance } from '../attendance/fixtures';

test('permite completar el inicio de sesión mediante teclado y conserva nombres accesibles', async ({ page, apiMocks }) => {
  await page.goto('/login');
  const username = page.getByLabel('Usuario');
  const password = page.getByLabel('Contraseña', { exact: true });
  await username.focus();
  await username.fill('employee-e2e');
  await username.press('Tab');
  await expect(password).toBeFocused();
  await password.fill('password-e2e');
  await password.press('Tab');
  await expect(page.getByRole('button', { name: 'Mostrar contraseña' })).toBeFocused();
  await page.getByRole('button', { name: 'Mostrar contraseña' }).press('Enter');
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).press('Enter');
  await expect(password).toHaveAttribute('type', 'password');
  expect(apiMocks.has('POST /api/auth/login')).toBe(false);
});

test('mantiene accesibles las acciones principales del trabajador mediante teclado', async ({ page, apiMocks }) => {
  mockEmployeeAttendance(apiMocks);
  await page.goto('/employee');
  const accountMenu = page.locator('summary[aria-label="Menú de cuenta"]');
  await accountMenu.focus();
  await accountMenu.press('Enter');
  await expect(page.getByRole('region', { name: 'Notificaciones' })).toBeVisible();
  await accountMenu.press('Enter');
  await expect(page.getByRole('region', { name: 'Notificaciones' })).toHaveCount(0);
  await expect(accountMenu).toBeFocused();
  await page.getByRole('button', { name: 'Entrar en jornada', exact: true }).focus();
  await expect(page.getByRole('button', { name: 'Entrar en jornada', exact: true })).toBeFocused();
});
