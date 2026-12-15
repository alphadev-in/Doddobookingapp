// Doddo service worker: offline app shell, faster repeat loads, and background Web Push notifications.
// Private pages (dashboard, booking, account, admin, notifications) and APIs are never cached.
const CACHE = 'doddo-shell-v5';
const PAGES = 'doddo-pages-v1';
const SHELL = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/logo.png',
];
const OFFLINE = '/offline.html';
const PRIVATE_PREFIXES = ['/api/', '/dashboard', '/booking', '/admin', '/account', '/notifications', '/onboarding', '/login'];

self.addEventListener('install', (event) => {
  // Cache each file separately so one missing asset never blocks installation.
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key !== PAGES).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isPrivate(pathname) {
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix.replace(/\/$/, '') || pathname.startsWith(prefix));
}

function isStaticAsset(pathname) {
  return pathname.startsWith('/_astro/') || /\.(?:css|js|mjs|png|jpg|jpeg|webp|avif|svg|ico|woff2?|ttf|otf|webmanifest)$/.test(pathname);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isPrivate(url.pathname)) return;

  // Navigations: network first, then a previously cached public page, then the offline screen.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(PAGES).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      } catch {
        const cached = await caches.match(request);
        return cached || (await caches.match(OFFLINE)) || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  // Hashed build assets and icons: cache first, then network (and cache the result).
  if (isStaticAsset(url.pathname) || SHELL.includes(url.pathname)) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    })());
  }
});

// ---------- Web Push (works while the app is in the background or closed) ----------

function readPayload(event) {
  const fallback = { title: 'Doddo', body: 'You have a new update.', url: '/notifications' };
  if (!event.data) return fallback;
  try {
    const parsed = event.data.json();
    return { ...fallback, ...(parsed && typeof parsed === 'object' ? parsed : { text: String(parsed) }) };
  } catch {
    try { return { ...fallback, body: event.data.text() || fallback.body }; } catch { return fallback; }
  }
}

self.addEventListener('push', (event) => {
  const data = readPayload(event);
  const actions = [{ action: 'open', title: 'Open' }, { action: 'dismiss', title: 'Dismiss' }];
  const options = {
    body: data.body,
    icon: data.icon || '/icon-192.png',
    badge: data.badge || '/icon-192.png',
    tag: data.tag || data.url || 'doddo-update',
    renotify: true,
    vibrate: [90, 50, 90],
    timestamp: Date.now(),
    actions,
    data: { url: data.url || '/notifications' },
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(data.title, options);
    // Let any open Doddo window show a native-style in-app alert too.
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      client.postMessage({ type: 'push', payload: data });
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const target = (event.notification.data && event.notification.data.url) || '/notifications';
  const url = new URL(target, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        const focused = await client.focus().catch(() => null);
        if (focused && 'navigate' in focused) await focused.navigate(url).catch(() => {});
        return focused || client;
      }
    }
    return self.clients.openWindow(url);
  })());
});

// Keeps background notifications working if the browser rotates the push subscription.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const res = await fetch('/api/push/public-key', { credentials: 'same-origin' });
      const { publicKey } = await res.json();
      if (!publicKey) return;
      const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
      const raw = atob((publicKey + padding).replace(/-/g, '+').replace(/_/g, '/'));
      const applicationServerKey = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const subscription = event.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      await fetch('/api/push/subscribe', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
      });
    } catch {
      // Best-effort; the app will re-subscribe next time it opens.
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
