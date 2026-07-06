/**
 * SAHYTA — Route Photos API (Phase 3)
 *
 * GET  /api/route-photos?bbox=&status=&from=&to=
 * POST /api/route-photos (multipart, photo upload)
 * GET  /api/route-photos/gallery/:route_report_id
 * POST /api/route-photos/:id/verify (Level 2+)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { getBboxFromRequest, bboxWhereClause } from '../utils/geo.js';

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5MB

async function uploadPhoto(file, photoId, env) {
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
  const key = `route_photos/${photoId}/photo.${ext}`;

  await env.MEDIA_BUCKET.put(key, bytes, {
    httpMetadata: { contentType: mime },
  });

  const baseUrl = `/media/${key}`;
  return { url: baseUrl, thumbUrl: baseUrl };
}

/**
 * GET /api/route-photos?bbox=&status=&from=&to=
 */
async function listRoutePhotos(request, env) {
  const { user } = await authenticate(request, env).catch(() => ({ user: null }));
  
  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);
  const { clause, params } = bboxWhereClause(bbox);
  const statusFilter = url.searchParams.get('status');
  const fromDate = url.searchParams.get('from');
  const toDate = url.searchParams.get('to');

  let query = `SELECT * FROM route_photos WHERE ${clause}`;
  const bindParams = [...params];

  if (statusFilter && ['SAFE', 'BLOCKED', 'FLOODED', 'DAMAGED'].includes(statusFilter)) {
    query += ' AND route_status = ?';
    bindParams.push(statusFilter);
  }

  if (fromDate) {
    query += ' AND created_at >= ?';
    bindParams.push(fromDate);
  }

  if (toDate) {
    query += ' AND created_at <= ?';
    bindParams.push(toDate);
  }

  query += ' ORDER BY created_at DESC LIMIT 200';

  const results = await env.DB.prepare(query).bind(...bindParams).all();
  return success(results.results);
}

/**
 * POST /api/route-photos
 */
async function createRoutePhoto(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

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

  const { route_report_id, lat, lng, caption, route_status } = fields;
  
  const latNum = parseFloat(lat);
  const lngNum = parseFloat(lng);

  if (isNaN(latNum) || isNaN(lngNum)) {
    return error('Valid lat and lng are required.', 400);
  }

  if (!photoFile) {
    return error('photo is required.', 400);
  }

  const photoId = generateId();
  let photoUrl = null, thumbUrl = null;

  try {
    const uploadRes = await uploadPhoto(photoFile, photoId, env);
    photoUrl = uploadRes.url;
    thumbUrl = uploadRes.thumbUrl;
  } catch (e) {
    return error(e.message, 400);
  }

  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO route_photos (photo_id, route_report_id, user_id, photo_url, thumb_url, lat, lng, caption, route_status, verified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).bind(
    photoId,
    route_report_id || null,
    user.user_id,
    photoUrl,
    thumbUrl,
    latNum,
    lngNum,
    caption || null,
    route_status || null,
    now
  ).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'UPLOAD_ROUTE_PHOTO', 'ROUTE_PHOTO', ?, ?)`
  ).bind(generateId(), user.user_id, photoId, now).run();

  const created = await env.DB.prepare('SELECT * FROM route_photos WHERE photo_id = ?').bind(photoId).first();
  return success(created, 201);
}

/**
 * GET /api/route-photos/gallery/:route_report_id
 */
async function getRoutePhotosGallery(request, env, routeReportId) {
  const results = await env.DB.prepare(
    'SELECT * FROM route_photos WHERE route_report_id = ? ORDER BY created_at DESC'
  ).bind(routeReportId).all();

  return success(results.results);
}

/**
 * POST /api/route-photos/:id/verify
 */
async function verifyRoutePhoto(request, env, photoId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'VERIFY_ROUTE');
  if (permCheck) return permCheck;

  const photo = await env.DB.prepare('SELECT * FROM route_photos WHERE photo_id = ?').bind(photoId).first();
  if (!photo) return error('Photo record not found.', 404);

  const now = new Date().toISOString();
  await env.DB.prepare(
    'UPDATE route_photos SET verified = 1, verified_by = ? WHERE photo_id = ?'
  ).bind(user.user_id, photoId).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'VERIFY_ROUTE_PHOTO', 'ROUTE_PHOTO', ?, ?)`
  ).bind(generateId(), user.user_id, photoId, now).run();

  // If this photo has route_report_id, let's also verify that route report!
  if (photo.route_report_id) {
    await env.DB.prepare(
      'UPDATE route_reports SET verified = 1 WHERE report_id = ?'
    ).bind(photo.route_report_id).run();
  }

  const updated = await env.DB.prepare('SELECT * FROM route_photos WHERE photo_id = ?').bind(photoId).first();
  return success(updated);
}

/**
 * Handler entrypoint
 */
export async function handleRoutePhotos(request, env, pathname) {
  if (pathname === '/api/route-photos' && request.method === 'GET') {
    return listRoutePhotos(request, env);
  }
  if (pathname === '/api/route-photos' && request.method === 'POST') {
    return createRoutePhoto(request, env);
  }

  const galleryMatch = pathname.match(/^\/api\/route-photos\/gallery\/([^/]+)$/);
  if (galleryMatch && request.method === 'GET') {
    return getRoutePhotosGallery(request, env, galleryMatch[1]);
  }

  const verifyMatch = pathname.match(/^\/api\/route-photos\/([^/]+)\/verify$/);
  if (verifyMatch && request.method === 'POST') {
    return verifyRoutePhoto(request, env, verifyMatch[1]);
  }

  return error('Not found.', 404);
}
