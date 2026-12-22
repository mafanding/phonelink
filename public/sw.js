/* PhoneLink service worker: Web Push notifications for SMS and incoming calls. */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'PhoneLink';
  const body = typeof data.body === 'string' ? data.body : '';
  const tag = typeof data.tag === 'string' && data.tag ? data.tag : `phonelink-${Date.now()}`;
  const url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/';
  const options = {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag,
    data: { url, kind: typeof data.kind === 'string' ? data.kind : '' },
  };
  if (data.kind === 'incoming_call') {
    options.requireInteraction = true;
  }
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = event.notification.data && typeof event.notification.data.url === 'string' ? event.notification.data.url : '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          try {
            await client.focus();
          } catch {}
          if ('navigate' in client) {
            try {
              await client.navigate(url);
              return;
            } catch {}
          }
          return;
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(url);
    })()
  );
});
