/**
 * SAHYTA — IndexedDB Wrapper (Phase 2)
 *
 * Database: sahyta-offline (v2)
 * Object Stores:
 *   outbox         — offline POST/PATCH queue
 *   roster_cache   — cached duty roster data
 *   personnel_cache — cached personnel records
 *   tile_meta      — downloaded tile region metadata
 */

const DB_NAME = 'sahyta-offline';
const DB_VERSION = 2;

let _db = null;

/**
 * Open (or reuse) the IndexedDB connection.
 * @returns {Promise<IDBDatabase>}
 */
export function openDB() {
  if (_db) return Promise.resolve(_db);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Offline outbox
      if (!db.objectStoreNames.contains('outbox')) {
        const outboxStore = db.createObjectStore('outbox', { keyPath: 'id' });
        outboxStore.createIndex('by_status', 'status');
        outboxStore.createIndex('by_timestamp', 'timestamp');
      }

      // Roster cache
      if (!db.objectStoreNames.contains('roster_cache')) {
        db.createObjectStore('roster_cache', { keyPath: 'cache_key' });
      }

      // Personnel cache
      if (!db.objectStoreNames.contains('personnel_cache')) {
        db.createObjectStore('personnel_cache', { keyPath: 'cache_key' });
      }

      // Tile metadata (which districts/areas have been pre-downloaded)
      if (!db.objectStoreNames.contains('tile_meta')) {
        db.createObjectStore('tile_meta', { keyPath: 'region_id' });
      }
    };

    request.onsuccess = (event) => {
      _db = event.target.result;
      resolve(_db);
    };

    request.onerror = (event) => {
      console.error('[IDB] Open failed:', event.target.error);
      reject(event.target.error);
    };
  });
}

// ─────────────────────────────────────────────────────────
// OUTBOX OPERATIONS
// ─────────────────────────────────────────────────────────

/**
 * Add an item to the offline outbox.
 * @param {{ action: string, endpoint: string, payload: object, method?: string }} item
 * @returns {Promise<string>} The generated ID
 */
export async function addToOutbox(item) {
  const db = await openDB();
  const id = `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const record = {
    id,
    action: item.action,
    endpoint: item.endpoint,
    payload: item.payload,
    method: item.method || 'POST',
    client_request_id: item.client_request_id || id,
    status: 'PENDING',          // PENDING | FAILED | SYNCED
    error_message: null,
    timestamp: new Date().toISOString(),
    retry_count: 0,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readwrite');
    const store = tx.objectStore('outbox');
    const req = store.add(record);
    req.onsuccess = () => resolve(id);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Get all outbox items (ordered by timestamp ascending).
 * @param {string} [status='PENDING'] - Filter by status
 * @returns {Promise<Array>}
 */
export async function getOutbox(status = 'PENDING') {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readonly');
    const store = tx.objectStore('outbox');
    const req = store.getAll();
    req.onsuccess = () => {
      const items = req.result
        .filter(item => item.status === status)
        .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

/**
 * Count pending outbox items.
 * @returns {Promise<number>}
 */
export async function getOutboxCount() {
  try {
    const pending = await getOutbox('PENDING');
    const failed = await getOutbox('FAILED');
    return pending.length + failed.length;
  } catch {
    return 0;
  }
}

/**
 * Remove an outbox item by ID (called on successful sync).
 * @param {string} id
 */
export async function removeFromOutbox(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readwrite');
    const store = tx.objectStore('outbox');
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Mark an outbox item as FAILED with an error message.
 * @param {string} id
 * @param {string} errorMessage
 */
export async function markOutboxFailed(id, errorMessage) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readwrite');
    const store = tx.objectStore('outbox');
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const item = getReq.result;
      if (!item) return resolve();
      item.status = 'FAILED';
      item.error_message = errorMessage;
      item.retry_count = (item.retry_count || 0) + 1;
      const putReq = store.put(item);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

/**
 * Clear all SYNCED items from outbox.
 */
export async function clearSyncedOutbox() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('outbox', 'readwrite');
    const store = tx.objectStore('outbox');
    const req = store.getAll();
    req.onsuccess = () => {
      const synced = req.result.filter(i => i.status === 'SYNCED');
      let count = synced.length;
      if (count === 0) return resolve();
      for (const item of synced) {
        store.delete(item.id).onsuccess = () => {
          count--;
          if (count === 0) resolve();
        };
      }
    };
    req.onerror = () => reject(req.error);
  });
}

// ─────────────────────────────────────────────────────────
// ROSTER CACHE
// ─────────────────────────────────────────────────────────

/**
 * Save roster data to cache with a key (e.g. "site:Mumbai-North:2026-07-02").
 * @param {string} key
 * @param {Array} data
 */
export async function cacheRoster(key, data) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('roster_cache', 'readwrite');
    const store = tx.objectStore('roster_cache');
    const req = store.put({ cache_key: key, data, cached_at: new Date().toISOString() });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Get cached roster data by key.
 * @param {string} key
 * @returns {Promise<Array|null>}
 */
export async function getRosterCache(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('roster_cache', 'readonly');
    const store = tx.objectStore('roster_cache');
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result?.data || null);
    req.onerror = () => reject(req.error);
  });
}

// ─────────────────────────────────────────────────────────
// PERSONNEL CACHE
// ─────────────────────────────────────────────────────────

/**
 * Save personnel list to cache.
 * @param {string} key  — e.g. "all", "org:xyz", "site:Mumbai"
 * @param {Array} data
 */
export async function cachePersonnel(key, data) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('personnel_cache', 'readwrite');
    const store = tx.objectStore('personnel_cache');
    const req = store.put({ cache_key: key, data, cached_at: new Date().toISOString() });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Get cached personnel data by key.
 * @param {string} key
 * @returns {Promise<Array|null>}
 */
export async function getPersonnelCache(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('personnel_cache', 'readonly');
    const store = tx.objectStore('personnel_cache');
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result?.data || null);
    req.onerror = () => reject(req.error);
  });
}

// ─────────────────────────────────────────────────────────
// TILE METADATA
// ─────────────────────────────────────────────────────────

/**
 * Store tile download metadata for a region.
 * @param {object} region - { region_id, name, bounds, zoom_levels, tile_count, downloaded_at, size_bytes }
 */
export async function saveTileRegion(region) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tile_meta', 'readwrite');
    const store = tx.objectStore('tile_meta');
    const req = store.put(region);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Get all downloaded tile regions.
 * @returns {Promise<Array>}
 */
export async function getAllTileRegions() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tile_meta', 'readonly');
    const store = tx.objectStore('tile_meta');
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Remove a tile region record.
 * @param {string} regionId
 */
export async function removeTileRegion(regionId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tile_meta', 'readwrite');
    const store = tx.objectStore('tile_meta');
    const req = store.delete(regionId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
