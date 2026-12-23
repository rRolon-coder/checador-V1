import { expect, ids, mockUserManagement, sessions, test } from './fixtures';

test('habilita una cuenta deshabilitada usando el accountId y no el employeeId', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let body: unknown;
  let csrf = '';
  apiMocks.set(`PATCH /api/users/${ids.disabledUser}`, async route => {
    body = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: ids.disabledUser, username: 'cuenta-deshabilitada-e2e', displayName: 'Cuenta deshabilitada', enabled: true,
      mustChangePassword: false, roles: ['EMPLOYEE'], createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-15T15:00:00.000Z',
    }) });
  });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Administrar acceso: cuenta-deshabilitada-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await dialog.getByRole('combobox', { name: 'Selecciona una opción para el usuario' }).click();
  await page.getByRole('option', { name: 'Habilitar cuenta', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirmar' }).click();

  await expect(dialog).toHaveCount(0);
  expect(body).toEqual({ enabled: true });
  expect(csrf).toBe(sessions.admin.csrfToken);
});
