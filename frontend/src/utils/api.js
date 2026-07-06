/**
 * SAHYTA — API Client (Phase 2)
 * Fetch wrapper with JWT, auto-refresh, and IndexedDB offline outbox.
 */

import {
  addToOutbox,
  getOutbox,
  getOutboxCount,
  removeFromOutbox,
  markOutboxFailed,
  clearSyncedOutbox,
} from './idb.js';

export { getOutboxCount };

const API_BASE = import.meta.env.DEV
  ? ''
  : 'https://sahyta-api.sahyta-vinay.workers.dev';

let toastHandler = null;
let screenHandler = null;
let pendingCountHandler = null;

export function registerCallbacks(onToast, onShowScreen, onPendingCount) {
  toastHandler = onToast;
  screenHandler = onShowScreen;
  pendingCountHandler = onPendingCount || null;
}

function showToast(msg, type = 'info') {
  if (toastHandler) toastHandler(msg, type);
  else console.log(`[Toast ${type}]: ${msg}`);
}

async function refreshPendingCount() {
  if (pendingCountHandler) {
    const count = await getOutboxCount();
    pendingCountHandler(count);
  }
}

// ─────────────────────────────────────────────────────────
// CORE REQUEST
// ─────────────────────────────────────────────────────────
async function request(method, path, options = {}) {
  const { body, formData, requireAuth = true } = options;
  const url = `${API_BASE}${path}`;

  const headers = {};
  const token = localStorage.getItem('sahyta_token');

  if (requireAuth && token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const fetchOptions = { method, headers };

  if (formData) {
    fetchOptions.body = formData;
  } else if (body) {
    headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(body);
  }

  // --- Offline queue for mutating requests ---
  const isAuthPath = path.includes('/api/auth');
  if (!navigator.onLine && method !== 'GET' && !isAuthPath) {
    return queueForSync(method, path, body || {}, formData);
  }

  try {
    const response = await fetch(url, fetchOptions);
    const data = await response.json();

    // Handle token expired (401)
    if (response.status === 401) {
      const refreshed = await tryRefreshToken();
      if (refreshed) {
        headers['Authorization'] = `Bearer ${localStorage.getItem('sahyta_token')}`;
        const retryResponse = await fetch(url, { ...fetchOptions, headers });
        return await retryResponse.json();
      } else {
        localStorage.removeItem('sahyta_token');
        localStorage.removeItem('sahyta_refresh_token');
        if (screenHandler) screenHandler('auth');
        return data;
      }
    }

    return data;
  } catch (err) {
    // Network error while online (or fetch failed) — queue writes
    if (method !== 'GET' && !isAuthPath) {
      return queueForSync(method, path, body || {}, formData);
    }
    return {
      success: false,
      error: 'Network error. You may be offline or the server is down.',
      data: null,
      timestamp: new Date().toISOString(),
    };
  }
}

// ─────────────────────────────────────────────────────────
// TOKEN REFRESH
// ─────────────────────────────────────────────────────────
async function tryRefreshToken() {
  const refreshToken = localStorage.getItem('sahyta_refresh_token');
  if (!refreshToken) return false;

  try {
    const response = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });

    if (!response.ok) return false;
    const data = await response.json();

    if (data.success) {
      localStorage.setItem('sahyta_token', data.data.access_token);
      if (data.data.refresh_token) {
        localStorage.setItem('sahyta_refresh_token', data.data.refresh_token);
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// ─────────────────────────────────────────────────────────
// OFFLINE OUTBOX (IndexedDB)
// ─────────────────────────────────────────────────────────

/** Map API path to action name for sync */
function pathToAction(method, path) {
  if (path.includes('/sos') && method === 'POST') return 'CREATE_SOS';
  if (path.includes('/locations') && method === 'POST') return 'UPDATE_LOCATION';
  if (path.includes('/routes') && method === 'POST') return 'CREATE_ROUTE_REPORT';
  if (path.includes('/resources') && method === 'POST') return 'CREATE_RESOURCE';
  if (path.includes('/personnel') && method === 'POST') return 'CREATE_PERSONNEL';
  if (path.includes('/route-photos') && method === 'POST') return 'CREATE_ROUTE_PHOTO';
  if (path.includes('/respond') && method === 'POST') return 'RESPOND_PHOTO_REQUEST';
  if (path.includes('/survey') && method === 'POST') return 'SUBMIT_STRUCTURE_SURVEY';
  return `${method}_${path.split('/').pop().toUpperCase()}`;
}

async function queueForSync(method, path, body, formData) {
  const clientRequestId = `offline_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const action = pathToAction(method, path);

  let payload = body || {};
  if (formData) {
    const fields = {};
    const files = {};
    for (const [key, value] of formData.entries()) {
      if (value instanceof File || value instanceof Blob) {
        files[key] = {
          name: value.name || 'blob',
          type: value.type,
          blob: value
        };
      } else {
        fields[key] = value;
      }
    }
    payload = { isFormData: true, fields, files };
  }

  await addToOutbox({
    action,
    endpoint: path,
    payload,
    method,
    client_request_id: clientRequestId,
  });

  await refreshPendingCount();

  showToast('Saved offline — will sync when connection is restored.', 'warning');

  return {
    success: true,
    data: { queued: true, client_request_id: clientRequestId },
    error: null,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Replay all pending outbox items.
 * Called on `online` event or manual trigger.
 */
export async function processQueue() {
  const pending = await getOutbox('PENDING');
  if (pending.length === 0) return;

  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    try {
      const token = localStorage.getItem('sahyta_token');
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const fetchOptions = {
        method: item.method || 'POST',
        headers,
      };

      if (item.payload && item.payload.isFormData) {
        const formData = new FormData();
        const { fields, files } = item.payload;
        for (const [key, val] of Object.entries(fields || {})) {
          formData.append(key, val);
        }
        for (const [key, fileData] of Object.entries(files || {})) {
          if (fileData && fileData.blob) {
            const file = new File([fileData.blob], fileData.name, { type: fileData.type });
            formData.append(key, file);
          }
        }
        fetchOptions.body = formData;
      } else {
        headers['Content-Type'] = 'application/json';
        fetchOptions.body = JSON.stringify({ ...item.payload, client_request_id: item.client_request_id });
      }

      const res = await fetch(`${API_BASE}${item.endpoint}`, fetchOptions);

      const data = await res.json();

      if (data.success || data.data?.queued === false) {
        await removeFromOutbox(item.id);
        synced++;
      } else {
        await markOutboxFailed(item.id, data.error || 'Server rejected request');
        failed++;
      }
    } catch (err) {
      await markOutboxFailed(item.id, err.message || 'Network error during sync');
      failed++;
    }
  }

  await clearSyncedOutbox();
  await refreshPendingCount();

  if (synced > 0) {
    showToast(`✅ Synced ${synced} offline action${synced > 1 ? 's' : ''}.`, 'success');
  }
  if (failed > 0) {
    showToast(`⚠️ ${failed} item${failed > 1 ? 's' : ''} failed to sync. Check offline queue.`, 'error');
  }

  return { synced, failed };
}

// ─────────────────────────────────────────────────────────
// API METHODS
// ─────────────────────────────────────────────────────────
export const api = {
  // Auth
  register:     (data) => request('POST', '/api/auth/register', { body: data, requireAuth: false }),
  login:        (data) => request('POST', '/api/auth/login', { body: data, requireAuth: false }),
  publicLogin:  (phone) => request('POST', '/api/auth/public', { body: { phone }, requireAuth: false }),
  me:           () => request('GET', '/api/auth/me'),

  // SOS
  createSos:   (data) => request('POST', '/api/sos', { body: data }),
  listSos:     (params = '') => request('GET', `/api/sos${params ? '?' + params : ''}`),
  claimSos:    (id) => request('PATCH', `/api/sos/${id}/claim`),
  resolveSos:  (id) => request('PATCH', `/api/sos/${id}/resolve`),

  // Locations
  updateLocation:  (data) => request('POST', '/api/locations', { body: data }),
  listLocations:   (params = '') => request('GET', `/api/locations${params ? '?' + params : ''}`),
  deleteMyLocation: () => request('DELETE', '/api/locations/mine'),

  // Camps
  listCamps:       (params = '') => request('GET', `/api/camps${params ? '?' + params : ''}`),
  listNearbyCamps: (lat, lng, radius) => request('GET', `/api/camps/nearby?lat=${lat}&lng=${lng}&radius=${radius}`),
  createCamp:      (data) => request('POST', '/api/camps', { body: data }),
  updateCamp:      (id, data) => request('PATCH', `/api/camps/${id}`, { body: data }),
  updateOccupancy: (id, delta) => request('PATCH', `/api/camps/${id}/occupancy`, { body: { delta } }),

  // Routes
  listRoutes:          (params = '') => request('GET', `/api/routes${params ? '?' + params : ''}`),
  createRoute:         (data) => request('POST', '/api/routes', { body: data }),
  createRouteWithPhoto: (formData) => request('POST', '/api/routes', { formData }),
  verifyRoute:         (id) => request('PATCH', `/api/routes/${id}/verify`),

  // Resources
  listResources:  (params = '') => request('GET', `/api/resources${params ? '?' + params : ''}`),
  createResource: (data) => request('POST', '/api/resources', { body: data }),
  updateResource: (id, data) => request('PATCH', `/api/resources/${id}`, { body: data }),

  // Alerts
  createAlert:  (data) => request('POST', '/api/alerts', { body: data }),
  myAlerts:     (params = '') => request('GET', `/api/alerts/mine${params ? '?' + params : ''}`),
  markAlertRead: (id) => request('POST', `/api/alerts/${id}/read`),

  // Users
  listUsers:       (params = '') => request('GET', `/api/users${params ? '?' + params : ''}`),
  changeUserLevel: (id, level) => request('PATCH', `/api/users/${id}/level`, { body: { access_level: level } }),
  verifyUser:      (id) => request('PATCH', `/api/users/${id}/verify`),

  // Personnel (Phase 2)
  listPersonnel:    (params = '') => request('GET', `/api/personnel${params ? '?' + params : ''}`),
  createPersonnel:  (formData) => request('POST', '/api/personnel', { formData }),
  getPersonnel:     (id) => request('GET', `/api/personnel/${id}`),
  updatePersonnel:  (id, formData) => request('PATCH', `/api/personnel/${id}`, { formData }),
  verifyPersonnel:  (id, action) => request('POST', `/api/personnel/${id}/verify`, { body: { action } }),
  checkinPersonnel: (id, data) => request('POST', `/api/personnel/${id}/checkin`, { body: data }),
  checkoutPersonnel: (id) => request('POST', `/api/personnel/${id}/checkout`),
  getCheckinHistory: (id) => request('GET', `/api/personnel/${id}/history`),

  // Roster (Phase 2)
  getRoster:    (params = '') => request('GET', `/api/roster${params ? '?' + params : ''}`),
  createRoster: (data) => request('POST', '/api/roster', { body: data }),

  // SMS (Phase 2)
  sendSmsInbound: (data) => request('POST', '/api/sms/inbound', { body: data }),

  // Route Photos (Phase 3)
  listRoutePhotos: (params = '') => request('GET', `/api/route-photos${params ? '?' + params : ''}`),
  uploadRoutePhoto: (formData) => request('POST', '/api/route-photos', { formData }),
  getRoutePhotosGallery: (routeReportId) => request('GET', `/api/route-photos/gallery/${routeReportId}`),
  verifyRoutePhoto: (id) => request('POST', `/api/route-photos/${id}/verify`),

  // Route Tracks (Phase 3)
  startTrack: (data = {}) => request('POST', '/api/tracks/start', { body: data }),
  addTrackPoint: (data) => request('POST', '/api/tracks/point', { body: data }),
  endTrack: (data) => request('POST', '/api/tracks/end', { body: data }),
  listTracks: (params = '') => request('GET', `/api/tracks${params ? '?' + params : ''}`),
  getTrackDetails: (id) => request('GET', `/api/tracks/${id}`),

  // Photo Requests (Phase 3)
  listPhotoRequests: (params = '') => request('GET', `/api/photo-requests${params ? '?' + params : ''}`),
  createPhotoRequest: (data) => request('POST', '/api/photo-requests', { body: data }),
  respondToPhotoRequest: (id, formData) => request('POST', `/api/photo-requests/${id}/respond`, { formData }),
  updatePhotoRequest: (id, data) => request('PATCH', `/api/photo-requests/${id}`, { body: data }),
  getPhotoRequestResponses: (id) => request('GET', `/api/photo-requests/${id}/responses`),

  // Terrain Intelligence (Phase 3)
  getElevation: (params) => request('GET', `/api/terrain/elevation?${params}`),
  getWaterBodies: (params) => request('GET', `/api/terrain/water-bodies?${params}`),
  getLandCover: (params) => request('GET', `/api/terrain/land-cover?${params}`),
  getFloodRisk: (params) => request('GET', `/api/terrain/flood-risk?${params}`),
  getSafeRoute: (params) => request('GET', `/api/terrain/safe-route?${params}`),

  // Structure & Building Survey (Phase 3)
  listStructures: (params = '') => request('GET', `/api/structures${params ? '?' + params : ''}`),
  discoverStructures: (params = '') => request('POST', `/api/structures/discover?${params}`),
  getStructureDetails: (id) => request('GET', `/api/structures/${id}`),
  submitSurvey: (id, data) => request('POST', `/api/structures/${id}/survey`, { body: data }),
  approveStructure: (id) => request('POST', `/api/structures/${id}/approve`),
  convertToCamp: (id) => request('POST', `/api/structures/${id}/convert-to-camp`),
  listRankedStructures: (params = '') => request('GET', `/api/structures/ranked${params ? '?' + params : ''}`),

  // ── Hospitals & Medical (Phase 4) ──────────────────────────────────────
  listHospitals: (params = '') => request('GET', `/api/hospitals${params ? '?' + params : ''}`, { requireAuth: false }),
  getNearbyHospitals: (lat, lng, radius = 50) => request('GET', `/api/hospitals/nearby?lat=${lat}&lng=${lng}&radius=${radius}`, { requireAuth: false }),
  getHospital: (id) => request('GET', `/api/hospitals/${id}`, { requireAuth: false }),
  createHospital: (data) => request('POST', '/api/hospitals', { body: data }),
  updateHospitalStatus: (id, status) => request('PATCH', `/api/hospitals/${id}/status`, { body: { status } }),
  getHospitalBeds: (id) => request('GET', `/api/hospitals/${id}/beds`, { requireAuth: false }),
  updateBeds: (id, data) => request('PATCH', `/api/hospitals/${id}/beds`, { body: data }),
  getBlood: (id) => request('GET', `/api/hospitals/${id}/blood`, { requireAuth: false }),
  updateBlood: (id, data) => request('PATCH', `/api/hospitals/${id}/blood`, { body: data }),
  getAmbulances: (id) => request('GET', `/api/hospitals/${id}/ambulances`, { requireAuth: false }),
  updateAmbulanceStatus: (id, status) => request('PATCH', `/api/ambulances/${id}/status`, { body: { status } }),
  getDoctors: (id) => request('GET', `/api/hospitals/${id}/doctors`, { requireAuth: false }),
  getMedicines: (id) => request('GET', `/api/hospitals/${id}/medicines`),
  updateMedicines: (id, data) => request('PATCH', `/api/hospitals/${id}/medicines`, { body: data }),
  acknowledgeAlarm: (id) => request('POST', `/api/alarms/${id}/acknowledge`),

  // ── Patients & Triage (Phase 4) ─────────────────────────────────────────
  registerPatient: (formDataOrData) => {
    if (formDataOrData instanceof FormData) return request('POST', '/api/patients', { formData: formDataOrData });
    return request('POST', '/api/patients', { body: formDataOrData });
  },
  getPatient: (id) => request('GET', `/api/patients/${id}`),
  updatePatientLocation: (id, data) => request('PATCH', `/api/patients/${id}/location`, { body: data }),
  updatePatientStatus: (id, status) => request('PATCH', `/api/patients/${id}/status`, { body: { status } }),
  submitAssessment: (formDataOrData) => {
    if (formDataOrData instanceof FormData) return request('POST', '/api/assessments', { formData: formDataOrData });
    return request('POST', '/api/assessments', { body: formDataOrData });
  },
  getPendingAssessments: () => request('GET', '/api/assessments/pending'),
  getAssessment: (id) => request('GET', `/api/assessments/${id}`),
  scoreAssessment: (id, data) => request('PATCH', `/api/assessments/${id}/score`, { body: data }),

  // ── Family Reconnect (Phase 4) ──────────────────────────────────────────
  reportMissing: (formDataOrData) => {
    if (formDataOrData instanceof FormData) return request('POST', '/api/missing', { formData: formDataOrData, requireAuth: false });
    return request('POST', '/api/missing', { body: formDataOrData, requireAuth: false });
  },
  searchMissing: (params = '') => request('GET', `/api/missing${params ? '?' + params : ''}`, { requireAuth: false }),
  getMissing: (id) => request('GET', `/api/missing/${id}`, { requireAuth: false }),
  closeMissing: (id) => request('PATCH', `/api/missing/${id}/close`),
  reportFound: (formDataOrData) => {
    if (formDataOrData instanceof FormData) return request('POST', '/api/found', { formData: formDataOrData });
    return request('POST', '/api/found', { body: formDataOrData });
  },
  getBoardFound: (params = '') => request('GET', `/api/found${params ? '?' + params : ''}`, { requireAuth: false }),
  getFoundByTrackingId: (tid) => request('GET', `/api/found/${tid}`, { requireAuth: false }),
  updateFoundLocation: (id, data) => request('PATCH', `/api/found/${id}/update-location`, { body: data }),
  confirmMatch: (foundId, missingId) => request('POST', `/api/found/${foundId}/match/${missingId}`),
  markSafe: (data) => request('POST', '/api/safe', { body: data, requireAuth: false }),
  checkSafe: (phone) => request('GET', `/api/safe?phone=${encodeURIComponent(phone)}`, { requireAuth: false }),

  // ── Volunteers & Tasks (Phase 4) ────────────────────────────────────────
  registerVolunteer: (data) => request('POST', '/api/volunteers/register', { body: data }),
  listVolunteers: (params = '') => request('GET', `/api/volunteers${params ? '?' + params : ''}`),
  verifyVolunteer: (id, status) => request('PATCH', `/api/volunteers/${id}/verify`, { body: { status } }),
  updateAvailability: (id, availability) => request('PATCH', `/api/volunteers/${id}/availability`, { body: { availability } }),
  getContributions: (id) => request('GET', `/api/volunteers/${id}/contributions`),
  listTasks: (params = '') => request('GET', `/api/tasks${params ? '?' + params : ''}`, { requireAuth: false }),
  createTask: (data) => request('POST', '/api/tasks', { body: data }),
  getTask: (id) => request('GET', `/api/tasks/${id}`, { requireAuth: false }),
  assignTask: (id, data = {}) => request('POST', `/api/tasks/${id}/assign`, { body: data }),
  acceptTask: (id) => request('POST', `/api/tasks/${id}/accept`),
  completeTask: (id, data) => request('POST', `/api/tasks/${id}/complete`, { body: data }),

  // ── Communications & Transfers (Phase 5) ───────────────────────────────────
  listConversations: () => request('GET', '/api/org-conversations'),
  startConversation: (peerOrgId, disasterId) => request('POST', '/api/org-conversations', { body: { peer_org_id: peerOrgId, disaster_id: disasterId } }),
  getMessages: (convId) => request('GET', `/api/org-conversations/${convId}/messages`),
  sendMessage: (convId, message, attachments = []) => request('POST', `/api/org-conversations/${convId}/messages`, { body: { message, attachments } }),
  listTransfers: () => request('GET', '/api/resource-transfers'),
  createTransfer: (data) => request('POST', '/api/resource-transfers', { body: data }),
  approveTransfer: (id) => request('PATCH', `/api/resource-transfers/${id}/approve`),
  rejectTransfer: (id) => request('PATCH', `/api/resource-transfers/${id}/reject`),

  // ── NGO Integration (Phase 5) ──────────────────────────────────────────────
  registerNgo: (data) => request('POST', '/api/ngos/register', { body: data, requireAuth: false }),
  listNgos: (params = '') => request('GET', `/api/ngos${params ? '?' + params : ''}`, { requireAuth: false }),
  verifyNgo: (id, status) => request('POST', `/api/ngos/${id}/verify`, { body: { status } }),
  getNgoResources: (id) => request('GET', `/api/ngos/${id}/resources`),
  addNgoResource: (id, data) => request('POST', `/api/ngos/${id}/resources`, { body: data }),
  getTaskOverlaps: (bbox = '') => request('GET', `/api/task-overlap${bbox ? '?bbox=' + bbox : ''}`),

  // ── Analytics (Phase 5) ────────────────────────────────────────────────────
  getOverviewAnalytics: (disasterId = '') => request('GET', `/api/analytics/overview${disasterId ? '?disaster_id=' + disasterId : ''}`),
  getResourceAnalytics: (disasterId = '') => request('GET', `/api/analytics/resources${disasterId ? '?disaster_id=' + disasterId : ''}`),
  getHospitalAnalytics: (disasterId = '') => request('GET', `/api/analytics/hospitals${disasterId ? '?disaster_id=' + disasterId : ''}`),
  getImpactMapAnalytics: (disasterId = '') => request('GET', `/api/analytics/impact-map${disasterId ? '?disaster_id=' + disasterId : ''}`),
  getVolunteerAnalytics: (disasterId = '') => request('GET', `/api/analytics/volunteers${disasterId ? '?disaster_id=' + disasterId : ''}`),
  getTimelineAnalytics: (disasterId = '') => request('GET', `/api/analytics/timeline${disasterId ? '?disaster_id=' + disasterId : ''}`),

  // ── Web Push & Alerts (Phase 5) ────────────────────────────────────────────
  sendPushAlert: (data) => request('POST', '/api/push/send', { body: data }),

  // Raw request wrappers (Phase 6)
  get: (path, options = {}) => request('GET', path, { ...options, requireAuth: options.requireAuth !== false }),
  post: (path, body, options = {}) => request('POST', path, { body, ...options, requireAuth: options.requireAuth !== false }),
  patch: (path, body, options = {}) => request('PATCH', path, { body, ...options, requireAuth: options.requireAuth !== false }),
};

// Clean up any stray auth requests from the outbox on startup
(async () => {
  try {
    const pending = await getOutbox('PENDING');
    const failed = await getOutbox('FAILED');
    const all = [...pending, ...failed];
    let cleaned = 0;
    for (const item of all) {
      if (item.endpoint && item.endpoint.includes('/api/auth')) {
        await removeFromOutbox(item.id);
        cleaned++;
      }
    }
    if (cleaned > 0) {
      console.log(`[Outbox Cleanup] Removed ${cleaned} stray auth outbox items.`);
      await refreshPendingCount();
    }
  } catch (err) {
    console.error('Failed to clean up auth outbox items:', err);
  }
})();



