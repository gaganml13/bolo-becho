/* Bolo Becho service worker. Built into dist/sw.js by the `serviceWorker` plugin in vite.config.ts,
 * which fills in VERSION and PRECACHE (every file of the build). Not used in `vite dev`.
 *
 *  - App shell (HTML, JS, CSS, icons, sample images): precached, cache-first. Navigations are
 *    network-first, falling back to the cached index.html, so the app opens with no network.
 *  - Google Fonts (Noto Sans + Material Symbols, which draws every icon): cached at install and
 *    refreshed in the background.
 *  - Listing photos: stale-while-revalidate, at most 80 kept.
 *  - Everything else under /api: network only. Offline writes are queued by the app in IndexedDB.
 */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const FONT_CSS = __FONT_CSS__;

const SHELL = `bb-shell-${VERSION}`;
const FONTS = 'bb-fonts-v1';
const PHOTOS = 'bb-photos-v1';
const MAX_PHOTOS = 80;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      await shell.addAll(PRECACHE);
      await cacheFonts().catch(() => {}); // best effort: offline icons need these
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('bb-shell-') && key !== SHELL) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

/** Fetches the font stylesheets and every font file they reference (the CSS differs per browser). */
async function cacheFonts() {
  const cache = await caches.open(FONTS);
  for (const href of FONT_CSS) {
    const res = await fetch(href, { mode: 'cors' });
    if (!res.ok) continue;
    await cache.put(href, res.clone());
    const css = await res.text();
    const urls = [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1]);
    await Promise.all(urls.map((u) => fetch(u, { mode: 'cors' }).then((r) => r.ok && cache.put(u, r)).catch(() => {})));
  }
}

async function cacheFirst(request, cacheName) {
  const hit = await caches.match(request, { ignoreSearch: false });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) (await caches.open(cacheName)).put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const refresh = fetch(request)
    .then(async (res) => {
      if (res.ok || res.type === 'opaque') {
        await cache.put(request, res.clone());
        if (limit) await trim(cache, limit);
      }
      return res;
    })
    .catch(() => hit);
  return hit ?? refresh;
}

async function trim(cache, limit) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(k);
}

async function navigate(request) {
  try {
    const res = await fetch(request);
    if (res.ok) (await caches.open(SHELL)).put('/index.html', res.clone());
    return res;
  } catch {
    return (await caches.match('/index.html')) ?? new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(request, FONTS));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(navigate(request));
    return;
  }
  if (/^\/api\/listings\/[A-Za-z0-9]+\/photo$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, PHOTOS, MAX_PHOTOS));
    return;
  }
  if (url.pathname.startsWith('/api/')) return; // network only
  event.respondWith(cacheFirst(request, SHELL));
});

/** The page asks the new worker to take over at once after an update. */
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});
