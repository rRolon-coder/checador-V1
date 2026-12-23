import { expect, ids, mockUserManagement, sessions, test } from './fixtures';

test('suspende un trabajador con motivo, fecha opcional, employeeId y CSRF', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let body: unknown;
  let csrf = '';
  apiMocks.set(`POST /api/employees/${ids.employee}/status`, async route => {
    body = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: '00000000-0000-4000-8000-000000000315', employeeId: ids.employee, previousStatus: 'ACTIVE', status: 'SUSPENDED',
      reason: 'Permiso administrativo', effectiveFrom: '2030-01-15T15:00:00.000Z', suspensionEndDate: '2030-02-10',
      recordedAt: '2030-01-15T15:00:00.000Z', actorId: sessions.admin.user.id, contentHash: 'b'.repeat(64),
    }) });
  });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Administrar acceso: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await dialog.getByRole('combobox', { name: 'Selecciona una opción para el usuario' }).click();
  await page.getByRole('option', { name: 'Baja temporal', exact: true }).click();
  await dialog.getByLabel('Motivo (obligatorio)').fill('Permiso administrativo');
  await dialog.getByLabel('Fecha de finalización (opcional)').fill('2030-02-10');
  await dialog.getByRole('button', { name: 'Confirmar' }).click();

  await expect(dialog).toHaveCount(0);
  expect(body).toEqual({ status: 'SUSPENDED', reason: 'Permiso administrativo', suspensionEndDate: '2030-02-10' });
  expect(csrf).toBe(sessions.admin.csrfToken);
});

test('mantiene abierto el modal y no envía una suspensión sin motivo', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let requests = 0;
  apiMocks.set(`POST /api/employees/${ids.employee}/status`, async route => { requests += 1; await route.fulfill({ status: 500 }); });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Administrar acceso: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await dialog.getByRole('combobox', { name: 'Selecciona una opción para el usuario' }).click();
  await page.getByRole('option', { name: 'Baja temporal', exact: true }).click();
  const reason = dialog.getByLabel('Motivo (obligatorio)');
  await dialog.getByRole('button', { name: 'Confirmar' }).click();

  const validity = await reason.evaluate(element => ({
    valid: element instanceof HTMLTextAreaElement ? element.validity.valid : true,
    valueMissing: element instanceof HTMLTextAreaElement ? element.validity.valueMissing : false,
  }));
  expect(validity.valid).toBe(false);
  expect(validity.valueMissing).toBe(true);
  await expect(dialog).toBeVisible();
  expect(requests).toBe(0);
});

test('cancela una operación laboral sin modificar el estado ni escribir', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let writes = 0;
  apiMocks.set(`POST /api/employees/${ids.employee}/status`, async route => { writes += 1; await route.fulfill({ status: 500 }); });

  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Administrar acceso: ana-cuenta-e2e' }).click();
  const dialog = page.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
  await dialog.getByRole('combobox', { name: 'Selecciona una opción para el usuario' }).click();
  await page.getByRole('option', { name: 'Baja temporal', exact: true }).click();
  await dialog.getByLabel('Motivo (obligatorio)').fill('No aplicar');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();

  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(0);
});
