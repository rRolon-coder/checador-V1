import { expect, makePersonalState, mockCurrentSession, mockEmployeeAttendance, test } from './fixtures';

async function dispatchInstallPrompt(page: import('@playwright/test').Page, outcome: 'accepted' | 'dismissed') {
  await page.evaluate((choice) => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    const target = window as Window & { __e2eInstallPromptCalls?: number };
    target.__e2eInstallPromptCalls = 0;
    Object.defineProperty(event, 'prompt', {
      value: () => { target.__e2eInstallPromptCalls = (target.__e2eInstallPromptCalls ?? 0) + 1; },
    });
    Object.defineProperty(event, 'userChoice', { value: Promise.resolve({ outcome: choice, platform: 'web' }) });
    window.dispatchEvent(event);
  }, outcome);
}

test('presenta la instalación sólo después de beforeinstallprompt y oculta el aviso tras aceptar', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, null);
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Instalar', exact: true })).toHaveCount(0);

  await dispatchInstallPrompt(page, 'accepted');
  await expect(page.getByRole('status')).toContainText('Instala ON TIME');
  await page.getByRole('button', { name: 'Instalar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Instalar', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => (window as Window & { __e2eInstallPromptCalls?: number }).__e2eInstallPromptCalls)).toBe(1);
});

test('aplaza la instalación durante siete días sin mostrar una confirmación falsa', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, null);
  await page.goto('/login');
  await dispatchInstallPrompt(page, 'dismissed');
  await expect(page.getByRole('button', { name: 'Más tarde', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Más tarde', exact: true }).click();

  await expect(page.getByRole('status')).toHaveCount(0);
  const dismissedUntil = await page.evaluate(() => Number(localStorage.getItem('on-time:pwa-install-dismissed-until')));
  expect(dismissedUntil).toBeGreaterThan(Date.now());
  expect(dismissedUntil - Date.now()).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000);
});

test('oculta el aviso cuando el navegador informa que la instalación fue descartada', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, null);
  await page.goto('/login');
  await dispatchInstallPrompt(page, 'dismissed');
  await page.getByRole('button', { name: 'Instalar', exact: true }).click();
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(page.getByText('La aplicación fue instalada.', { exact: true })).toHaveCount(0);
});

test('no presenta el aviso de instalación cuando la aplicación está en modo standalone', async ({ page, apiMocks }) => {
  mockEmployeeAttendance(apiMocks, { initialState: makePersonalState() });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({ matches: query === '(display-mode: standalone)', media: query, onchange: null, addListener: () => undefined, removeListener: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => false }),
    });
  });
  await page.goto('/employee');
  await dispatchInstallPrompt(page, 'accepted');
  await expect(page.getByRole('button', { name: 'Instalar', exact: true })).toHaveCount(0);
});
