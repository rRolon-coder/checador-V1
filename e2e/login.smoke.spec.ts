import { expect, test } from './fixtures';

test('muestra la pantalla de inicio de sesión sin contactar al backend real', async ({ page, interceptedApiRequests }, testInfo) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];
  const unexpectedResponses: string[] = [];

  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('requestfailed', (request) => {
    failedRequests.push(`${request.method()} ${new URL(request.url()).pathname}: ${request.failure()?.errorText ?? 'sin detalle'}`);
  });
  page.on('response', (response) => {
    const responseUrl = new URL(response.url());
    const isExpectedSessionResponse = responseUrl.pathname === '/api/auth/me' && response.status() === 401;
    if (response.status() >= 400 && !isExpectedSessionResponse) {
      unexpectedResponses.push(`${response.status()} ${responseUrl.pathname}`);
    }
  });

  let documentStatus: number | null = null;
  try {
    const documentResponse = await page.goto('/login');
    documentStatus = documentResponse?.status() ?? null;
  } finally {
    const root = page.locator('#root');
    const rootHtml = (await root.count()) > 0 ? await root.innerHTML() : '<root ausente>';
    await testInfo.attach('e2e-diagnostics.json', {
      body: JSON.stringify({
        documentStatus,
        finalUrl: page.url(),
        rootHtml,
        pageErrors,
        consoleErrors,
        failedRequests,
        unexpectedResponses,
        interceptedApiRequests,
      }, null, 2),
      contentType: 'application/json',
    });
  }

  await expect(page.getByRole('heading', { name: 'Inicia sesión' })).toBeVisible();
  await expect(page.getByLabel('Usuario')).toBeVisible();
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Comenzar' })).toBeVisible();
});
