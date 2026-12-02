/* LaundryTrack service worker: only shows phone alarms (dryer due, gas emergency) sent by the "push" function.
   It caches nothing, so every visit still loads the newest app. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (_) { m = { title: 'LaundryTrack', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(m.title || 'LaundryTrack', {
    body: m.body || '',
    tag: m.tag || undefined,            // same tag as the in-app alarm, so a phone never shows the same alarm twice
    renotify: true,
    requireInteraction: !!m.urgent,     // gas emergency and "dryer ready now" stay until tapped
    vibrate: [300, 150, 300, 150, 300],
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: '/' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => new URL(c.url).origin === self.location.origin);
    return open ? open.focus() : self.clients.openWindow('/');
  }));
});
