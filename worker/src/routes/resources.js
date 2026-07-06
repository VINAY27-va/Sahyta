/**
 * SAHYTA — Resource Routes
 * GET   /api/resources       — Resources in bbox, filter by type
 * POST  /api/resources       — Report a resource need/availability
 * PATCH /api/resources/:id   — Update resource quantities (Level 2+)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requireLevel } from '../middleware/auth.js';
import { getBboxFromRequest, bboxWhereClause } from '../utils/geo.js';

/**
 * GET /api/resources?bbox=&type=&urgency=
 */
async function listResources(request, env) {
  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);
  const { clause, params } = bboxWhereClause(bbox);
  const typeFilter = url.searchParams.get('type');
  const urgencyFilter = url.searchParams.get('urgency');

  let query = `SELECT * FROM resources WHERE ${clause}`;
  const bindParams = [...params];

  if (typeFilter) {
    query += ' AND resource_type = ?';
    bindParams.push(typeFilter);
  }

  if (urgencyFilter) {
    const urg = parseInt(urgencyFilter);
    if (urg >= 1 && urg <= 3) {
      query += ' AND urgency = ?';
      bindParams.push(urg);
    }
  }

  query += ' ORDER BY urgency DESC, created_at DESC LIMIT 200';

  const results = await env.DB.prepare(query).bind(...bindParams).all();
  return success(results.results);
}

/**
 * POST /api/resources
 * Body: { location_name?, lat, lng, resource_type, quantity_available?, quantity_needed?, urgency? }
 */
async function createResource(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { location_name, lat, lng, resource_type, quantity_available, quantity_needed, urgency } = body;

  if (lat == null || lng == null) return error('lat and lng are required.', 400);
  if (!resource_type) return error('resource_type is required.', 400);

  const resourceId = generateId();
  const now = new Date().toISOString();
  const urg = urgency && urgency >= 1 && urgency <= 3 ? urgency : 1;

  await env.DB.prepare(
    `INSERT INTO resources (resource_id, location_name, lat, lng, resource_type, quantity_available, quantity_needed, urgency, reported_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    resourceId,
    location_name || null,
    lat, lng,
    resource_type,
    quantity_available || 0,
    quantity_needed || 0,
    urg,
    user.user_id,
    now
  ).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, 'CREATE_RESOURCE', 'RESOURCE', ?, ?, ?)`
  ).bind(generateId(), user.user_id, resourceId, JSON.stringify({ resource_type, urgency: urg }), now).run();

  const created = await env.DB.prepare('SELECT * FROM resources WHERE resource_id = ?').bind(resourceId).first();
  return success(created, 201);
}

/**
 * PATCH /api/resources/:id
 * Body: { quantity_available?, quantity_needed?, urgency?, location_name? }
 */
async function updateResource(request, env, resourceId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 2);
  if (levelCheck) return levelCheck;

  const resource = await env.DB.prepare('SELECT * FROM resources WHERE resource_id = ?').bind(resourceId).first();
  if (!resource) return error('Resource not found.', 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const updates = [];
  const values = [];

  if (body.quantity_available !== undefined) { updates.push('quantity_available = ?'); values.push(body.quantity_available); }
  if (body.quantity_needed !== undefined) { updates.push('quantity_needed = ?'); values.push(body.quantity_needed); }
  if (body.urgency !== undefined && body.urgency >= 1 && body.urgency <= 3) {
    updates.push('urgency = ?'); values.push(body.urgency);
  }
  if (body.location_name !== undefined) { updates.push('location_name = ?'); values.push(body.location_name); }

  if (updates.length === 0) return error('No valid fields to update.', 400);

  values.push(resourceId);
  await env.DB.prepare(
    `UPDATE resources SET ${updates.join(', ')} WHERE resource_id = ?`
  ).bind(...values).run();

  const updated = await env.DB.prepare('SELECT * FROM resources WHERE resource_id = ?').bind(resourceId).first();
  return success(updated);
}

/**
 * Route resource requests
 */
export async function handleResources(request, env, pathname) {
  if (pathname === '/api/resources' && request.method === 'GET') {
    return listResources(request, env);
  }
  if (pathname === '/api/resources' && request.method === 'POST') {
    return createResource(request, env);
  }

  const updateMatch = pathname.match(/^\/api\/resources\/([^/]+)$/);
  if (updateMatch && request.method === 'PATCH') {
    return updateResource(request, env, updateMatch[1]);
  }

  return error('Not found.', 404);
}
