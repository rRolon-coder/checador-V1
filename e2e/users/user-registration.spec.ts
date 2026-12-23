import type { Page } from '@playwright/test';

import { apiError, expect, ids, mockUserManagement, sessions, test } from './fixtures';

async function openRegistration(page: Page) {
  await page.getByRole('button', { name: /Registrar usuario/ }).click();
  return page.getByRole('dialog', { name: 'Crear nuevo usuario' });
}

test('registra una cuenta ADMIN con CSRF y cierra el modal después del éxito', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let body: unknown;
  let csrf = '';
  apiMocks.set('POST /api/users', async route => {
    body = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: ids.user, username: 'nuevo-admin-e2e', displayName: 'Nuevo administrador', enabled: true,
      mustChangePassword: true, roles: ['ADMIN'], createdAt: '2030-01-15T15:00:00.000Z', updatedAt: '2030-01-15T15:00:00.000Z',
    }) });
  });

  await page.goto('/admin/users');
  const dialog = await openRegistration(page);
  await dialog.getByLabel('Nombre de usuario').fill('nuevo-admin-e2e');
  await dialog.getByLabel('Nombre de la persona').fill('Nuevo administrador');
  await dialog.getByLabel('Contraseña temporal', { exact: true }).fill('temporal-segura-123');
  await dialog.getByRole('combobox', { name: 'Selecciona un rol' }).click();
  await page.getByRole('option', { name: 'Administrador', exact: true }).click();
  await dialog.getByRole('button', { name: 'Crear usuario' }).click();

  await expect(dialog).toHaveCount(0);
  expect(body).toEqual({ username: 'nuevo-admin-e2e', displayName: 'Nuevo administrador', temporaryPassword: 'temporal-segura-123', roles: ['ADMIN'] });
  expect(csrf).toBe(sessions.admin.csrfToken);
});

test('registra una cuenta EMPLOYEE con NSS como cadena y fecha local', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let accountBody: unknown;
  let employeeBody: unknown;
  apiMocks.set('POST /api/users', async route => {
    accountBody = JSON.parse(route.request().postData() ?? '{}');
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: ids.newEmployeeUser, username: 'nuevo-empleado-e2e', displayName: 'Nuevo empleado', enabled: true,
      mustChangePassword: true, roles: ['EMPLOYEE'], createdAt: '2030-01-15T15:00:00.000Z', updatedAt: '2030-01-15T15:00:00.000Z',
    }) });
  });
  apiMocks.set('POST /api/employees', async route => {
    employeeBody = JSON.parse(route.request().postData() ?? '{}');
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: ids.employee, employeeNumber: 'EMP-009', fullName: 'Nuevo empleado', hireDate: '2030-02-03',
      socialSecurityNumber: '01234567890', userId: ids.newEmployeeUser, status: 'ACTIVE', phoneE164: null,
      createdAt: '2030-01-15T15:00:00.000Z', updatedAt: '2030-01-15T15:00:00.000Z', currentSchedule: null, authorizedZones: [],
    }) });
  });

  await page.goto('/admin/users');
  const dialog = await openRegistration(page);
  await dialog.getByLabel('Nombre de usuario').fill('nuevo-empleado-e2e');
  await dialog.getByLabel('Nombre de la persona').fill('Nuevo empleado');
  await dialog.getByLabel('Contraseña temporal', { exact: true }).fill('temporal-segura-123');
  await dialog.getByRole('combobox', { name: 'Selecciona un rol' }).click();
  await page.getByRole('option', { name: 'Trabajador', exact: true }).click();
  await dialog.getByLabel('Número de empleado').fill('EMP-009');
  await dialog.getByLabel('Fecha de contratación (opcional)').fill('2030-02-03');
  await dialog.getByLabel('Número de seguridad social (NSS, opcional)').fill('01234567890');
  await dialog.getByRole('button', { name: 'Crear usuario' }).click();

  await expect(dialog).toHaveCount(0);
  expect(accountBody).toMatchObject({ username: 'nuevo-empleado-e2e', roles: ['EMPLOYEE'] });
  expect(employeeBody).toEqual({ employeeNumber: 'EMP-009', fullName: 'Nuevo empleado', userId: ids.newEmployeeUser, hireDate: '2030-02-03', socialSecurityNumber: '01234567890' });
});

test('rechaza un username duplicado y conserva los datos del formulario', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  apiMocks.set('POST /api/users', route => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify(apiError('USERNAME_ALREADY_EXISTS', 'El nombre de usuario ya está registrado.')) }));

  await page.goto('/admin/users');
  const dialog = await openRegistration(page);
  const username = dialog.getByLabel('Nombre de usuario');
  const displayName = dialog.getByLabel('Nombre de la persona');
  const password = dialog.getByLabel('Contraseña temporal', { exact: true });
  await username.fill('usuario-repetido-e2e');
  await displayName.fill('Persona repetida');
  await password.fill('temporal-segura-123');
  await dialog.getByRole('combobox', { name: 'Selecciona un rol' }).click();
  await page.getByRole('option', { name: 'Auditor', exact: true }).click();
  await dialog.getByRole('button', { name: 'Crear usuario' }).click();

  await expect(dialog.getByRole('alert')).toContainText('El nombre de usuario ya está registrado.');
  await expect(username).toHaveValue('usuario-repetido-e2e');
  await expect(displayName).toHaveValue('Persona repetida');
  await expect(password).toHaveValue('temporal-segura-123');
});

test('evita dos registros mientras la creación de la cuenta está pendiente', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let calls = 0;
  let resolveCreate: (() => void) | undefined;
  const pending = new Promise<void>(resolve => { resolveCreate = resolve; });
  apiMocks.set('POST /api/users', async route => {
    calls += 1;
    await pending;
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: ids.user, username: 'pendiente-e2e', displayName: 'Pendiente', enabled: true,
      mustChangePassword: true, roles: ['ADMIN'], createdAt: '2030-01-15T15:00:00.000Z', updatedAt: '2030-01-15T15:00:00.000Z',
    }) });
  });

  await page.goto('/admin/users');
  const dialog = await openRegistration(page);
  await dialog.getByLabel('Nombre de usuario').fill('pendiente-e2e');
  await dialog.getByLabel('Nombre de la persona').fill('Pendiente');
  await dialog.getByLabel('Contraseña temporal', { exact: true }).fill('temporal-segura-123');
  await dialog.getByRole('combobox', { name: 'Selecciona un rol' }).click();
  await page.getByRole('option', { name: 'Administrador', exact: true }).click();
  await dialog.getByRole('button', { name: 'Crear usuario' }).click();
  await expect.poll(() => calls).toBe(1);
  await expect(dialog.getByRole('button', { name: 'Creando…' })).toBeDisabled();
  await dialog.locator('form').evaluate(form => (form as HTMLFormElement).requestSubmit());
  expect(calls).toBe(1);

  if (!resolveCreate) throw new Error('No se pudo resolver el registro controlado.');
  resolveCreate();
  await expect(dialog).toHaveCount(0);
});

test('cancela el registro sin realizar una solicitud de escritura', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);
  let writes = 0;
  apiMocks.set('POST /api/users', async route => {
    writes += 1;
    await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'UNEXPECTED_WRITE', message: 'No debía registrarse una cuenta.', requestId: 'e2e-unexpected-write' }) });
  });

  await page.goto('/admin/users');
  const dialog = await openRegistration(page);
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toBe(0);
});
