/**
 * SAHYTA — NGO Integration & Task Deduplication API (Phase 5)
 *
 * POST  /api/ngos/register
 * GET   /api/ngos?area=&capability=
 * POST  /api/ngos/:id/verify (Level 1 only)
 * GET   /api/ngos/:id/resources
 * POST  /api/ngos/:id/resources
 * GET   /api/task-overlap?bbox=
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requireLevel } from '../middleware/auth.js';

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000; // meters
  const toR = d => d * Math.PI / 180;
  const dLat = toR(lat2 - lat1), dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toR(lat1))*Math.cos(toR(lat2))*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function handleNgos(request, env, pathname) {
  const method = request.method;
  const url = new URL(request.url);

  // ── GET /api/task-overlap ────────────────────────────────────────────
  if (pathname === '/api/task-overlap' && method === 'GET') {
    const { user, response: authErr } = await authenticate(request, env);
    if (authErr) return authErr;

    const bbox = url.searchParams.get('bbox');
    let q = "SELECT task_id, title, task_type, lat, lng, status, created_at FROM tasks WHERE status != 'DONE'";
    const p = [];

    if (bbox) {
      const [minLat, minLng, maxLat, maxLng] = bbox.split(',').map(Number);
      q += ' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?';
      p.push(minLat, maxLat, minLng, maxLng);
    }

    const { results: tasks } = await env.DB.prepare(q).bind(...p).all();
    const overlaps = [];

    // Compare pairs of tasks for overlaps (same type, distance <= 500m)
    const list = tasks || [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const t1 = list[i];
        const t2 = list[j];
        if (t1.task_type === t2.task_type && t1.lat && t1.lng && t2.lat && t2.lng) {
          const dist = haversineMeters(t1.lat, t1.lng, t2.lat, t2.lng);
          if (dist <= 500) {
            overlaps.push({
              task_a: t1,
              task_b: t2,
              distance_meters: Math.round(dist),
              task_type: t1.task_type
            });
          }
        }
      }
    }

    return success({
      total_checked: list.length,
      overlaps_found: overlaps.length,
      overlaps
    });
  }

  // ── POST /api/ngos/register ──────────────────────────────────────────
  if (pathname === '/api/ngos/register' && method === 'POST') {
    const { name, registration_number, capabilities = [], coverage_area, contact_name, contact_phone, contact_email } = await request.json();
    if (!name) return error('NGO name is required.', 400);

    const ngoId = generateId();
    await env.DB.prepare(`
      INSERT INTO ngos (ngo_id, name, registration_number, capabilities, coverage_area, contact_name, contact_phone, contact_email, verification_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `).bind(ngoId, name, registration_number || null, JSON.stringify(capabilities), JSON.stringify(coverage_area || {}), contact_name || null, contact_phone || null, contact_email || null).run();

    return success({ ngo_id: ngoId, name, verification_status: 'PENDING' }, 201);
  }

  // ── GET /api/ngos (public & responder browse list) ────────────────────
  if (pathname === '/api/ngos' && method === 'GET') {
    const capability = url.searchParams.get('capability');
    let q = 'SELECT * FROM ngos WHERE 1=1';
    const p = [];

    if (capability) {
      q += ' AND capabilities LIKE ?';
      p.push(`%${capability}%`);
    }

    const { results } = await env.DB.prepare(q).bind(...p).all();
    return success((results || []).map(r => ({
      ...r,
      capabilities: JSON.parse(r.capabilities || '[]'),
      coverage_area: JSON.parse(r.coverage_area || '{}')
    })));
  }

  // Authenticate for modified status and resource routes
  const { user, response: authErr } = await authenticate(request, env);
  if (authErr) return authErr;

  // ── POST /api/ngos/:id/verify ────────────────────────────────────────
  const verifyMatch = pathname.match(/^\/api\/ngos\/([^/]+)\/verify$/);
  if (verifyMatch && method === 'POST') {
    const levelErr = requireLevel(user, 1); // Level 1 only
    if (levelErr) return levelErr;

    const ngoId = verifyMatch[1];
    const { status } = await request.json();
    if (!['VERIFIED', 'REJECTED'].includes(status)) {
      return error('status must be VERIFIED or REJECTED.', 400);
    }

    await env.DB.prepare('UPDATE ngos SET verification_status = ?, verified_by = ? WHERE ngo_id = ?')
      .bind(status, user.user_id, ngoId).run();

    return success({ ngo_id: ngoId, verification_status: status });
  }

  // ── Sub-resource routes: /api/ngos/:id/resources ─────────────────────
  const resourcesMatch = pathname.match(/^\/api\/ngos\/([^/]+)\/resources$/);
  if (resourcesMatch) {
    const ngoId = resourcesMatch[1];
    const ngo = await env.DB.prepare('SELECT * FROM ngos WHERE ngo_id = ?').bind(ngoId).first();
    if (!ngo) return error('NGO not found.', 404);

    // If NGO is pending, restrict access to internal capabilities/resources
    if (ngo.verification_status !== 'VERIFIED' && user.access_level > 2) {
      return error('Access denied. NGO verification is pending.', 403);
    }

    if (method === 'GET') {
      const { results } = await env.DB.prepare('SELECT * FROM ngo_resources WHERE ngo_id = ? ORDER BY resource_type').bind(ngoId).all();
      return success(results || []);
    }

    if (method === 'POST') {
      const { resource_type, quantity, location, lat, lng, available_from } = await request.json();
      if (!resource_type || quantity == null || lat == null || lng == null) {
        return error('resource_type, quantity, lat, and lng are required.', 400);
      }

      const id = generateId();
      await env.DB.prepare(`
        INSERT INTO ngo_resources (ngo_resource_id, ngo_id, resource_type, quantity, location, lat, lng, available_from)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(id, ngoId, resource_type, quantity, location || null, lat, lng, available_from || null).run();

      return success({ ngo_resource_id: id, resource_type, quantity }, 201);
    }
  }

  return error('Endpoint not found.', 404);
}
