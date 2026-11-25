const CACHE_NAME = 'heartharbor-shell-v5';
const APP_SHELL = ['/', '/manifest.json', '/favicon.svg', '/app-icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
          return response;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  if (/\/static\//.test(url.pathname) || /\.(?:css|js|svg|png|webp|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title = payload.title || '心屿';
  const body = payload.body || '有一件重要的事想提醒你。';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/app-icon.svg',
      badge: '/favicon.svg',
      data: payload.data || {},
      tag: payload.data?.task_id || payload.data?.reminder_id || 'xinyu-care',
      renotify: false,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  let target = '/#today';
  if (data.session_id) {
    target = `/#chat/${encodeURIComponent(data.session_id)}`;
  } else if (data.task_type === 'weekly_review') {
    target = '/#companion/review';
  } else if (data.type === 'growth_reminder') {
    target = '/#growth';
  } else if (data.type === 'care') {
    target = '/#companion/notifications';
  }
  if (data.notification_id) {
    target = `/?notification_id=${encodeURIComponent(
      data.notification_id
    )}${target}`;
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(
      (clients) => {
        const existing = clients.find((client) => 'focus' in client);
        if (existing) {
          existing.navigate(target).catch(() => {});
          return existing.focus();
        }
        return self.clients.openWindow(target);
      }
    )
  );
});
