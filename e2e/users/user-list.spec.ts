import { apiError, expect, mockUserManagement, users, test } from './fixtures';

test('muestra usuarios reales simulados y busca por nombre laboral vinculado', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);

  await page.goto('/admin/users');
  const table = page.getByRole('table', { name: 'Cuentas registradas' });
  await expect(table).toContainText('Ana Pérez');
  await expect(table).toContainText('Administrador');
  await expect(table).toContainText('Auditor');
  const disabledRow = table.getByRole('row').filter({ hasText: users.disabled.username });
  await expect(disabledRow).toHaveCount(1);
  await disabledRow.getByRole('button', { name: `Administrar acceso: ${users.disabled.username}` }).click();
  const disabledDialog = page.getByRole('dialog', { name: 'Selecciona una opción del usuario' });
  const accessSelect = disabledDialog.getByRole('combobox', { name: 'Selecciona una opción para el usuario' });
  await accessSelect.click();
  await expect(page.getByRole('option', { name: 'Habilitar cuenta', exact: true })).toBeVisible();
  await accessSelect.press('Escape');
  await disabledDialog.getByRole('button', { name: 'Cancelar' }).click();

  const search = page.getByRole('searchbox', { name: 'Buscar por nombre, usuario o número' });
  await expect(search).toBeEnabled();
  await search.pressSequentially('Ana Pérez');
  await expect(search).toHaveValue('Ana Pérez');
  const filteredRows = table.locator('tbody tr');
  await expect(filteredRows).toHaveCount(1);
  await expect(filteredRows.first()).toContainText('Ana Pérez');
  await expect(filteredRows.first()).not.toContainText('auditor-e2e');
});

test('aplica el filtro de rol y conserva sólo los usuarios de ese rol', async ({ page, apiMocks }) => {
  mockUserManagement(apiMocks);

  await page.goto('/admin/users');
  const role = page.locator('label.users-select').filter({ hasText: 'Filtrar por rol' }).getByRole('combobox');
  await role.click();
  await page.getByRole('option', { name: 'Auditor', exact: true }).click();

  const table = page.getByRole('table', { name: 'Cuentas registradas' });
  await expect(table).toContainText(users.auditor.username);
  await expect(table).not.toContainText(users.employee.username);
});

test('muestra el estado de carga y el estado vacío sin inventar cuentas', async ({ page, apiMocks }) => {
  let release: (() => void) | undefined;
  const pending = new Promise<void>(resolve => { release = resolve; });
  apiMocks.set('GET /api/users', async route => {
    await pending;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ users: [] }) });
  });
  mockUserManagement(apiMocks);
  apiMocks.set('GET /api/users', async route => {
    await pending;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ users: [] }) });
  });

  await page.goto('/admin/users');
  try {
    await expect(page.getByText('Cargando cuentas…', { exact: true })).toBeVisible();
    if (!release) throw new Error('No se pudo liberar la consulta de usuarios.');
  } finally {
    release?.();
  }
  const emptyState = page.getByText('No hay cuentas registradas.', { exact: true });
  await expect(emptyState).toBeVisible();
  await expect(emptyState).toHaveAttribute('role', 'status');
});

test('presenta el error de listado y permite recuperarse con un reintento', async ({ page, apiMocks }) => {
  let attempts = 0;
  let releaseErrorState: (() => void) | undefined;
  const errorStateReady = new Promise<void>(resolve => { releaseErrorState = resolve; });
  const initialAttempts = 4;
  mockUserManagement(apiMocks);
  apiMocks.set('GET /api/users', async route => {
    attempts += 1;
    if (attempts <= initialAttempts) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify(apiError('SERVICE_UNAVAILABLE', 'El servicio de usuarios no está disponible.')) });
      if (attempts === initialAttempts) releaseErrorState?.();
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ users: [users.admin] }) });
  });

  await page.goto('/admin/users');
  await errorStateReady;
  await expect(page.getByRole('alert')).toContainText('El servicio de usuarios no está disponible.');
  await page.getByRole('button', { name: 'Reintentar consulta de cuentas' }).click();
  await expect(page.getByRole('table', { name: 'Cuentas registradas' })).toContainText(users.admin.username);
  expect(attempts).toBe(5);
});
