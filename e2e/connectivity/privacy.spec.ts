import { expect, mockLogout, sessions, test } from '../auth/fixtures';
import { mockEmployeeAttendance } from '../attendance/fixtures';

test('no deja credenciales ni información privada en el almacenamiento web al cerrar sesión', async ({ page, apiMocks }) => {
  mockEmployeeAttendance(apiMocks);
  mockLogout(apiMocks, sessions.employee);
  await page.goto('/employee');

  const beforeLogout = await page.evaluate(() => ({
    local: Object.entries(localStorage),
    session: Object.entries(sessionStorage),
  }));
  const serialized = JSON.stringify(beforeLogout);
  expect(serialized).not.toContain(sessions.employee.csrfToken);
  expect(serialized).not.toContain('password');

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Inicia sesión' })).toBeVisible();
  await expect(page.getByText(`Hola, ${sessions.employee.user.displayName}`, { exact: true })).toHaveCount(0);
  const afterLogout = await page.evaluate(() => ({ local: Object.entries(localStorage), session: Object.entries(sessionStorage) }));
  expect(JSON.stringify(afterLogout)).not.toContain(sessions.employee.csrfToken);
});
