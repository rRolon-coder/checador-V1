import { expect, jsonResponse, mockAdminLanding, mockCurrentSession, mockEmployeeLanding, mockLogout, sessions, test } from './fixtures';

test('restaura una sesión válida al recargar y conserva el usuario', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.employee);
  mockEmployeeLanding(apiMocks);

  await page.goto('/employee');
  await expect(page.getByText(`Hola, ${sessions.employee.user.displayName}`)).toBeVisible();
  await page.reload();

  await expect(page).toHaveURL(/\/employee$/);
  await expect(page.getByText(`Hola, ${sessions.employee.user.displayName}`)).toBeVisible();
});

test('redirige a sesión expirada cuando una consulta protegida responde 401', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.employee);
  mockEmployeeLanding(apiMocks);
  apiMocks.set('GET /api/attendance/me/state', (route) => jsonResponse(route, 401, {
    code: 'SESSION_EXPIRED', message: 'Tu sesión ha expirado.', requestId: 'e2e-session-expired',
  }));
  apiMocks.set('GET /api/attendance/me/overtime', (route) => jsonResponse(route, 401, {
    code: 'SESSION_EXPIRED', message: 'Tu sesión ha expirado.', requestId: 'e2e-session-expired-overtime',
  }));

  await page.goto('/employee');
  await expect(page).toHaveURL(/\/session-expired$/);
  await expect(page.getByRole('heading', { name: 'Tu sesión ha expirado' })).toBeVisible();
});

test('mantiene la ruta y presenta el error cuando una consulta responde 403', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.employee);
  mockEmployeeLanding(apiMocks);
  apiMocks.set('GET /api/attendance/me/state', (route) => jsonResponse(route, 403, {
    code: 'ACCESS_DENIED', message: 'No tienes autorización para consultar esta asistencia.', requestId: 'e2e-access-denied',
  }));
  await page.goto('/employee');
  await expect(page.getByRole('alert')).toContainText('No tienes autorización para consultar esta asistencia.');
  await expect(page).toHaveURL(/\/employee$/);
});

test('cierra sesión con CSRF y bloquea después el acceso directo a una ruta protegida', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.admin);
  mockAdminLanding(apiMocks);
  mockLogout(apiMocks, sessions.admin);

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Estado actual de personal' })).toBeVisible();
  await page.goto('/account/password');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto('/auditor');
  await expect(page).toHaveURL(/\/login$/);
});

test('permite revalidar una sesión al regresar mediante pageshow sin afirmar BFCache real', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, sessions.employee);
  mockEmployeeLanding(apiMocks);
  await page.goto('/employee');
  await expect(page.getByText(`Hola, ${sessions.employee.user.displayName}`)).toBeVisible();

  let sessionChecks = 0;
  apiMocks.set('GET /api/auth/me', (route) => {
    sessionChecks += 1;
    return jsonResponse(route, 401, { code: 'UNAUTHENTICATED', message: 'La sesión fue revocada.', requestId: 'e2e-revoked' });
  });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));

  await expect.poll(() => sessionChecks).toBe(1);
  await expect(page).toHaveURL(/\/login$/);
});
