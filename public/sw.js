// Lets the installed app open offline. Market data always comes from the network.
const CACHE = 'fundx-v4';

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
