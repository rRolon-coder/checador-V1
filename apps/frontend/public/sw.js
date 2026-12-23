const CACHE_NAME = 'on-time-static-v2';
const APP_SHELL = '/';
const PUSH_TYPES = new Set(['MEAL_START_REMINDER', 'MEAL_RETURN_REMINDER', 'CHECK_OUT_REMINDER', 'OVERTIME_AVAILABLE', 'OVERTIME_LIMIT_WARNING', 'OVERTIME_LIMIT_REACHED', 'TEST']);

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('push', event => {
  if (!event.data) return;
  let message;
  try { message = event.data.json(); } catch { return; }
  if (message?.version !== 1 || !PUSH_TYPES.has(message.type) || message.url !== '/attendance' || typeof message.title !== 'string' || typeof message.body !== 'string' || typeof message.tag !== 'string' || typeof message.expiresAt !== 'string') return;
  if (Date.parse(message.expiresAt) <= Date.now()) return;
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body,
    tag: message.tag,
    data: { url: message.url },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const requestedUrl = event.notification.data?.url;
  const path = requestedUrl === '/attendance' ? '/employee' : (typeof requestedUrl === 'string' && requestedUrl.startsWith('/') ? requestedUrl : '/employee');
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
    const existing = clientList.find(client => 'focus' in client);
    if (!existing) return clients.openWindow(path);
    return existing.navigate(path).then(client => client?.focus());
  }));
});

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.add(APP_SHELL)));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  const isNavigation = request.mode === 'navigate';
  const isStaticAsset = url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest';
  if (!isNavigation && !isStaticAsset) return;

  if (isNavigation) {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then(cache => cache.put(APP_SHELL, copy));
      }
      return response;
    }).catch(() => caches.match(APP_SHELL).then(response => response || Response.error())));
    return;
  }

  event.respondWith(fetch(request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      void caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
    }
    return response;
  }).catch(() => caches.match(request).then(response => response || Response.error())));
});
