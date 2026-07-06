/**
 * SAHYTA — Relief Camp Routes
 * GET   /api/camps              — List camps in bbox
 * POST  /api/camps              — Create camp (Level 2+)
 * PATCH /api/camps/:id          — Update camp (Level 2+)
 * PATCH /api/camps/:id/occupancy — Update occupancy (Level 3+, transactional)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, optionalAuth, requireLevel } from '../middleware/auth.js';
import { getBboxFromRequest, bboxWhereClause, bboxFromCenter, haversineDistance } from '../utils/geo.js';

/**
 * GET /api/camps?bbox=&status=
 */
async function listCamps(request, env) {
  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);
  const { clause, params } = bboxWhereClause(bbox);
  const statusFilter = url.searchParams.get('status');

  let query = `SELECT * FROM relief_camps WHERE ${clause}`;
  const bindParams = [...params];

  if (statusFilter && ['OPEN', 'FULL', 'CLOSED'].includes(statusFilter)) {
    query += ' AND status = ?';
    bindParams.push(statusFilter);
  }

  query += ' ORDER BY created_at DESC LIMIT 200';

  const results = await env.DB.prepare(query).bind(...bindParams).all();
  return success(results.results);
}

/**
 * POST /api/camps
 * Body: { name, lat, lng, capacity, contact_phone?, has_medical? }
 */
async function createCamp(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 2);
  if (levelCheck) return levelCheck;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { name, lat, lng, capacity, contact_phone, has_medical } = body;

  if (!name) return error('Camp name is required.', 400);
  if (lat == null || lng == null) return error('lat and lng are required.', 400);
  if (!capacity || capacity < 1) return error('Valid capacity is required.', 400);

  const campId = generateId();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO relief_camps (camp_id, name, lat, lng, capacity, current_occupancy, status, contact_phone, has_medical, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, 0, 'OPEN', ?, ?, ?, ?)`
  ).bind(campId, name, lat, lng, capacity, contact_phone || null, has_medical ? 1 : 0, user.user_id, now).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, 'CREATE_CAMP', 'CAMP', ?, ?, ?)`
  ).bind(generateId(), user.user_id, campId, JSON.stringify({ name, capacity }), now).run();

  const created = await env.DB.prepare('SELECT * FROM relief_camps WHERE camp_id = ?').bind(campId).first();
  return success(created, 201);
}

/**
 * PATCH /api/camps/:id
 * Body: { name?, capacity?, status?, contact_phone?, has_medical? }
 */
async function updateCamp(request, env, campId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 2);
  if (levelCheck) return levelCheck;

  const camp = await env.DB.prepare('SELECT * FROM relief_camps WHERE camp_id = ?').bind(campId).first();
  if (!camp) return error('Camp not found.', 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const updates = [];
  const values = [];

  if (body.name !== undefined) { updates.push('name = ?'); values.push(body.name); }
  if (body.capacity !== undefined) { updates.push('capacity = ?'); values.push(body.capacity); }
  if (body.status !== undefined && ['OPEN', 'FULL', 'CLOSED'].includes(body.status)) {
    updates.push('status = ?'); values.push(body.status);
  }
  if (body.contact_phone !== undefined) { updates.push('contact_phone = ?'); values.push(body.contact_phone); }
  if (body.has_medical !== undefined) { updates.push('has_medical = ?'); values.push(body.has_medical ? 1 : 0); }

  if (updates.length === 0) return error('No valid fields to update.', 400);

  values.push(campId);
  await env.DB.prepare(
    `UPDATE relief_camps SET ${updates.join(', ')} WHERE camp_id = ?`
  ).bind(...values).run();

  const updated = await env.DB.prepare('SELECT * FROM relief_camps WHERE camp_id = ?').bind(campId).first();
  return success(updated);
}

/**
 * PATCH /api/camps/:id/occupancy
 * Body: { delta: number } — positive to add, negative to remove
 * Uses a transactional approach to prevent race conditions
 */
