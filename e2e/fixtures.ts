import { test as base, type Route } from '@playwright/test';

export type InterceptedApiRequest = {
  method: string;
  path: string;
  status: number;
};

type E2EFixtures = {
  apiMocks: Map<string, (route: Route) => Promise<void>>;
  allowUnexpectedApiRequests: boolean;
  interceptedApiRequests: InterceptedApiRequest[];
  unexpectedApiRequests: string[];
};

const unauthenticatedResponse = {
  code: 'UNAUTHENTICATED',
  message: 'No hay una sesión activa.',
  requestId: 'e2e-isolated-auth-me',
};

const allowedApiOrigin = new URL(
  process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5174',
).origin;

export const test = base.extend<E2EFixtures>({
  apiMocks: async ({}, use) => {
    await use(new Map());
  },
  allowUnexpectedApiRequests: async ({}, use) => {
    await use(false);
  },
  interceptedApiRequests: async ({}, use) => {
    await use([]);
  },
  unexpectedApiRequests: async ({}, use) => {
    await use([]);
  },
  page: async ({ page, apiMocks, allowUnexpectedApiRequests, interceptedApiRequests, unexpectedApiRequests }, use) => {
    await page.route('**/*', async (route) => {
      const requestUrl = new URL(route.request().url());
      const path = requestUrl.pathname;

      if (path !== '/api' && !path.startsWith('/api/')) {
        await route.continue();
        return;
      }

      if (requestUrl.origin !== allowedApiOrigin) {
        unexpectedApiRequests.push(`${route.request().method()} ${requestUrl.origin}${path}`);
        interceptedApiRequests.push({
          method: route.request().method(),
          path,
          status: 403,
        });
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'E2E_EXTERNAL_API_BLOCKED',
            message: 'Las solicitudes API externas están bloqueadas en pruebas E2E.',
            requestId: 'e2e-isolated-external-api',
          }),
        });
        return;
      }

      if (path === '/api/auth/me') {
        const mock = apiMocks.get(`${route.request().method()} ${path}`);
        if (mock) {
          await mock(route);
          return;
        }
        interceptedApiRequests.push({
          method: route.request().method(),
          path,
          status: 401,
        });
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify(unauthenticatedResponse),
        });
        return;
      }

      const mock = apiMocks.get(`${route.request().method()} ${path}`);
      if (mock) {
        await mock(route);
        return;
      }

      unexpectedApiRequests.push(`${route.request().method()} ${path}`);
      interceptedApiRequests.push({
        method: route.request().method(),
        path,
        status: 404,
      });
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'E2E_ROUTE_NOT_STUBBED',
          message: 'La ruta API no está simulada para esta prueba E2E.',
          requestId: 'e2e-isolated-unmatched',
        }),
      });
    });

    await use(page);

    if (!allowUnexpectedApiRequests && unexpectedApiRequests.length > 0) {
      throw new Error(`La prueba realizó solicitudes API no simuladas: ${unexpectedApiRequests.join(', ')}`);
    }
  },
});

export { expect } from '@playwright/test';
