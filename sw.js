/* ====================================================================
 * Old Wilsonians Football Club (OWFC) — Layer 2 Service Worker
 * ==================================================================== */

const CACHE_VERSION = 'owfc-pwa-v25';
const STATIC_CACHE = 'owfc-static-v25';
const DATA_CACHE = 'owfc-data-v25';
const PUBLIC_API_CACHE_PATHS = new Set([
  '/api/squad-roster',
  '/api/team-sheets'
]);
const ACTIVE_CACHES = [STATIC_CACHE, DATA_CACHE];

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/offline.html',
  '/style.css',
  '/matches-data.js',
  '/player-stats-data.js',
  '/pwa.js',
  '/supabase-client.js',
  '/architect-dialog.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/favicon.png',
  '/logo.png'
];

const CDN_HOSTS = new Set([
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

/**
 * Strip the redirected flag from followed redirect responses (e.g. Cloudflare Pretty URLs)
 * so cached responses can safely satisfy browser navigate requests.
 */
async function toCleanResponse(response) {
  if (!response || !response.redirected) return response;
  const body = await response.clone().arrayBuffer();
  const headers = new Headers(response.headers);
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function shouldBypassRequest(url) {
  const host = url.hostname.toLowerCase();
  if (url.origin === self.location.origin && url.pathname === '/api/supabase-auth') {
    return true;
  }
  if (url.origin === self.location.origin && url.pathname === '/api/push' && url.searchParams.get('action') !== 'messages') {
    return true;
  }
  if (
    host.endsWith('.supabase.co') ||
    host === 'supabase.co' ||
    url.pathname.includes('/auth/v1/') ||
    url.pathname.includes('/rest/v1/')
  ) {
    return true;
  }
  if (
    host.includes('googletagmanager.com') ||
    host.includes('google-analytics.com') ||
    host.includes('doubleclick.net')
  ) {
    return true;
  }
  return false;
}

function getNavigationCandidates(requestUrl) {
  const url = new URL(requestUrl);
  const path = url.pathname || '/';
  const candidates = [url.href];
  const basePath = url.origin + path;
  if (!candidates.includes(basePath)) candidates.push(basePath);

  if (path === '/' || path === '/index' || path === '/index.html') {
    candidates.push(url.origin + '/', url.origin + '/index.html');
  } else if (path.endsWith('.html')) {
    candidates.push(url.origin + path.slice(0, -5));
  } else if (!path.split('/').pop().includes('.')) {
    const clean = path.replace(/\/+$/, '');
    candidates.push(url.origin + clean + '.html');
  }

  return [...new Set(candidates)];
}

async function handleNavigationRequest(request) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const netResp = await fetch(request.url, {
      credentials: 'same-origin',
      redirect: 'follow'
    });
    if (netResp && netResp.ok) {
      const cleanResp = await toCleanResponse(netResp);
      await cache.put(request, cleanResp.clone());
      if (netResp.url && netResp.url !== request.url) {
        await cache.put(netResp.url, cleanResp.clone());
      }
      return cleanResp;
    }
    if (netResp) {
      return await toCleanResponse(netResp);
    }
  } catch (err) {
    // Offline or network error — fall through to cache lookup
  }

  const candidates = getNavigationCandidates(request.url);
  for (let i = 0; i < candidates.length; i++) {
    const match = await cache.match(candidates[i], { ignoreSearch: i > 0 });
    if (match) return match;
  }

  const offlineMatch = await cache.match('/offline.html');
  if (offlineMatch) return offlineMatch;

  return new Response('Offline — please reconnect and try again.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

async function handleApiGetRequest(request) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const netResp = await fetch(request);
    if (netResp && netResp.ok) {
      await cache.put(request, netResp.clone());
    }
    return netResp;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(
      JSON.stringify({
        error: 'Offline and no cached data available yet.',
        offline: true
      }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8' }
      }
    );
  }
}

async function handleNetworkFirstAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const netResp = await fetch(request);
    if (netResp && netResp.ok) {
      const cleanResp = await toCleanResponse(netResp);
      await cache.put(request, cleanResp.clone());
      return cleanResp;
    }
    if (netResp) {
      return await toCleanResponse(netResp);
    }
  } catch (err) {
    // Offline or network error — fall back to cache
  }
  // Pages ask for files with a version on the end (style.css?v=...), so accept any saved version when offline
  const cached = await cache.match(request) || await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  return Response.error();
}

