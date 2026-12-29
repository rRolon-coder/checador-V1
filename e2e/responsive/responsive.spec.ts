import { expect, mockAdminLanding, mockCurrentSession, sessions, test } from '../auth/fixtures';
import { mockEmployeeAttendance } from '../attendance/fixtures';
import { makeExtractionPage, mockAuditor } from '../auditor/fixtures';
import { mockUserManagement } from '../users/fixtures';
import type { Locator, Page } from '@playwright/test';

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
}

async function expectTouchTarget(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
}

test.describe('responsive móvil estrecho', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('mantiene el login contenido y el botón principal táctil', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('heading', { name: 'Inicia sesión' })).toBeVisible();
    await expectTouchTarget(page.getByRole('button', { name: 'Comenzar', exact: true }));
    await expectNoHorizontalOverflow(page);
  });

  test('mantiene accesible la acción principal del trabajador mediante scroll', async ({ page, apiMocks }) => {
    mockEmployeeAttendance(apiMocks);
    await page.goto('/employee');

    const enter = page.getByRole('button', { name: 'Entrar en jornada', exact: true });
    await expectTouchTarget(enter);
    await enter.scrollIntoViewIfNeeded();
    await expect(enter).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('responsive móvil horizontal', () => {
  test.use({ viewport: { width: 667, height: 375 } });

  test('mantiene disponible el menú de cuenta sin desbordamiento horizontal', async ({ page, apiMocks }) => {
    mockEmployeeAttendance(apiMocks);
    await page.goto('/employee');

    const accountMenu = page.locator('summary[aria-label="Menú de cuenta"]');
    await accountMenu.click();
    await expect(page.getByRole('region', { name: 'Notificaciones' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('permite abrir y cerrar la navegación administrativa en tablet horizontal', async ({ page, apiMocks }) => {
    mockUserManagement(apiMocks);
    await page.goto('/admin/users');

    const toggle = page.getByRole('button', { name: 'Menú', exact: true });
    await expectTouchTarget(toggle);
    await toggle.click();
    await expect(page.getByRole('dialog', { name: 'Menú de administración' })).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar navegación' }).click();
    await expect(page.getByRole('dialog', { name: 'Menú de administración' })).not.toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('responsive tablet vertical', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('conserva el listado administrativo accesible sin desbordamiento global', async ({ page, apiMocks }) => {
    mockUserManagement(apiMocks);
    await page.goto('/admin/users');

    await expect(page.getByRole('table', { name: 'Cuentas registradas' })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Buscar por nombre, usuario o número' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('mantiene las acciones táctiles de paginación del auditor', async ({ page, apiMocks }) => {
    mockAuditor(apiMocks, { history: { ...makeExtractionPage(), total: 41 } });
    await page.goto('/auditor');

    await page.getByText('Historial de extracciones', { exact: true }).click();
    const pagination = page.getByRole('navigation', { name: 'Paginación del historial de extracciones' });
    await expect(pagination).toBeVisible();
    await expectTouchTarget(pagination.getByRole('button', { name: 'Página anterior' }));
    await expectTouchTarget(pagination.getByRole('button', { name: 'Página siguiente' }));
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('contención de CustomSelect', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('mantiene el menú dentro del viewport y se reposiciona al redimensionar', async ({ page, apiMocks }) => {
    mockUserManagement(apiMocks);
    await page.goto('/admin/users');

    const select = page.locator('label.users-select').filter({ hasText: 'Filtrar por rol' }).getByRole('combobox');
    await select.evaluate(element => element.scrollIntoView({ block: 'end', inline: 'nearest' }));
    await select.click();

    const menu = page.getByRole('listbox');
    await expect(menu).toBeVisible();
    const initialBox = await menu.boundingBox();
    expect(initialBox).not.toBeNull();
    expect(initialBox!.x).toBeGreaterThanOrEqual(0);
    expect(initialBox!.x + initialBox!.width).toBeLessThanOrEqual(375);
    expect(initialBox!.y).toBeGreaterThanOrEqual(0);
    expect(initialBox!.y + initialBox!.height).toBeLessThanOrEqual(667);

    await page.setViewportSize({ width: 320, height: 568 });
    const resizedBox = await menu.boundingBox();
    expect(resizedBox).not.toBeNull();
    expect(resizedBox!.x).toBeGreaterThanOrEqual(0);
    expect(resizedBox!.x + resizedBox!.width).toBeLessThanOrEqual(320);
    expect(resizedBox!.y).toBeGreaterThanOrEqual(0);
    expect(resizedBox!.y + resizedBox!.height).toBeLessThanOrEqual(568);
  });
});

test.describe('cambio obligatorio de contraseña', () => {
  test.use({ viewport: { width: 393, height: 852 } });

  test('mantiene visibles los controles de cambio obligatorio sin overflow', async ({ page, apiMocks }) => {
    mockCurrentSession(apiMocks, sessions.forcedChange);
    await page.goto('/change-password');

    await expect(page.getByRole('heading', { name: 'Cambiar contraseña' })).toBeVisible();
    const submit = page.getByRole('button', { name: 'Guardar contraseña', exact: true });
    await expectTouchTarget(submit);
    await submit.scrollIntoViewIfNeeded();
    await expect(submit).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('resoluciones complementarias', () => {
  test.describe('360 × 800', () => {
    test.use({ viewport: { width: 360, height: 800 } });

    test('mantiene la acción de entrada accesible en móvil', async ({ page, apiMocks }) => {
      mockEmployeeAttendance(apiMocks);
      await page.goto('/employee');

      const enter = page.getByRole('button', { name: 'Entrar en jornada', exact: true });
      await expectTouchTarget(enter);
      await expectNoHorizontalOverflow(page);
    });
  });

  test.describe('430 × 932', () => {
    test.use({ viewport: { width: 430, height: 932 } });

    test('mantiene accesible la extracción del auditor', async ({ page, apiMocks }) => {
      mockAuditor(apiMocks);
      await page.goto('/auditor');

      await expectTouchTarget(page.getByRole('button', { name: 'Extraer datos', exact: true }));
      await expectNoHorizontalOverflow(page);
    });
  });

  test.describe('1024 × 768', () => {
    test.use({ viewport: { width: 1024, height: 768 } });

    test('mantiene el dashboard administrativo contenido en tablet horizontal', async ({ page, apiMocks }) => {
      mockAdminLanding(apiMocks);
      await page.goto('/');

      await expect(page.getByRole('main')).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });
  });

  for (const viewport of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    test.describe(`${viewport.width} × ${viewport.height}`, () => {
      test.use({ viewport });

      test('mantiene el dashboard administrativo sin overflow global', async ({ page, apiMocks }) => {
        mockAdminLanding(apiMocks);
        await page.goto('/');

        await expect(page.getByRole('main')).toBeVisible();
        await expectNoHorizontalOverflow(page);
      });
    });
  }
});
