import { expect, jsonResponse, apiError, mockEmployeeLanding, sessions, test } from './fixtures';

test('inicia sesión con el formulario real y redirige según el rol', async ({ page, apiMocks }) => {
  let receivedUsername = '';
  let receivedPasswordLength = 0;
  let receivedCsrf = '';
  mockEmployeeLanding(apiMocks);
  apiMocks.set('GET /api/auth/csrf', (route) => jsonResponse(route, 200, { csrfToken: sessions.employee.csrfToken }));
  apiMocks.set('POST /api/auth/login', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { username?: unknown; password?: unknown };
    receivedCsrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    receivedUsername = typeof body.username === 'string' ? body.username : '';
    receivedPasswordLength = typeof body.password === 'string' ? body.password.length : 0;
    await jsonResponse(route, 200, sessions.employee);
  });

  await page.goto('/login');
  await page.getByLabel('Usuario').fill('employee-e2e');
  await page.getByLabel('Contraseña', { exact: true }).fill('correct-password');
  await page.getByRole('button', { name: 'Comenzar' }).click();

  await expect(page).toHaveURL(/\/employee$/);
  expect(receivedUsername).toBe('employee-e2e');
  expect(receivedPasswordLength).toBe('correct-password'.length);
  expect(receivedCsrf).toBe(sessions.employee.csrfToken);
});

test('presenta el error de credenciales incorrectas y permite reintentar', async ({ page, apiMocks }) => {
  let attempts = 0;
  mockEmployeeLanding(apiMocks);
  apiMocks.set('GET /api/auth/csrf', (route) => jsonResponse(route, 200, { csrfToken: sessions.employee.csrfToken }));
  apiMocks.set('POST /api/auth/login', (route) => {
    attempts += 1;
    return attempts === 1
      ? jsonResponse(route, 401, apiError('INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos.'))
      : jsonResponse(route, 200, sessions.employee);
  });

  await page.goto('/login');
  await page.getByLabel('Usuario').fill('employee-e2e');
  await page.getByLabel('Contraseña', { exact: true }).fill('wrong-password');
  await page.getByRole('button', { name: 'Comenzar' }).click();
  await expect(page.getByText('Usuario o contraseña incorrectos.', { exact: true })).toBeVisible();

  await page.getByLabel('Contraseña', { exact: true }).fill('correct-password');
  await page.getByRole('button', { name: 'Comenzar' }).click();
  await expect(page).toHaveURL(/\/employee$/);
  expect(attempts).toBe(2);
});

test('valida campos obligatorios y alterna la visibilidad de la contraseña', async ({ page }) => {
  await page.goto('/login');
  const username = page.getByLabel('Usuario');
  const password = page.getByLabel('Contraseña', { exact: true });
  const submit = page.getByRole('button', { name: 'Comenzar' });

  await submit.click();
  await expect(username).toBeFocused();
  await expect(username).toHaveAttribute('required', '');
  await expect(password).toHaveAttribute('required', '');

  await password.fill('visible-password');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'password');
});

test('bloquea el doble envío mientras el login permanece pendiente', async ({ page, apiMocks }) => {
  let loginCalls = 0;
  let resolveLogin: (() => void) | undefined;
  const loginPending = new Promise<void>((resolve) => { resolveLogin = resolve; });
  mockEmployeeLanding(apiMocks);
  apiMocks.set('GET /api/auth/csrf', (route) => jsonResponse(route, 200, { csrfToken: sessions.employee.csrfToken }));
  apiMocks.set('POST /api/auth/login', async (route) => {
    loginCalls += 1;
    await loginPending;
    await jsonResponse(route, 200, sessions.employee);
  });

  await page.goto('/login');
  await page.getByLabel('Usuario').fill('employee-e2e');
  await page.getByLabel('Contraseña', { exact: true }).fill('correct-password');
  await page.getByRole('button', { name: 'Comenzar' }).click();
  await expect.poll(() => loginCalls).toBe(1);
  await expect(page.getByRole('button', { name: 'Ingresando…' })).toBeDisabled();
  await page.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
  expect(loginCalls).toBe(1);

  if (!resolveLogin) throw new Error('No se pudo resolver la solicitud de login controlada.');
  resolveLogin();
  await expect(page).toHaveURL(/\/employee$/);
});
