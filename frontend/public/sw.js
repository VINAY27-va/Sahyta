/**
 * SAHYTA — Service Worker (Phase 2 — Full Offline-First)
 *
 * Caching strategies:
 *   App Shell (HTML/CSS/JS)  → Cache-First
 *   Map tiles (OSM)          → Cache-First, max 10,000 entries (~50MB)
 *   API GET responses        → Network-First, fallback to cache
 *   Photos (/media/)         → Cache-First with 50MB size guard
 *   AI Knowledge Base JSON   → Cache-First
 *
 * Offline Outbox:
 *   Handled by api.js + idb.js in the main thread via the `online` event.
 *   SW registers a Background Sync tag as a belt-and-suspenders fallback.
 *
 * Map Tile Pre-Download:
 *   Receives PRECACHE_TILES message with { bounds, minZoom, maxZoom }
 *   Calculates all tile URLs and fetches + caches them.
 *   Posts progress back: { type: 'TILE_PROGRESS', done, total, regionId }
 */

const CACHE_VERSION = 'sahyta-v2';
const APP_CACHE    = `${CACHE_VERSION}-app`;
const TILE_CACHE   = `${CACHE_VERSION}-tiles`;
const API_CACHE    = `${CACHE_VERSION}-api`;
const MEDIA_CACHE  = `${CACHE_VERSION}-media`;

const MAX_TILE_ENTRIES  = 10000;
const MAX_MEDIA_BYTES   = 50 * 1024 * 1024; // 50MB guard (estimated)

// App shell resources to pre-cache on install
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.svg',
  '/icons.svg',
];

// External resources to cache on first use
const CDN_RESOURCES = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
];

// ─────────────────────────────────────────────────────────
// INSTALL — pre-cache app shell
// ─────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => {
      console.log('[SW] Installing: pre-caching app shell');
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[SW] Precache partial failure:', err);
      });
    })
  );
  self.skipWaiting();
});

// ─────────────────────────────────────────────────────────
// ACTIVATE — purge old caches
// ─────────────────────────────────────────────────────────
self.addEventListener('activate', (event) => {
  const CURRENT_CACHES = [APP_CACHE, TILE_CACHE, API_CACHE, MEDIA_CACHE];
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key.startsWith('sahyta-') && !CURRENT_CACHES.includes(key))
          .map((key) => {
            console.log('[SW] Removing stale cache:', key);
            return caches.delete(key);
          })
      );
    }).then(() => self.clients.claim())
  );
});

// ─────────────────────────────────────────────────────────
// FETCH — routing by request type
// ─────────────────────────────────────────────────────────
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET (POST/PATCH/DELETE) — handled by outbox in main thread
  if (event.request.method !== 'GET') return;

  // Map tiles → Cache-First
  if (isTileRequest(url)) {
    event.respondWith(cacheFirst(event.request, TILE_CACHE, MAX_TILE_ENTRIES));
    return;
  }

  // Media (R2 photos) → Cache-First
  if (url.pathname.startsWith('/media/') || url.hostname.includes('r2.cloudflarestorage.com')) {
    event.respondWith(cacheFirstWithSizeLimit(event.request, MEDIA_CACHE));
    return;
  }

  // AI Knowledge Base or static JSON assets → Cache-First
  if (url.pathname.endsWith('.json') && !url.pathname.startsWith('/api/')) {
    event.respondWith(cacheFirst(event.request, APP_CACHE));
    return;
  }

  // API GET requests → Network-First with cache fallback
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(event.request, API_CACHE));
    return;
  }

  // CDN resources (Leaflet etc.) → Cache-First
  if (isCdnResource(url)) {
    event.respondWith(cacheFirst(event.request, APP_CACHE));
    return;
  }

  // Local JS/CSS/SVG/image assets → Cache-First
  if (isLocalAsset(url)) {
    event.respondWith(cacheFirst(event.request, APP_CACHE));
    return;
  }

  // Navigation (HTML pages) → Network-First, fallback to index.html
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(APP_CACHE).then((cache) => cache.put(event.request, copy));
          return response;
        })
        .catch(() =>
          caches.match('/index.html').then(r => r || new Response('Offline', { status: 503 }))
        )
    );
    return;
  }
});

// ─────────────────────────────────────────────────────────
// BACKGROUND SYNC (belt-and-suspenders for outbox)
// ─────────────────────────────────────────────────────────
self.addEventListener('sync', (event) => {
  if (event.tag === 'sahyta-outbox-sync') {
    console.log('[SW] Background sync triggered: sahyta-outbox-sync');
    // Notify all clients to run processQueue
    event.waitUntil(
      self.clients.matchAll({ type: 'window' }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'TRIGGER_SYNC' });
        }
      })
    );
  }
});

// ─────────────────────────────────────────────────────────
// MESSAGES — from app thread
// ─────────────────────────────────────────────────────────
self.addEventListener('message', (event) => {
  const { data } = event;
  if (!data) return;

  switch (data.type) {
    case 'SKIP_WAITING':
      self.skipWaiting();
      break;

    case 'PRECACHE_TILES':
      // { type, regionId, bounds, minZoom, maxZoom }
      event.waitUntil(
        precacheTiles(data, event.source)
      );
      break;

    default:
      // Legacy skipWaiting string
      if (data === 'skipWaiting') self.skipWaiting();
      break;
  }
});

