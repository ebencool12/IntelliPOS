/**
 * Enterprise PWA Service Worker for IntelliPOS App Shell Caching
 * 
 * Blueprint Requirement 1:
 * - Asset Caching: Intercepts page loads and serves the UI straight from disk storage when offline.
 * - Offline App Shell: Guarantees POS and cashier interface load when internet or local router dies.
 *
 * Strategy: NETWORK-FIRST for everything.
 *   The previous cache-first (stale-while-revalidate) strategy served old JS bundles,
 *   which made the offline app behave like an outdated build (old POS layout, removed
 *   Superadmin features re-appearing). Now the network is always preferred and every
 *   successful response refreshes the cache, so offline mode runs the exact same code
 *   that was last loaded online.
 */

// Bump this whenever the caching strategy changes — old caches are evicted on activate.
const CACHE_NAME = 'intellipos-appshell-v5';
const SHELL_URL = '/index.html';
const PRECACHE_ASSETS = [
  '/',
  SHELL_URL,
  '/manifest.json',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

// Install: Cache critical App Shell resources
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .catch((err) => console.warn('[SW] Precache skipped:', err))
      .then(() => self.skipWaiting())
  );
});

// Activate: Prune all stale caches immediately and claim clients
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              console.log('[SW] Evicting deprecated cache:', key);
              return caches.delete(key);
            }
            return undefined;
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

function isCacheable(response) {
  return response && response.status === 200 && (response.type === 'basic' || response.type === 'cors');
}

async function putInCache(request, response) {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response);
  } catch {
    // Quota or opaque response issues should never break the page
  }
}

// Offline lookup: exact URL first, then ignore the query string so that
// Vite cache-busting params (?t=…, ?v=…) still resolve to the latest copy.
async function matchFromCache(request) {
  const exact = await caches.match(request);
  if (exact) return exact;
  return caches.match(request, { ignoreSearch: true });
}

// Fetch: Network-first with cache fallback
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 1. Bypass Service Worker completely for localhost/dev server modules, Vite HMR, API, and metrics
  if (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/metrics') ||
    url.protocol === 'ws:' ||
    url.protocol === 'wss:'
  ) {
    return;
  }

  // 2. Navigation Requests (page loads & refreshes) — always try the live shell first
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheable(response)) {
            putInCache(SHELL_URL, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cached = (await caches.match(SHELL_URL)) || (await caches.match('/'));
          return cached || new Response('IntelliPOS is offline and the app shell is not cached yet.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain' },
          });
        })
    );
    return;
  }

  // 3. Static Assets (Scripts, Styles, Fonts, Icons, WASM) — network-first, cache as fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (isCacheable(response)) {
          putInCache(request, response.clone());
        }
        return response;
      })
      .catch(async () => {
        const cached = await matchFromCache(request);
        return cached || Response.error();
      })
  );
});
