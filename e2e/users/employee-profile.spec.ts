import { employeeDetail, expect, ids, jsonResponse, mockUserManagement, sessions, test } from './fixtures';

test('edita información laboral sin mezclarla con el nombre visible de la cuenta', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let currentEmployee = { ...employeeDetail };
  apiMocks.set('GET /api/employees', route => jsonResponse(route, 200, {
    page: 1, pageSize: 100, total: 1, items: [currentEmployee],
  }));
  apiMocks.set(`GET /api/employees/${ids.employee}`, route => jsonResponse(route, 200, currentEmployee));
  let body: unknown;
  let csrf = '';
  apiMocks.set(`PATCH /api/employees/${ids.employee}`, async route => {
    body = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    currentEmployee = { ...currentEmployee, fullName: 'Ana Pérez Actualizada', socialSecurityNumber: '00987654321' };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      ...currentEmployee,
    }) });
  });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Editar cuenta: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ana Cuenta' });
  await dialog.getByRole('tab', { name: 'Información laboral' }).click();
  await expect(dialog.getByRole('heading', { name: 'Identificación laboral' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Editar identificación laboral' }).click();
  await dialog.getByLabel('Nombre completo').fill('Ana Pérez Actualizada');
  await dialog.getByLabel('NSS', { exact: true }).fill('00987654321');
  await dialog.getByRole('button', { name: 'Guardar identificación' }).click();

  await expect(dialog.getByText('Identificación laboral guardada.', { exact: true })).toBeVisible();
  await expect(dialog.getByText('2030-01-10', { exact: true })).toBeVisible();
  expect(body).toEqual({ employeeNumber: 'EMP-001', fullName: 'Ana Pérez Actualizada', socialSecurityNumber: '00987654321' });
  expect(csrf).toBe(sessions.admin.csrfToken);
});

test('habilita horas extra con el employeeId y CSRF correctos', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let authorized = false;
  apiMocks.set(`GET /api/employees/${ids.employee}/overtime`, route => jsonResponse(route, 200, {
    employeeId: ids.employee, authorized, weekStart: '2030-01-14', weekEnd: '2030-01-20',
    dailyLimitMinutes: 240, weeklyLimitMinutes: null, weeklyConsumedMinutes: 0, weeklyRemainingMinutes: 0,
    availableTodayMinutes: 0, canStart: false, restriction: null, status: 'NOT_STARTED',
    startWindowOpensAt: null, startWindowClosesAt: null, startedAt: null, authorizedUntil: null, recognizedMinutes: null,
  }));
  let body: unknown;
  let csrf = '';
  apiMocks.set(`PUT /api/employees/${ids.employee}/overtime/authorization`, async route => {
    const payload = JSON.parse(route.request().postData() ?? '{}') as { overtimeEnabled?: boolean };
    body = payload;
    authorized = payload.overtimeEnabled === true;
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      id: '00000000-0000-4000-8000-000000000314', employeeId: ids.employee, overtimeEnabled: true,
      effectiveFrom: '2030-01-15T15:00:00.000Z', actorId: sessions.admin.user.id, version: 2,
    }) });
  });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Editar cuenta: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ana Cuenta' });
  await dialog.getByRole('tab', { name: 'Información laboral' }).click();
  await dialog.getByRole('button', { name: 'Editar autorización de horas extra' }).click();
  await dialog.getByLabel('Permitir realizar horas extra').check();
  await dialog.getByRole('button', { name: 'Guardar autorización de horas extra' }).click();

  await expect(dialog.getByText('Autorización de horas extra guardada.', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Autorizado', { exact: true })).toBeVisible();
  expect(body).toEqual({ overtimeEnabled: true });
  expect(csrf).toBe(sessions.admin.csrfToken);
});
