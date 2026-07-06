/**
 * SAHYTA — Civilian Photo Requests API (Phase 3)
 *
 * GET   /api/photo-requests?bbox=
 * POST  /api/photo-requests (Level 2+ only)
 * POST  /api/photo-requests/:id/respond (any level, multipart upload)
 * PATCH /api/photo-requests/:id (Level 2+ update status)
 * GET   /api/photo-requests/:id/responses
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { getBboxFromRequest, bboxWhereClause } from '../utils/geo.js';

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5MB

async function uploadPhoto(file, responseId, env) {
  if (!file || !file.name) return { url: null, thumbUrl: null };

  const mime = file.type || 'image/jpeg';
  if (!ALLOWED_MIME.includes(mime)) {
    throw new Error(`Invalid file type: ${mime}. Only JPEG/PNG/WebP allowed.`);
  }

  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    throw new Error(`File too large: max 5MB allowed.`);
  }

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const key = `photo_requests/${responseId}/photo.${ext}`;

  await env.MEDIA_BUCKET.put(key, bytes, {
    httpMetadata: { contentType: mime },
  });

  const baseUrl = `/media/${key}`;
  return { url: baseUrl, thumbUrl: baseUrl };
}

/**
 * GET /api/photo-requests?bbox=
 */
async function listPhotoRequests(request, env) {
  // Can be called by unauthenticated or public users
  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);

  let query = "SELECT * FROM photo_requests WHERE status = 'OPEN'";
  const bindParams = [];

  if (bbox) {
    const { clause, params } = bboxWhereClause(bbox, 'center_lat', 'center_lng');
    query += ` AND ${clause}`;
    bindParams.push(...params);
  }

  query += " ORDER BY created_at DESC LIMIT 100";

  const results = await env.DB.prepare(query).bind(...bindParams).all();
  return success(results.results);
}

/**
 * POST /api/photo-requests
 */
async function createPhotoRequest(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'CREATE_CAMP'); // Level 2+ permission check
  if (permCheck) return permCheck;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { area_polygon, center_lat, center_lng, radius_km, description, priority, expires_at } = body;

  if (center_lat == null || center_lng == null || radius_km == null || !description) {
    return error('center_lat, center_lng, radius_km, and description are required.', 400);
  }

  const requestId = generateId();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO photo_requests (request_id, requested_by, org_id, area_polygon, center_lat, center_lng, radius_km, description, priority, status, photos_received, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', 0, ?, ?)`
  ).bind(
    requestId,
    user.user_id,
    user.organization_id || null,
    area_polygon ? JSON.stringify(area_polygon) : null,
    parseFloat(center_lat),
    parseFloat(center_lng),
    parseFloat(radius_km),
    description,
    priority || 2,
    now,
    expires_at || null
  ).run();

  const created = await env.DB.prepare('SELECT * FROM photo_requests WHERE request_id = ?').bind(requestId).first();
  return success(created, 201);
}

/**
 * POST /api/photo-requests/:id/respond
 */
