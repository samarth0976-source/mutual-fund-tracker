// Lets the installed app open offline. Market data always comes from the network.
const CACHE = 'fundx-v5';

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/', '/icons/icon-192.png'])));
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        for (const name of await caches.keys()) {
            if (name !== CACHE) await caches.delete(name);
        }
        await self.clients.claim();
    })());
});

const fetchAndStore = async (request, key = request) => {
    const response = await fetch(request);
    if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(key, response.clone());
    }
    return response;
};

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
    // Opened directly, but not a page of the app
    if (['/sitemap.xml', '/robots.txt'].includes(url.pathname)) return;

    if (request.mode === 'navigate') {
        // Every page is the same file, so one stored copy is enough
        event.respondWith(fetchAndStore(request, '/').catch(() => caches.match('/')));
    } else if (url.pathname.startsWith('/assets/')) {
        // These files get a new name whenever they change
        event.respondWith(caches.match(request).then((stored) => stored || fetchAndStore(request)));
    } else {
        event.respondWith(fetchAndStore(request).catch(async () => await caches.match(request) || Response.error()));
    }
});

// ===== Alerts =====

self.addEventListener('push', (event) => {
    let alert = {};
    try {
        alert = event.data.json();
    } catch {
        // Browsers require showing something for every message
    }
    event.waitUntil(self.registration.showNotification(alert.title || 'FundX', {
        body: alert.text || 'Open FundX to see what happened.',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-96.png',
        tag: alert.key, // The same alert replaces itself
        data: { path: alert.path || '/' }
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = new URL(event.notification.data?.path || '/', location.origin);
    // Only ever open our own pages
    const target = url.origin === location.origin ? url.href : location.origin;
    event.waitUntil((async () => {
        const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (!open) return self.clients.openWindow(target);
        await open.focus().catch(() => {}); // Not always allowed, and the page matters more
        return open.navigate(target).catch(() => self.clients.openWindow(target));
    })());
});
