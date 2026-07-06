/**
 * SAHYTA — SOS Alert Routes
 * POST   /api/sos           — Create SOS (idempotent)
 * GET    /api/sos            — List SOS alerts in bbox
 * PATCH  /api/sos/:id/claim  — Claim an open SOS
 * PATCH  /api/sos/:id/resolve — Resolve a claimed SOS
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, optionalAuth, requireLevel } from '../middleware/auth.js';
import { getBboxFromRequest, bboxWhereClause } from '../utils/geo.js';

/**
 * POST /api/sos
 * Body: { lat, lng, message?, type, phone?, client_request_id }
 */
async function createSos(request, env) {
  const user = await optionalAuth(request, env);

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { lat, lng, message, type, phone, client_request_id } = body;

  if (lat == null || lng == null) return error('lat and lng are required.', 400);
  if (!type) return error('SOS type is required (MEDICAL/RESCUE/FIRE/OTHER).', 400);
  if (!['MEDICAL', 'RESCUE', 'FIRE', 'OTHER'].includes(type)) {
    return error('Invalid SOS type. Must be MEDICAL, RESCUE, FIRE, or OTHER.', 400);
  }

  const now = new Date().toISOString();
  let resolvedUserId = user?.user_id;

  // Phone fallback for anonymous users
  if (!resolvedUserId) {
    if (!phone || phone.trim().length < 8) {
      return error('Authentication required, or provide a valid phone number for emergency contact.', 400);
    }

    // Lookup or create user by phone
    let sysUser = await env.DB.prepare('SELECT user_id FROM users WHERE phone = ?').bind(phone.trim()).first();
    if (!sysUser) {
      resolvedUserId = generateId();
      await env.DB.prepare(
        `INSERT INTO users (user_id, name, phone, access_level, created_at, updated_at)
         VALUES (?, ?, ?, 5, ?, ?)`
      ).bind(resolvedUserId, `Anonymous ${phone.trim().slice(-4)}`, phone.trim(), now, now).run();
    } else {
      resolvedUserId = sysUser.user_id;
    }
  }

  // Idempotency check
  if (client_request_id) {
    const existing = await env.DB.prepare(
      'SELECT * FROM sos_alerts WHERE client_request_id = ?'
    ).bind(client_request_id).first();

    if (existing) {
      return success(existing, 200); // Return existing, don't create duplicate
    }
  }

  const sosId = generateId();

  await env.DB.prepare(
    `INSERT INTO sos_alerts (sos_id, user_id, lat, lng, message, type, status, client_request_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`
  ).bind(sosId, resolvedUserId, lat, lng, message || null, type, client_request_id || null, now, now).run();

  // Also update live location with SOS active flag
  await env.DB.prepare(
    `INSERT INTO live_locations (location_id, user_id, lat, lng, is_sos_active, expires_at, updated_at)
     VALUES (?, ?, ?, ?, 1, datetime('now', '+1 hour'), ?)
     ON CONFLICT(user_id) DO UPDATE SET lat=?, lng=?, is_sos_active=1, expires_at=datetime('now', '+1 hour'), updated_at=?`
  ).bind(generateId(), resolvedUserId, lat, lng, now, lat, lng, now).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, 'CREATE_SOS', 'SOS', ?, ?, ?)`
  ).bind(generateId(), resolvedUserId, sosId, JSON.stringify({ type, lat, lng }), now).run();

  const created = await env.DB.prepare('SELECT * FROM sos_alerts WHERE sos_id = ?').bind(sosId).first();
  return success(created, 201);
}

/**
 * GET /api/sos?bbox=&status=
 */
async function listSos(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);
  const { clause, params } = bboxWhereClause(bbox);
  const statusFilter = url.searchParams.get('status');

  let query = `SELECT * FROM sos_alerts WHERE ${clause}`;
  const bindParams = [...params];

  if (statusFilter && ['OPEN', 'CLAIMED', 'RESOLVED'].includes(statusFilter)) {
    query += ' AND status = ?';
    bindParams.push(statusFilter);
  }

  query += ' ORDER BY created_at DESC LIMIT 200';

  const results = await env.DB.prepare(query).bind(...bindParams).all();
  return success(results.results);
}

/**
 * PATCH /api/sos/:id/claim
 */
async function claimSos(request, env, sosId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 3);
  if (levelCheck) return levelCheck;

  const sos = await env.DB.prepare('SELECT * FROM sos_alerts WHERE sos_id = ?').bind(sosId).first();
  if (!sos) return error('SOS alert not found.', 404);
  if (sos.status !== 'OPEN') return error(`SOS is already ${sos.status}.`, 409);

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE sos_alerts SET status = 'CLAIMED', claimed_by = ?, updated_at = ? WHERE sos_id = ? AND status = 'OPEN'`
  ).bind(user.user_id, now, sosId).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'CLAIM_SOS', 'SOS', ?, ?)`
  ).bind(generateId(), user.user_id, sosId, now).run();

  const updated = await env.DB.prepare('SELECT * FROM sos_alerts WHERE sos_id = ?').bind(sosId).first();
  return success(updated);
}

/**
 * PATCH /api/sos/:id/resolve
 */
async function resolveSos(request, env, sosId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 3);
  if (levelCheck) return levelCheck;

  const sos = await env.DB.prepare('SELECT * FROM sos_alerts WHERE sos_id = ?').bind(sosId).first();
  if (!sos) return error('SOS alert not found.', 404);
  if (sos.status === 'RESOLVED') return error('SOS is already resolved.', 409);

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE sos_alerts SET status = 'RESOLVED', updated_at = ? WHERE sos_id = ?`
  ).bind(now, sosId).run();

  // Clear SOS active flag on user's live location
  await env.DB.prepare(
    `UPDATE live_locations SET is_sos_active = 0, updated_at = ? WHERE user_id = ?`
  ).bind(now, sos.user_id).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'RESOLVE_SOS', 'SOS', ?, ?)`
  ).bind(generateId(), user.user_id, sosId, now).run();

  const updated = await env.DB.prepare('SELECT * FROM sos_alerts WHERE sos_id = ?').bind(sosId).first();
  return success(updated);
}

/**
 * Route SOS requests
 */
export async function handleSos(request, env, pathname) {
  // POST /api/sos
  if (pathname === '/api/sos' && request.method === 'POST') {
    return createSos(request, env);
  }

  // GET /api/sos
  if (pathname === '/api/sos' && request.method === 'GET') {
    return listSos(request, env);
  }

  // PATCH /api/sos/:id/claim
  const claimMatch = pathname.match(/^\/api\/sos\/([^/]+)\/claim$/);
  if (claimMatch && request.method === 'PATCH') {
    return claimSos(request, env, claimMatch[1]);
  }

  // PATCH /api/sos/:id/resolve
  const resolveMatch = pathname.match(/^\/api\/sos\/([^/]+)\/resolve$/);
  if (resolveMatch && request.method === 'PATCH') {
    return resolveSos(request, env, resolveMatch[1]);
  }

  return error('Not found.', 404);
}
