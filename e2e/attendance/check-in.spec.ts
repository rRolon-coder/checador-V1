import { allowLocation, expect, ids, locations, makePersonalState, mockEmployeeAttendance, test } from './fixtures';

test('registra la entrada con ubicación, CSRF e idempotencia y actualiza el estado', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks);
  await allowLocation(context, locations.office);
  await page.goto('/employee');

  await expect(page.getByRole('heading', { name: 'Registra tu entrada' })).toBeVisible();
  await page.getByRole('button', { name: 'Entrar en jornada', exact: true }).click();

  await expect(page.getByText('Entrada a jornada registrado correctamente.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Registrar salida temporal', exact: true })).toBeVisible();
  await expect(page.getByText('Entrada a jornada', { exact: true })).toBeVisible();

  expect(fixture.movementRequests).toHaveLength(1);
  const request = fixture.movementRequests[0];
  expect(request?.input).toEqual({ type: 'CHECK_IN', location: locations.office });
  expect(request?.csrfToken).toBeTruthy();
  expect(request?.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  expect(fixture.state.operationalState).toBe('WORKING');
  expect(fixture.state.employeeId).toBe(ids.employee);
});

test('no registra la entrada cuando la geolocalización está denegada', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks);
  await context.clearPermissions();
  await page.addInitScript(() => {
    const denied = {
      code: 1 as const,
      message: 'User denied Geolocation',
      PERMISSION_DENIED: 1 as const,
      POSITION_UNAVAILABLE: 2 as const,
      TIMEOUT: 3 as const,
    };
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition(_success: PositionCallback, error?: PositionErrorCallback) {
          window.setTimeout(() => error?.(denied), 0);
        },
      },
    });
  });
  await page.goto('/employee');

  await page.getByRole('button', { name: 'Entrar en jornada', exact: true }).click();

  await expect(page.getByRole('alert')).toContainText('Permite la ubicación');
  await expect(page.getByRole('button', { name: 'Entrar en jornada', exact: true })).toBeVisible();
  expect(fixture.movementRequests).toHaveLength(0);
});

test('bloquea dos clics de entrada y usa una ubicación nueva para un intento independiente', async ({ page, context, apiMocks }) => {
  const fixture = mockEmployeeAttendance(apiMocks);
  await allowLocation(context, locations.office);
  await page.goto('/employee');
  const enter = page.getByRole('button', { name: 'Entrar en jornada', exact: true });

  await Promise.all([enter.click(), enter.click()]);
  await expect(page.getByText('Entrada a jornada registrado correctamente.', { exact: true })).toBeVisible();
  expect(fixture.movementRequests).toHaveLength(1);

  await page.getByRole('button', { name: 'Registrar salida temporal', exact: true }).click();
  const reason = page.getByRole('dialog', { name: 'Motivo de salida temporal' });
  await reason.getByLabel('Motivo').fill('Trámite independiente');
  await allowLocation(context, locations.secondOffice);
  await reason.getByRole('button', { name: 'Registrar salida', exact: true }).click();
  await expect(page.getByText('Salida temporal registrado correctamente.', { exact: true })).toBeVisible();

  expect(fixture.movementRequests).toHaveLength(2);
  expect(fixture.movementRequests[0]?.idempotencyKey).not.toBe(fixture.movementRequests[1]?.idempotencyKey);
  expect(fixture.movementRequests[1]?.input.location).toEqual(locations.secondOffice);
});
