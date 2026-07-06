/**
 * SAHYTA — Live Location Routes
 * POST   /api/locations       — Upsert location (expires in 1h)
 * GET    /api/locations        — Active locations in bbox
 * DELETE /api/locations/mine   — Remove own location
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate } from '../middleware/auth.js';
import { getBboxFromRequest, bboxWhereClause } from '../utils/geo.js';

/**
 * POST /api/locations
 * Body: { lat, lng, battery_level? }
 * Upserts by user_id, auto-expires in 1 hour
 */
async function upsertLocation(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { lat, lng, battery_level } = body;
  if (lat == null || lng == null) return error('lat and lng are required.', 400);

  const now = new Date().toISOString();
  const locationId = generateId();

  await env.DB.prepare(
    `INSERT INTO live_locations (location_id, user_id, lat, lng, battery_level, expires_at, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now', '+1 hour'), ?)
     ON CONFLICT(user_id) DO UPDATE SET
       lat = excluded.lat,
       lng = excluded.lng,
       battery_level = excluded.battery_level,
       expires_at = datetime('now', '+1 hour'),
       updated_at = excluded.updated_at`
  ).bind(locationId, user.user_id, lat, lng, battery_level || null, now).run();

  return success({ user_id: user.user_id, lat, lng, battery_level, expires_in: '1h' });
}

/**
 * GET /api/locations?bbox=
 * Returns active (non-expired) locations in bounding box
 */
async function listLocations(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);
  const { clause, params } = bboxWhereClause(bbox);

  // Clean up expired locations first
  await env.DB.prepare(
    `DELETE FROM live_locations WHERE expires_at < datetime('now')`
  ).run();

  const results = await env.DB.prepare(
    `SELECT ll.*, u.name, u.access_level,
            (CASE WHEN v.volunteer_id IS NOT NULL THEN 1 ELSE 0 END) as is_volunteer
     FROM live_locations ll
     JOIN users u ON ll.user_id = u.user_id
     LEFT JOIN volunteers v ON ll.user_id = v.user_id
     WHERE ${clause} AND ll.expires_at > datetime('now')
     ORDER BY ll.updated_at DESC
     LIMIT 500`
  ).bind(...params).all();

  return success(results.results);
}

/**
 * DELETE /api/locations/mine
 * Remove the current user's location
 */
async function deleteMyLocation(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  await env.DB.prepare(
    'DELETE FROM live_locations WHERE user_id = ?'
  ).bind(user.user_id).run();

  return success({ message: 'Location removed.' });
}

/**
 * Route location requests
 */
export async function handleLocations(request, env, pathname) {
  if (pathname === '/api/locations' && request.method === 'POST') {
    return upsertLocation(request, env);
  }
  if (pathname === '/api/locations' && request.method === 'GET') {
    return listLocations(request, env);
  }
  if (pathname === '/api/locations/mine' && request.method === 'DELETE') {
    return deleteMyLocation(request, env);
  }

  return error('Not found.', 404);
}