async function respondToPhotoRequest(request, env, requestId) {
  const { user } = await authenticate(request, env).catch(() => ({ user: null }));
  const photoRequest = await env.DB.prepare('SELECT * FROM photo_requests WHERE request_id = ?').bind(requestId).first();
  
  if (!photoRequest) {
    return error('Photo request not found.', 404);
  }

  // Edge case: Request expired -> reject responses gracefully
  if (photoRequest.expires_at) {
    const expires = new Date(photoRequest.expires_at).getTime();
    if (expires < Date.now()) {
      return error('This photo request has expired and is no longer accepting responses.', 410);
    }
  }

  if (photoRequest.status !== 'OPEN') {
    return error('This photo request is closed or fulfilled.', 400);
  }

  const contentType = request.headers.get('Content-Type') || '';
  if (!contentType.includes('multipart/form-data')) {
    return error('Content-Type must be multipart/form-data', 400);
  }

  let fields = {};
  let photoFile = null;

  try {
    const formData = await request.formData();
    for (const [key, value] of formData.entries()) {
      if (key === 'photo') {
        photoFile = value;
      } else {
        fields[key] = value;
      }
    }
  } catch {
    return error('Invalid form data.', 400);
  }

  const { lat, lng, caption } = fields;
  const latNum = parseFloat(lat);
  const lngNum = parseFloat(lng);

  if (isNaN(latNum) || isNaN(lngNum)) {
    return error('Valid lat and lng are required for geo-tagging response.', 400);
  }

  if (!photoFile) {
    return error('photo file is required.', 400);
  }

  const responseId = generateId();
  let photoUrl = null, thumbUrl = null;

  try {
    const uploadRes = await uploadPhoto(photoFile, responseId, env);
    photoUrl = uploadRes.url;
    thumbUrl = uploadRes.thumbUrl;
  } catch (e) {
    return error(e.message, 400);
  }

  const now = new Date().toISOString();

  // Insert response
  await env.DB.prepare(
    `INSERT INTO photo_request_responses (response_id, request_id, user_id, photo_url, thumb_url, lat, lng, caption, verified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).bind(
    responseId,
    requestId,
    user?.user_id || null, // Allow anonymous responders
    photoUrl,
    thumbUrl,
    latNum,
    lngNum,
    caption || null,
    now
  ).run();

  // Increment photos count
  await env.DB.prepare(
    "UPDATE photo_requests SET photos_received = photos_received + 1 WHERE request_id = ?"
  ).bind(requestId).run();

  const created = await env.DB.prepare('SELECT * FROM photo_request_responses WHERE response_id = ?').bind(responseId).first();
  return success(created, 201);
}

/**
 * PATCH /api/photo-requests/:id
 */
async function updatePhotoRequestStatus(request, env, requestId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'CREATE_CAMP');
  if (permCheck) return permCheck;

  let body;
  try { body = await request.json(); } catch { return error('Invalid JSON body.', 400); }

  const { status } = body;
  if (!status || !['OPEN', 'FULFILLED', 'CLOSED'].includes(status)) {
    return error('Valid status (OPEN/FULFILLED/CLOSED) is required.', 400);
  }

  const photoRequest = await env.DB.prepare('SELECT * FROM photo_requests WHERE request_id = ?').bind(requestId).first();
  if (!photoRequest) {
    return error('Photo request not found.', 404);
  }

  await env.DB.prepare(
    "UPDATE photo_requests SET status = ? WHERE request_id = ?"
  ).bind(status, requestId).run();

  const updated = await env.DB.prepare('SELECT * FROM photo_requests WHERE request_id = ?').bind(requestId).first();
  return success(updated);
}

/**
 * GET /api/photo-requests/:id/responses
 */
async function getPhotoRequestResponses(request, env, requestId) {
  const results = await env.DB.prepare(
    "SELECT * FROM photo_request_responses WHERE request_id = ? ORDER BY created_at DESC"
  ).bind(requestId).all();

  return success(results.results);
}

/**
 * Route handler
 */
export async function handlePhotoRequests(request, env, pathname) {
  if (pathname === '/api/photo-requests' && request.method === 'GET') {
    return listPhotoRequests(request, env);
  }
  if (pathname === '/api/photo-requests' && request.method === 'POST') {
    return createPhotoRequest(request, env);
  }

  const respondMatch = pathname.match(/^\/api\/photo-requests\/([^/]+)\/respond$/);
  if (respondMatch && request.method === 'POST') {
    return respondToPhotoRequest(request, env, respondMatch[1]);
  }

  const responsesMatch = pathname.match(/^\/api\/photo-requests\/([^/]+)\/responses$/);
  if (responsesMatch && request.method === 'GET') {
    return getPhotoRequestResponses(request, env, responsesMatch[1]);
  }

  const updateMatch = pathname.match(/^\/api\/photo-requests\/([^/]+)$/);
  if (updateMatch && request.method === 'PATCH') {
    return updatePhotoRequestStatus(request, env, updateMatch[1]);
  }

  return error('Not found.', 404);
}
