import type { Page, Route } from '@playwright/test';

import { jsonResponse, mockCurrentSession, sessions, test as baseTest } from '../auth/fixtures';
export { makePersonalState, mockEmployeeAttendance } from '../attendance/fixtures';

export { expect, jsonResponse, mockCurrentSession, sessions } from '../auth/fixtures';
export const test = baseTest;

export const pushDevice = {
  id: '00000000-0000-4700-8000-000000000701',
  deviceLabel: 'Navegador E2E',
  enabled: true,
  createdAt: '2030-01-15T15:00:00.000Z',
  lastSuccessAt: null,
};

export async function installPushBrowserApis(
  page: Page,
  permission: NotificationPermission,
): Promise<void> {
  await page.addInitScript((initialPermission) => {
    type NotificationState = { requestPermissionCalls: number };
    const state: NotificationState = { requestPermissionCalls: 0 };
    Object.defineProperty(window, '__e2eNotificationState', { configurable: true, value: state });

    class FakeNotification {
      static readonly permission = initialPermission;
      static requestPermission = async () => {
        state.requestPermissionCalls += 1;
        return initialPermission === 'default' ? 'granted' : initialPermission;
      };
    }

    const subscription = {
      toJSON: () => ({
        endpoint: 'https://push.example.test/subscription/e2e',
        expirationTime: null,
        keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) },
      }),
    };
    const registration = {
      waiting: null,
      installing: null,
      controller: null,
      addEventListener: () => undefined,
      pushManager: {
        getSubscription: async () => null,
        subscribe: async () => subscription,
      },
    };
    const serviceWorker = {
      controller: null,
      addEventListener: () => undefined,
      register: async () => registration,
      getRegistration: async () => registration,
    };

    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(window, 'Notification', { configurable: true, value: FakeNotification });
    Object.defineProperty(window, 'PushManager', { configurable: true, value: class PushManager {} });
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker });
  }, permission);
}

export function mockEnabledPush(
  apiMocks: Map<string, (route: Route) => Promise<void>>,
  onRegistration?: (route: Route) => Promise<void>,
) {
  apiMocks.set('GET /api/push/config', route => jsonResponse(route, 200, {
    enabled: true,
    publicKey: 'BDJxt3unHC24SpUl9jv6gy3OJQZHefTk1Vdtcr1y2DesMb7ErqnDrRp_fHedU0MjwcoiKViwoaKTEAq_LVHvlqg',
  }));
  apiMocks.set('GET /api/push/subscriptions', route => jsonResponse(route, 200, { items: [] }));
  apiMocks.set('POST /api/push/subscriptions', onRegistration ?? (route => jsonResponse(route, 201, pushDevice)));
}

export function notificationState(page: Page): Promise<number> {
  return page.evaluate(() => {
    const state = (window as Window & { __e2eNotificationState?: { requestPermissionCalls: number } }).__e2eNotificationState;
    return state?.requestPermissionCalls ?? 0;
  });
}
