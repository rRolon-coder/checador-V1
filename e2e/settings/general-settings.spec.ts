import { apiError, expect, mockSettings, test } from './fixtures';

test('presenta la configuración vigente, la programada, límites y tarifa actuales', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  await page.goto('/admin/settings');

  await expect(page.getByLabel('Tolerancia de entrada tardía')).toHaveValue('10');
  await expect(page.getByLabel('Horas ordinarias semanales')).toHaveValue('40');
  await expect(page.getByLabel('Sin límite semanal de horas extra')).toBeChecked();
  await expect(page.getByText('La versión 3 de las reglas laborales entrará en vigor el 01/02/2030')).toBeVisible();
  await expect(page.getByText('Límite diario de horas extra')).toBeVisible();
  await expect(page.getByText('4 horas', { exact: true })).toBeVisible();
  await expect(page.getByText('Vigente desde 01/01/2030', { exact: true })).toBeVisible();
});

test('guarda la configuración laboral en minutos, conserva Sin límite y envía CSRF', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let payload: unknown;
  let csrf = '';
  apiMocks.set('POST /api/settings/workforce', async route => {
    payload = JSON.parse(route.request().postData() ?? '{}');
    csrf = (await route.request().allHeaders())['x-csrf-token'] ?? '';
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
      id: '00000000-0000-4000-8000-000000000420', version: 4, effectiveFromDate: '2030-01-16', recordedAt: '2030-01-15T15:00:00.000Z', actorId: '00000000-0000-4000-8000-000000000201', contentHash: 'd'.repeat(64),
      entryLateMinutes: 20, exitEarlyMinutes: 15, cutoffGraceMinutes: 30, weeklyOrdinaryLimitMinutes: 2460, mealReturnToleranceMinutes: 5,
      mealStartReminderEnabled: true, mealReturnReminderEnabled: true, checkOutReminderEnabled: true, mealReturnReminderMinutes: 5, checkOutReminderMinutes: 10,
      weeklyOvertimeLimitMinutes: null, overtimeStartWindowMinutes: 15, overtimeAvailableReminderMinutes: 10, overtimeLimitReminderMinutes: 10, overtimeAvailableReminderEnabled: true, overtimeLimitReminderEnabled: true,
    }) });
  });

  await page.goto('/admin/settings');
  await page.getByLabel('Tolerancia de entrada tardía').fill('20');
  await page.getByLabel('Horas ordinarias semanales').fill('41');
  await page.getByRole('button', { name: 'Aplicar cambios' }).click();

  await expect(page.getByText(/Configuración guardada\. La versión 4 entrará en vigor el 2030-01-16/)).toBeVisible();
  expect(payload).toEqual(expect.objectContaining({ entryLateMinutes: 20, weeklyOrdinaryLimitMinutes: 2460, weeklyOvertimeLimitMinutes: null }));
  expect(csrf).toBe('a'.repeat(64));
});

test('restablece cambios laborales sin realizar una escritura', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  let writes = 0;
  apiMocks.set('POST /api/settings/workforce', async route => { writes += 1; await route.fulfill({ status: 500 }); });
  await page.goto('/admin/settings');
  await page.getByLabel('Tolerancia de entrada tardía').fill('99');
  await page.getByRole('button', { name: 'Restablecer' }).click();
  await expect(page.getByLabel('Tolerancia de entrada tardía')).toHaveValue('10');
  expect(writes).toBe(0);
});

test('conserva la configuración editada y muestra el conflicto sin éxito falso', async ({ page, apiMocks }) => {
  mockSettings(apiMocks);
  apiMocks.set('POST /api/settings/workforce', route => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify(apiError('SETTINGS_VERSION_CONFLICT', 'Conflicto de configuración')) }));
  await page.goto('/admin/settings');
  await page.getByLabel('Tolerancia de entrada tardía').fill('25');
  await page.getByRole('button', { name: 'Aplicar cambios' }).click();
  await expect(page.getByRole('alert')).toContainText('Ya existe una configuración para esa vigencia');
  await expect(page.getByLabel('Tolerancia de entrada tardía')).toHaveValue('25');
  await expect(page.getByText(/Configuración guardada/)).not.toBeVisible();
});