// ─────────────────────────────────────────────────────────
// TILE PRE-DOWNLOAD
// ─────────────────────────────────────────────────────────

/**
 * Generate all OSM tile URLs for a bounding box + zoom range.
 * @param {{ north, south, east, west }} bounds
 * @param {number} minZoom
 * @param {number} maxZoom
 * @returns {string[]}
 */
function generateTileUrls(bounds, minZoom, maxZoom) {
  const urls = [];
  const { north, south, east, west } = bounds;

  for (let z = minZoom; z <= maxZoom; z++) {
    const minX = lonToTileX(west, z);
    const maxX = lonToTileX(east, z);
    const minY = latToTileY(north, z);
    const maxY = latToTileY(south, z);

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        urls.push(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`);
      }
    }
  }
  return urls;
}

function lonToTileX(lon, zoom) {
  return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
}

function latToTileY(lat, zoom) {
  const latRad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
      Math.pow(2, zoom)
  );
}

/**
 * Pre-cache all tiles for a region.
 * Posts progress messages back to the requesting client.
 */
async function precacheTiles(data, sourceClient) {
  const { regionId, bounds, minZoom = 10, maxZoom = 16 } = data;

  const urls = generateTileUrls(bounds, minZoom, maxZoom);
  const total = urls.length;
  let done = 0;
  let failed = 0;

  console.log(`[SW] Pre-caching ${total} tiles for region ${regionId}`);

  const postProgress = (complete) => {
    const msg = { type: 'TILE_PROGRESS', regionId, done, total, failed, complete };
    // Try to notify the source client; fall back to all clients
    if (sourceClient) {
      sourceClient.postMessage(msg);
    } else {
      self.clients.matchAll({ type: 'window' }).then(clients =>
        clients.forEach(c => c.postMessage(msg))
      );
    }
  };

  const cache = await caches.open(TILE_CACHE);

  // Process in batches of 10 (parallel) to avoid overwhelming the network
  const BATCH_SIZE = 10;
  for (let i = 0; i < urls.length; i += BATCH_SIZE) {
    const batch = urls.slice(i, i + BATCH_SIZE);

    await Promise.all(batch.map(async (url) => {
      try {
        // Skip if already cached
        const existing = await cache.match(url);
        if (existing) {
          done++;
          return;
        }

        const response = await fetch(url, {
          headers: { 'User-Agent': 'SAHYTA-PWA/2.0 (Disaster Management App)' },
        });

        if (response.ok) {
          await cache.put(url, response);
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
      done++;
    }));

    // Throttle progress posts (every 50 tiles)
    if (done % 50 === 0 || done === total) {
      postProgress(false);
    }
  }

  // Trim cache if too large
  await trimCache(cache, MAX_TILE_ENTRIES);

  postProgress(true);
  console.log(`[SW] Tile pre-cache complete: ${done - failed}/${total} cached, ${failed} failed`);
}

// ─────────────────────────────────────────────────────────
// STRATEGY HELPERS
// ─────────────────────────────────────────────────────────

/** Cache-First: serve from cache, fetch + cache on miss */
async function cacheFirst(request, cacheName, maxEntries = null) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      await cache.put(request, response.clone());
      if (maxEntries) await trimCache(cache, maxEntries);
    }
    return response;
  } catch {
    return new Response(
      JSON.stringify({ success: false, error: 'Offline. No cached response available.', data: null }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

/** Cache-First with 50MB size estimate guard (for media) */
async function cacheFirstWithSizeLimit(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      await cache.put(request, response.clone());
      // Note: actual byte tracking requires Storage API which is advisory;
      // we rely on trimCache for eviction
      await trimCache(cache, 500); // ~500 photos max
    }
    return response;
  } catch {
    return new Response('', { status: 503 });
  }
}

/** Network-First: try network, fall back to cache */
async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;

    return new Response(
      JSON.stringify({
        success: false,
        error: 'You are offline. Cached data unavailable for this request.',
        data: null,
        timestamp: new Date().toISOString(),
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

/** Trim cache to max entries (FIFO eviction) */
async function trimCache(cache, maxItems) {
  const keys = await cache.keys();
  if (keys.length > maxItems) {
    const toDelete = keys.slice(0, keys.length - maxItems);
    await Promise.all(toDelete.map(k => cache.delete(k)));
  }
}

// ─────────────────────────────────────────────────────────
// URL CLASSIFIERS
// ─────────────────────────────────────────────────────────

function isTileRequest(url) {
  return (
    url.hostname.includes('tile.openstreetmap.org') ||
    url.hostname.includes('tiles.stadiamaps.com') ||
    url.pathname.match(/\/\d+\/\d+\/\d+\.png$/)
  );
}

function isCdnResource(url) {
  return CDN_RESOURCES.some((cdn) => url.href.startsWith(cdn.split('?')[0]));
}

function isLocalAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.endsWith('.js') ||
      url.pathname.endsWith('.css') ||
      url.pathname.endsWith('.svg') ||
      url.pathname.endsWith('.png') ||
      url.pathname.endsWith('.jpg') ||
      url.pathname.endsWith('.webp') ||
      url.pathname.includes('/assets/'))
  );
}
