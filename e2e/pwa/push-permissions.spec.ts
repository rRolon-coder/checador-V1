import { expect, installPushBrowserApis, mockEnabledPush, mockEmployeeAttendance, notificationState, test } from './fixtures';

test('mantiene la asistencia disponible cuando el servidor deshabilita Web Push', async ({ page, apiMocks }) => {
  mockEmployeeAttendance(apiMocks);
  await page.goto('/employee');
  await page.locator('summary[aria-label="Menú de cuenta"]').click();

  const notifications = page.getByRole('region', { name: 'Notificaciones' });
  await expect(notifications).toContainText('Las notificaciones no están disponibles actualmente.');
  await expect(page.getByRole('button', { name: 'Entrar en jornada', exact: true })).toBeVisible();
});

test('no solicita permiso ni suscribe cuando el permiso está denegado', async ({ page, apiMocks }) => {
  await installPushBrowserApis(page, 'denied');
  mockEmployeeAttendance(apiMocks);
  mockEnabledPush(apiMocks);
  let registrations = 0;
  apiMocks.set('POST /api/push/subscriptions', async route => {
    registrations += 1;
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({}) });
  });

  await page.goto('/employee');
  await page.locator('summary[aria-label="Menú de cuenta"]').click();
  const notifications = page.getByRole('region', { name: 'Notificaciones' });
  await expect(notifications.getByRole('alert')).toHaveText('Activa el permiso desde la configuración del navegador.');
  await expect(notifications.getByRole('button', { name: 'Activar notificaciones' })).toBeDisabled();
  expect(await notificationState(page)).toBe(0);
  expect(registrations).toBe(0);
});

test('mantiene las notificaciones inactivas cuando el navegador no ofrece las APIs requeridas', async ({ page, apiMocks }) => {
  mockEmployeeAttendance(apiMocks);
  mockEnabledPush(apiMocks);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
    Object.defineProperty(window, 'Notification', { configurable: true, value: undefined });
    Object.defineProperty(window, 'PushManager', { configurable: true, value: undefined });
  });
  await page.goto('/employee');
  await page.locator('summary[aria-label="Menú de cuenta"]').click();
  const notifications = page.getByRole('region', { name: 'Notificaciones' });
  await expect(notifications).toContainText('Este navegador no permite activar notificaciones.');
  await expect(notifications.getByRole('button', { name: /Activar notificaciones/ })).toHaveCount(0);
});

test('solicita permiso explícitamente y registra la suscripción con CSRF', async ({ page, apiMocks }) => {
  await installPushBrowserApis(page, 'default');
  mockEmployeeAttendance(apiMocks);
  let csrf = '';
  let body: string | null = null;
  mockEnabledPush(apiMocks, async route => {
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    body = route.request().postData();
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: '00000000-0000-4700-8000-000000000701', deviceLabel: 'Navegador E2E', enabled: true,
      createdAt: '2030-01-15T15:00:00.000Z', lastSuccessAt: null,
    }) });
  });

  await page.goto('/employee');
  await page.locator('summary[aria-label="Menú de cuenta"]').click();
  const notifications = page.getByRole('region', { name: 'Notificaciones' });
  await notifications.getByRole('button', { name: 'Activar notificaciones' }).click();
  await expect(notifications.getByRole('status')).toHaveText('Notificaciones activadas en este dispositivo.');
  expect(await notificationState(page)).toBe(1);
  expect(csrf).toBe('a'.repeat(64));
  expect(body).not.toBeNull();
  const payload = JSON.parse(body ?? '{}') as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  expect(payload.endpoint).toBe('https://push.example.test/subscription/e2e');
  expect(payload.keys?.p256dh).toHaveLength(87);
  expect(payload.keys?.auth).toHaveLength(22);
});
