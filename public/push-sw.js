// Imported by the generated service worker (see vite.config.ts workbox.importScripts).
// Handles Web Push messages that arrive while SceneMate is closed or in the background.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'SceneMate', body: event.data ? event.data.text() : '' };
  }
  const scope = self.registration.scope;
  const title = data.title || 'SceneMate';
  const options = {
    body: data.body || '',
    tag: data.tag || 'scenemate',
    icon: new URL('icons/icon-192.png', scope).href,
    badge: new URL('icons/icon-192.png', scope).href,
    data: { url: data.url || '' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || '';
  let targetUrl = self.registration.scope;
  try {
    if (/^https?:\/\//i.test(rawUrl)) targetUrl = rawUrl;
    else if (rawUrl) targetUrl = new URL(String(rawUrl).replace(/^\/+/, ''), self.registration.scope).href;
  } catch {
    targetUrl = self.registration.scope;
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        const focused = await client.focus();
        if (focused && 'navigate' in focused && focused.url !== targetUrl) {
          try { await focused.navigate(targetUrl); } catch { /* navigation can fail while offline */ }
        }
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
  })());
});
