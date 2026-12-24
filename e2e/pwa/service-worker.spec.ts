import { expect, mockCurrentSession, test } from './fixtures';

test('continúa funcionando como web cuando el registro del Service Worker falla', async ({ page, apiMocks }) => {
  mockCurrentSession(apiMocks, null);
  await page.addInitScript(() => {
    const serviceWorker = {
      register: async () => { throw new Error('Registro no disponible en este contexto E2E.'); },
      addEventListener: () => undefined,
      controller: null,
    };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  });

  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Inicia sesión' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Comenzar' })).toBeVisible();
});
