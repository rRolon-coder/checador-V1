import { expect, apiError, createSession, jsonResponse, mockAdminLanding, mockCurrentSession, sessions, test } from './fixtures';

test('redirige a cambio obligatorio y bloquea otras pantallas', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.forcedChange);

  await page.goto('/admin/users');

  await expect(page).toHaveURL(/\/change-password$/);
  await expect(page.getByRole('heading', { name: 'Cambiar contraseña' })).toBeVisible();
  await expect(page.getByText('Cambio obligatorio')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cuentas' })).toHaveCount(0);
});

test('valida la confirmación local sin solicitar el cambio al backend', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.forcedChange);
  let requests = 0;
  apiMocks.set('POST /api/auth/change-password', async (route) => {
    requests += 1;
    await jsonResponse(route, 200, createSession('ADMIN'));
  });

  await page.goto('/change-password');
  await page.getByLabel('Contraseña actual', { exact: true }).fill('current-password');
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('new-password-123');
  await page.getByLabel('Confirmar nueva contraseña', { exact: true }).fill('different-password-123');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();

  await expect(page.getByRole('alert')).toContainText('La confirmación no coincide.');
  expect(requests).toBe(0);
});

test('cambia la contraseña con CSRF y navega después del éxito', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.forcedChange);
  const updatedSession = createSession('ADMIN');
  mockAdminLanding(apiMocks);
  let csrf = '';
  apiMocks.set('POST /api/auth/change-password', async (route) => {
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    const body = JSON.parse(route.request().postData() ?? '{}') as { currentPassword?: unknown; newPassword?: unknown };
    expect(body.currentPassword).toBe('current-password');
    expect(body.newPassword).toBe('new-password-123');
    await jsonResponse(route, 200, updatedSession);
  });

  await page.goto('/change-password');
  await page.getByLabel('Contraseña actual', { exact: true }).fill('current-password');
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('new-password-123');
  await page.getByLabel('Confirmar nueva contraseña', { exact: true }).fill('new-password-123');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Estado actual de personal' })).toBeVisible();
  expect(csrf).toBe(sessions.forcedChange.csrfToken);
});

test('conserva el formulario y permite reintentar después de un error del backend', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.forcedChange);
  mockAdminLanding(apiMocks);
  let attempts = 0;
  apiMocks.set('POST /api/auth/change-password', (route) => {
    attempts += 1;
    return attempts === 1
      ? jsonResponse(route, 409, apiError('PASSWORD_POLICY_CONFLICT', 'La contraseña no cumple la política vigente.'))
      : jsonResponse(route, 200, createSession('ADMIN'));
  });

  await page.goto('/change-password');
  const current = page.getByLabel('Contraseña actual', { exact: true });
  const next = page.getByLabel('Nueva contraseña', { exact: true });
  const confirmation = page.getByLabel('Confirmar nueva contraseña', { exact: true });
  await current.fill('current-password');
  await next.fill('new-password-123');
  await confirmation.fill('new-password-123');
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();

  await expect(page.getByRole('alert')).toContainText('La contraseña no cumple la política vigente.');
  await expect(current).toHaveValue('current-password');
  await expect(next).toHaveValue('new-password-123');
  await expect(confirmation).toHaveValue('new-password-123');

  const save = page.getByRole('button', { name: 'Guardar contraseña' });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page).toHaveURL(/\/$/);
  expect(attempts).toBe(2);
});
