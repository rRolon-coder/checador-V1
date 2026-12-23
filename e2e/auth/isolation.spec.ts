import { expect, test } from '../fixtures';

const isolationTest = test.extend<{ allowUnexpectedApiRequests: boolean }>({
  allowUnexpectedApiRequests: async ({}, use) => {
    await use(true);
  },
});

isolationTest('bloquea y registra una API no simulada sin alcanzar un backend', async ({ page, unexpectedApiRequests }) => {
  await page.goto('/login');

  const response = await page.evaluate(async () => {
    const result = await fetch('/api/e2e-route-not-stubbed');
    return { status: result.status, body: await result.json() as { code?: string } };
  });

  expect(response.status).toBe(404);
  expect(response.body.code).toBe('E2E_ROUTE_NOT_STUBBED');
  await expect.poll(() => unexpectedApiRequests).toEqual(['GET /api/e2e-route-not-stubbed']);
});
