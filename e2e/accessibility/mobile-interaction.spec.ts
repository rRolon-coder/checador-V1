import { expect, test } from '../auth/fixtures';
import { mockEmployeeAttendance } from '../attendance/fixtures';

test.use({ viewport: { width: 390, height: 844 } });

test('mantiene visibles las acciones principales del trabajador en un viewport móvil', async ({ page, apiMocks }) => {
  mockEmployeeAttendance(apiMocks);
  await page.goto('/employee');
  await expect(page.getByRole('button', { name: 'Entrar en jornada', exact: true })).toBeVisible();
  await page.locator('summary[aria-label="Menú de cuenta"]').click();
  const notifications = page.getByRole('region', { name: 'Notificaciones' });
  await expect(notifications).toBeVisible();
  const dimensions = await page.locator('body').evaluate((body) => ({
    scrollWidth: body.scrollWidth,
    clientWidth: body.clientWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
});