async function handleStaleWhileRevalidate(request, allowOpaque) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then(async (netResp) => {
      if (!netResp) return netResp;
      if (netResp.ok) {
        const cleanResp = await toCleanResponse(netResp);
        await cache.put(request, cleanResp.clone());
        return cleanResp;
      }
      if (allowOpaque && netResp.type === 'opaque') {
        await cache.put(request, netResp.clone());
      }
      return netResp;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }

  const fresh = await networkPromise;
  if (fresh) return fresh;

  return Response.error();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map(async (assetUrl) => {
          try {
            const resp = await fetch(assetUrl, {
              cache: 'reload',
              credentials: 'same-origin',
              redirect: 'follow'
            });
            if (resp && resp.ok) {
              const cleanResp = await toCleanResponse(resp);
              await cache.put(assetUrl, cleanResp);
            }
          } catch (e) {
            // Do not fail entire SW install if a single optional precache asset hiccups
          }
        })
      );
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.includes(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (shouldBypassRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(request));
    return;
  }

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith('/api/')) {
      if (PUBLIC_API_CACHE_PATHS.has(url.pathname)) {
        event.respondWith(handleApiGetRequest(request));
      } else {
        event.respondWith(fetch(request));
      }
      return;
    }
    if (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
      event.respondWith(handleNetworkFirstAsset(request));
      return;
    }
    event.respondWith(handleStaleWhileRevalidate(request, false));
    return;
  }

  if (CDN_HOSTS.has(url.hostname.toLowerCase())) {
    event.respondWith(handleStaleWhileRevalidate(request, true));
  }
});

function swUrlBase64ToUint8Array(base64String) {
  const pad = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

self.addEventListener('message', (event) => {
  if (event?.data?.type === 'CLEAR_MEMBER_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('owcc-data-')).map((k) => caches.delete(k)))
      )
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch (e) {
      try {
        payload = { body: event.data.text() };
      } catch (err) {
        payload = {};
      }
    }
  }

  const title = String(payload.title || 'Old Wilsonians CC');
  const options = {
    body: String(payload.body || 'New club update available. Tap to view.'),
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: String(payload.tag || 'owcc-club-alert'),
    renotify: true,
    data: {
      url: String(payload.url || '/team-sheets.html'),
      topic: String(payload.topic || 'all'),
      openMessages: Boolean(payload.openMessages)
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const rawUrl = data.url || '/team-sheets.html';
  const target = new URL(rawUrl, self.location.origin);
  if (data.openMessages) {
    target.searchParams.set('owcc_messages', '1');
  }
  const targetUrl = target.href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        try {
          if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
            if (client.url !== targetUrl && 'navigate' in client) {
              await client.navigate(targetUrl);
            }
            return client.focus();
          }
        } catch (e) {}
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        let applicationServerKey = event.oldSubscription?.options?.applicationServerKey || null;
        if (!applicationServerKey) {
          const cfgResp = await fetch('/api/push', { cache: 'no-store' });
          if (cfgResp.ok) {
            const cfg = await cfgResp.json();
            if (cfg && cfg.publicKey) {
              applicationServerKey = swUrlBase64ToUint8Array(cfg.publicKey);
            }
          }
        }
        if (!applicationServerKey) return;
        const newSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey
        });
        await fetch('/api/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'subscribe',
            subscription: newSub.toJSON()
          })
        });
      } catch (e) {}
    })()
  );
});