async function updateOccupancy(request, env, campId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 3);
  if (levelCheck) return levelCheck;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { delta } = body;
  if (delta == null || typeof delta !== 'number' || !Number.isInteger(delta)) {
    return error('delta must be an integer.', 400);
  }

  // Use D1 batch for transactional update
  const camp = await env.DB.prepare('SELECT * FROM relief_camps WHERE camp_id = ?').bind(campId).first();
  if (!camp) return error('Camp not found.', 404);

  const newOccupancy = camp.current_occupancy + delta;
  if (newOccupancy < 0) return error('Occupancy cannot be negative.', 400);
  if (newOccupancy > camp.capacity) return error('Occupancy would exceed capacity.', 400);

  // Determine new status
  let newStatus = camp.status;
  if (newOccupancy >= camp.capacity) newStatus = 'FULL';
  else if (newOccupancy < camp.capacity && camp.status === 'FULL') newStatus = 'OPEN';

  // Transactional batch update
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE relief_camps SET current_occupancy = ?, status = ? WHERE camp_id = ? AND current_occupancy = ?`
    ).bind(newOccupancy, newStatus, campId, camp.current_occupancy),
    env.DB.prepare(
      `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
       VALUES (?, ?, 'UPDATE_OCCUPANCY', 'CAMP', ?, ?, ?)`
    ).bind(generateId(), user.user_id, campId, JSON.stringify({ delta, from: camp.current_occupancy, to: newOccupancy }), new Date().toISOString()),
  ]);

  const updated = await env.DB.prepare('SELECT * FROM relief_camps WHERE camp_id = ?').bind(campId).first();
  return success(updated);
}

/**
 * GET /api/camps/nearby?lat=&lng=&radius=
 * Returns active relief camps within a specified radius (in km, between 0.1 and 5.0)
 */
async function nearbyCamps(request, env) {
  const url = new URL(request.url);
  const lat = parseFloat(url.searchParams.get('lat'));
  const lng = parseFloat(url.searchParams.get('lng'));
  const radius = parseFloat(url.searchParams.get('radius') || '1.0'); // default 1km

  if (isNaN(lat) || isNaN(lng)) {
    return error('lat and lng query parameters are required.', 400);
  }
  if (isNaN(radius) || radius < 0.1 || radius > 5.0) {
    return error('radius must be a number between 0.1 (100m) and 5.0 (5km).', 400);
  }

  // Calculate bounding box to perform index-assisted pre-filtering
  const bbox = bboxFromCenter(lat, lng, radius);
  const { clause, params } = bboxWhereClause(bbox);

  // Fetch candidate camps in bbox
  const results = await env.DB.prepare(
    `SELECT * FROM relief_camps
     WHERE ${clause} AND status != 'CLOSED'`
  ).bind(...params).all();

  const camps = (results.results || [])
    .map(c => ({
      ...c,
      distance_km: haversineDistance(lat, lng, c.lat, c.lng)
    }))
    .filter(c => c.distance_km <= radius)
    .sort((a, b) => a.distance_km - b.distance_km);

  return success(camps);
}

/**
 * Route camp requests
 */
export async function handleCamps(request, env, pathname) {
  if (pathname === '/api/camps/nearby' && request.method === 'GET') {
    return nearbyCamps(request, env);
  }
  if (pathname === '/api/camps' && request.method === 'GET') {
    return listCamps(request, env);
  }
  if (pathname === '/api/camps' && request.method === 'POST') {
    return createCamp(request, env);
  }

  // PATCH /api/camps/:id/occupancy
  const occupancyMatch = pathname.match(/^\/api\/camps\/([^/]+)\/occupancy$/);
  if (occupancyMatch && request.method === 'PATCH') {
    return updateOccupancy(request, env, occupancyMatch[1]);
  }

  // PATCH /api/camps/:id
  const updateMatch = pathname.match(/^\/api\/camps\/([^/]+)$/);
  if (updateMatch && request.method === 'PATCH') {
    return updateCamp(request, env, updateMatch[1]);
  }

  return error('Not found.', 404);
}
