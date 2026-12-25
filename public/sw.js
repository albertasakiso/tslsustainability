/**
 * TSL Sustainability & TSL Academy — Lightweight Offline Shell Service Worker
 *
 * Security & Correctness Guarantees:
 * - Strictly caches same-origin immutable static assets and SPA shell fallback.
 * - NEVER intercepts, caches, or mutates `/api/*`, `/admin*`, Supabase endpoints, or non-GET requests.
 * - Keeps `/my-pass` and `/checkin` usable inside low-signal conference venues via localStorage pass cache.
 */

const CACHE_VERSION = 'tsl-static-v1';
const CORE_SHELL_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon.ico',
  '/fonts/inter-latin.woff2',
  '/fonts/space-grotesk-latin.woff2',
  '/fonts/jetbrains-mono-latin.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        Promise.allSettled(
          CORE_SHELL_ASSETS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('tsl-static-') && key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isBypassPath(pathname) {
  return (
    pathname.startsWith('/api/') ||
    pathname === '/api' ||
    pathname.startsWith('/admin/') ||
    pathname === '/admin' ||
    pathname.startsWith('/.netlify/')
  );
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/favicon.svg' ||
    pathname === '/favicon.ico'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Strictly same-origin only — never cache external APIs, Supabase, or payment gateways
  if (url.origin !== self.location.origin) return;
  if (isBypassPath(url.pathname)) return;

  // Navigation requests: Network-first with cached SPA shell fallback for offline venue resilience
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put('/', copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = await caches.match('/');
          if (cachedShell) return cachedShell;
          return new Response(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline | TSL Sustainability</title></head><body style="font-family:system-ui,sans-serif;padding:2rem;color:#0f172a;background:#fafbf9"><h1>You appear to be offline</h1><p>Reconnect to the venue network and refresh to load the latest TSL Sustainability content.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // Hashed static bundles and self-hosted fonts: Cache-first with background fill
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(CACHE_VERSION)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        });
      })
    );
  }
});
