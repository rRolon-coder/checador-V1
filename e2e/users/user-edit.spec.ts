import { expect, ids, jsonResponse, mockUserManagement, sessions, test, users } from './fixtures';

test('edita el nombre visible de la cuenta mediante el endpoint de usuarios', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let body: unknown;
  let displayName = 'Ana Cuenta';
  apiMocks.set('GET /api/users', route => jsonResponse(route, 200, {
    users: [
      { ...users.admin },
      { ...users.employee, displayName },
      { ...users.auditor },
      { ...users.disabled },
    ],
  }));
  apiMocks.set(`PATCH /api/users/${ids.user}`, async route => {
    body = JSON.parse(route.request().postData() ?? '{}');
    displayName = 'Ana Cuenta Nueva';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: ids.user, username: 'ana-cuenta-e2e', displayName: 'Ana Cuenta Nueva', enabled: true,
      mustChangePassword: false, roles: ['EMPLOYEE'], createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-15T15:00:00.000Z',
    }) });
  });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Editar cuenta: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Editar nombre visible' }).click();
  await dialog.getByLabel('Nombre visible de la cuenta').fill('Ana Cuenta Nueva');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();

  await expect(dialog).toHaveCount(0);
  const table = page.getByRole('table', { name: 'Cuentas registradas' });
  await expect(table).toContainText('Ana Pérez');
  await expect(table).not.toContainText('Ana Cuenta Nueva');
  await page.getByRole('button', { name: 'Editar cuenta: ana-cuenta-e2e' }).click();
  const updatedDialog = page.getByRole('dialog', { name: 'Ana Cuenta Nueva' });
  await expect(updatedDialog.getByRole('heading', { name: 'Ana Cuenta Nueva' })).toBeVisible();
  await updatedDialog.getByRole('button', { name: 'Cancelar' }).click();
  expect(body).toEqual({ displayName: 'Ana Cuenta Nueva', enabled: true, roles: ['EMPLOYEE'] });
});

test('deshabilita la cuenta sin cambiar el estado laboral', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let body: unknown;
  apiMocks.set(`PATCH /api/users/${ids.user}`, async route => {
    body = JSON.parse(route.request().postData() ?? '{}');
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: ids.user, username: 'ana-cuenta-e2e', displayName: 'Ana Cuenta', enabled: false,
      mustChangePassword: false, roles: ['EMPLOYEE'], createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-15T15:00:00.000Z',
    }) });
  });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Administrar acceso: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await dialog.getByRole('combobox', { name: 'Selecciona una opción para el usuario' }).click();
  await page.getByRole('option', { name: 'Deshabilitar cuenta', exact: true }).click();
  page.once('dialog', dialogEvent => void dialogEvent.accept());
  await dialog.getByRole('button', { name: 'Confirmar' }).click();

  await expect(dialog).toHaveCount(0);
  expect(body).toEqual({ enabled: false });
});

test('restablece la contraseña temporal con identificador y CSRF correctos', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let body: unknown;
  let csrf = '';
  apiMocks.set(`POST /api/users/${ids.user}/reset-password`, async route => {
    body = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 204 });
  });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Restablecer contraseña: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Restablecer contraseña' });
  await dialog.getByLabel('Nueva contraseña temporal', { exact: true }).fill('nueva-temporal-123');
  await dialog.getByRole('button', { name: 'Restablecer' }).click();

  await expect(dialog.getByRole('status')).toContainText('Contraseña temporal restablecida.');
  expect(body).toEqual({ temporaryPassword: 'nueva-temporal-123' });
  expect(csrf).toBe(sessions.admin.csrfToken);
});

test('revoca sesiones de la cuenta sin cambiar su habilitación', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let csrf = '';
  apiMocks.set(`POST /api/users/${ids.user}/revoke-sessions`, async route => {
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 204 });
  });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Administrar acceso: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await dialog.getByRole('combobox', { name: 'Selecciona una opción para el usuario' }).click();
  await page.getByRole('option', { name: 'Revocar sesiones', exact: true }).click();
  page.once('dialog', dialogEvent => void dialogEvent.accept());
  await dialog.getByRole('button', { name: 'Confirmar' }).click();

  await expect(dialog).toHaveCount(0);
  expect(csrf).toBe(sessions.admin.csrfToken);
});
