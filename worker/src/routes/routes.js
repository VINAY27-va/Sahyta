/**
 * SAHYTA — Route Report Routes
 * GET   /api/routes              — Route reports in bbox
 * POST  /api/routes              — Submit report (with optional photo upload to R2)
 * PATCH /api/routes/:id/verify   — Verify a report (Level 2+)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requireLevel } from '../middleware/auth.js';
import { getBboxFromRequest, bboxWhereClause } from '../utils/geo.js';

/**
 * GET /api/routes?bbox=&status=
 */
async function listRoutes(request, env) {
  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);
  const { clause, params } = bboxWhereClause(bbox);
  const statusFilter = url.searchParams.get('status');

  let query = `SELECT * FROM route_reports WHERE ${clause}`;
  const bindParams = [...params];

  if (statusFilter && ['SAFE', 'BLOCKED', 'FLOODED', 'DAMAGED'].includes(statusFilter)) {
    query += ' AND status = ?';
    bindParams.push(statusFilter);
  }

  query += ' ORDER BY created_at DESC LIMIT 200';

  const results = await env.DB.prepare(query).bind(...bindParams).all();
  return success(results.results);
}

/**
 * POST /api/routes
 * Supports both JSON and multipart/form-data (for photo upload)
 * JSON Body: { lat, lng, status, description?, client_request_id? }
 * FormData: lat, lng, status, description?, client_request_id?, photo (file)
 */
async function createRoute(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const contentType = request.headers.get('Content-Type') || '';
  let lat, lng, status, description, client_request_id, photoFile;

  if (contentType.includes('multipart/form-data')) {
    // Handle multipart form data (photo upload)
    try {
      const formData = await request.formData();
      lat = parseFloat(formData.get('lat'));
      lng = parseFloat(formData.get('lng'));
      status = formData.get('status');
      description = formData.get('description');
      client_request_id = formData.get('client_request_id');
      photoFile = formData.get('photo');
    } catch {
      return error('Invalid form data.', 400);
    }
  } else {
    // Handle JSON body
    try {
      const body = await request.json();
      lat = body.lat;
      lng = body.lng;
      status = body.status;
      description = body.description;
      client_request_id = body.client_request_id;
    } catch {
      return error('Invalid JSON body.', 400);
    }
  }

  if (lat == null || lng == null) return error('lat and lng are required.', 400);
  if (!status) return error('Route status is required (SAFE/BLOCKED/FLOODED/DAMAGED).', 400);
  if (!['SAFE', 'BLOCKED', 'FLOODED', 'DAMAGED'].includes(status)) {
    return error('Invalid status. Must be SAFE, BLOCKED, FLOODED, or DAMAGED.', 400);
  }

  // Idempotency check
  if (client_request_id) {
    const existing = await env.DB.prepare(
      'SELECT * FROM route_reports WHERE client_request_id = ?'
    ).bind(client_request_id).first();
    if (existing) return success(existing, 200);
  }

  const reportId = generateId();
  let photoUrl = null;
  let photoThumbUrl = null;

  // Upload photo to R2 if provided
  if (photoFile && photoFile.size > 0) {
    try {
      const ext = photoFile.name ? photoFile.name.split('.').pop() : 'jpg';
      const key = `routes/${reportId}/photo.${ext}`;
      const arrayBuffer = await photoFile.arrayBuffer();

      await env.MEDIA_BUCKET.put(key, arrayBuffer, {
        httpMetadata: {
          contentType: photoFile.type || 'image/jpeg',
        },
      });

      photoUrl = `/media/${key}`;
      photoThumbUrl = `/media/routes/${reportId}/thumb.${ext}`; // Placeholder for future thumbnail generation
    } catch (uploadErr) {
      return error('Photo upload failed. Please retry.', 500);
    }
  }

  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO route_reports (report_id, user_id, lat, lng, status, description, photo_url, photo_thumb_url, client_request_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(reportId, user.user_id, lat, lng, status, description || null, photoUrl, photoThumbUrl, client_request_id || null, now).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, 'CREATE_ROUTE_REPORT', 'ROUTE', ?, ?, ?)`
  ).bind(generateId(), user.user_id, reportId, JSON.stringify({ status, lat, lng }), now).run();

  const created = await env.DB.prepare('SELECT * FROM route_reports WHERE report_id = ?').bind(reportId).first();
  return success(created, 201);
}

/**
 * PATCH /api/routes/:id/verify
 */
async function verifyRoute(request, env, reportId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 2);
  if (levelCheck) return levelCheck;

  const report = await env.DB.prepare('SELECT * FROM route_reports WHERE report_id = ?').bind(reportId).first();
  if (!report) return error('Route report not found.', 404);

  const now = new Date().toISOString();
  await env.DB.prepare(
    'UPDATE route_reports SET verified = 1 WHERE report_id = ?'
  ).bind(reportId).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'VERIFY_ROUTE', 'ROUTE', ?, ?)`
  ).bind(generateId(), user.user_id, reportId, now).run();

  const updated = await env.DB.prepare('SELECT * FROM route_reports WHERE report_id = ?').bind(reportId).first();
  return success(updated);
}

/**
 * Route route-report requests
 */
export async function handleRoutes(request, env, pathname) {
  if (pathname === '/api/routes' && request.method === 'GET') {
    return listRoutes(request, env);
  }
  if (pathname === '/api/routes' && request.method === 'POST') {
    return createRoute(request, env);
  }

  const verifyMatch = pathname.match(/^\/api\/routes\/([^/]+)\/verify$/);
  if (verifyMatch && request.method === 'PATCH') {
    return verifyRoute(request, env, verifyMatch[1]);
  }

  return error('Not found.', 404);
}
