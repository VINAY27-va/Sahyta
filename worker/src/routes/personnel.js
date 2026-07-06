/**
 * SAHYTA — Personnel Routes (Phase 2)
 *
 * GET    /api/personnel              — list with filters
 * POST   /api/personnel              — create + optional photo upload
 * GET    /api/personnel/:id          — single record
 * PATCH  /api/personnel/:id          — update record
 * POST   /api/personnel/:id/verify   — Level 2+, same-org only
 * POST   /api/personnel/:id/checkin  — idempotent check-in
 * POST   /api/personnel/:id/checkout — check-out
 * GET    /api/personnel/:id/history  — checkin history
 * GET    /api/roster                 — duty roster by site+date
 * POST   /api/roster                 — create shift (Level 2+)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, optionalAuth, requireLevel, requirePermission } from '../middleware/auth.js';

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5MB
const AUTO_CHECKOUT_HOURS = 12;

// ─────────────────────────────────────────────────────────
// PHOTO UPLOAD HELPER
// ─────────────────────────────────────────────────────────
async function uploadPhoto(file, personId, env) {
  if (!file || !file.name) return { url: null, thumbUrl: null };

  const mime = file.type;
  if (!ALLOWED_MIME.includes(mime)) {
    throw new Error(`Invalid file type: ${mime}. Only JPEG/PNG/WebP allowed.`);
  }

  const bytes = await file.arrayBuffer();
  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    throw new Error(`File too large: max 5MB allowed.`);
  }

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const key = `personnel/${personId}/photo.${ext}`;

  await env.MEDIA_BUCKET.put(key, bytes, {
    httpMetadata: { contentType: mime },
  });

  // Derive public URL — same as thumb (no server-side resize without paid CF plan)
  const baseUrl = `/media/${key}`;
  return { url: baseUrl, thumbUrl: baseUrl };
}

// ─────────────────────────────────────────────────────────
// AUTO-CHECKOUT HELPER (runs on checkin to flag stranded sessions)
// ─────────────────────────────────────────────────────────
async function autoCheckoutStale(env) {
  const threshold = new Date(Date.now() - AUTO_CHECKOUT_HOURS * 60 * 60 * 1000).toISOString();
  const now = new Date().toISOString();

  const stale = await env.DB.prepare(
    `SELECT checkin_id, person_id FROM site_checkins
     WHERE checked_out_at IS NULL AND checked_in_at < ?`
  ).bind(threshold).all();

  if (stale.results.length > 0) {
    for (const row of stale.results) {
      await env.DB.prepare(
        `UPDATE site_checkins SET checked_out_at = ?, auto_checkout = 1 WHERE checkin_id = ?`
      ).bind(now, row.checkin_id).run();

      await env.DB.prepare(
        `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
         VALUES (?, NULL, 'AUTO_CHECKOUT', 'CHECKIN', ?, ?, ?)`
      ).bind(generateId(), row.checkin_id,
        JSON.stringify({ person_id: row.person_id, reason: 'auto_12h' }), now).run();
    }
  }
}

// ─────────────────────────────────────────────────────────
// GET /api/personnel
// ─────────────────────────────────────────────────────────
async function listPersonnel(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const url = new URL(request.url);
  const org = url.searchParams.get('org');
  const site = url.searchParams.get('site');
  const role = url.searchParams.get('role');
  const status = url.searchParams.get('status');

  let query = `
    SELECT p.*, sc.lat, sc.lng, sc.checked_in_at
    FROM personnel p
    LEFT JOIN site_checkins sc ON sc.person_id = p.person_id AND sc.checked_out_at IS NULL
    WHERE 1=1`;
  const params = [];

  if (org) { query += ' AND p.organization_id = ?'; params.push(org); }
  if (site) { query += ' AND p.site_assignment = ?'; params.push(site); }
  if (role) { query += ' AND p.role = ?'; params.push(role); }
  if (status) { query += ' AND p.verification_status = ?'; params.push(status); }

  query += ' ORDER BY p.full_name ASC LIMIT 200';

  const results = await env.DB.prepare(query).bind(...params).all();

  // Parse JSON fields
  const personnel = results.results.map(p => ({
    ...p,
    skills: safeJsonParse(p.skills, []),
    certifications: safeJsonParse(p.certifications, []),
  }));

  return success(personnel);
}

// ─────────────────────────────────────────────────────────
// POST /api/personnel
// ─────────────────────────────────────────────────────────
async function createPersonnel(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'UPLOAD_PHOTO');
  if (permCheck) return permCheck;

  const now = new Date().toISOString();
  const personId = generateId();

  let fields = {};
  let photoFile = null;

  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    for (const [key, value] of formData.entries()) {
      if (key === 'photo') {
        photoFile = value;
      } else {
        fields[key] = value;
      }
    }
  } else {
    try {
      fields = await request.json();
    } catch {
      return error('Invalid request body.', 400);
    }
  }

  const { full_name, role, designation, organization_id, site_assignment, skills, certifications } = fields;

  if (!full_name || full_name.trim().length < 2) return error('full_name is required.', 400);
  if (!role || !['RESCUER', 'MEDIC', 'LOGISTICS', 'VOLUNTEER', 'COMMS'].includes(role)) {
    return error('Valid role is required: RESCUER, MEDIC, LOGISTICS, VOLUNTEER, COMMS.', 400);
  }

  // Photo upload
  let photoUrl = null, photoThumbUrl = null;
  if (photoFile) {
    try {
      const { url, thumbUrl } = await uploadPhoto(photoFile, personId, env);
      photoUrl = url;
      photoThumbUrl = thumbUrl;
    } catch (e) {
      return error(e.message, 400);
    }
  }

  const skillsJson = normalizeJsonField(skills, []);
  const certsJson = normalizeJsonField(certifications, []);

  await env.DB.prepare(
    `INSERT INTO personnel
       (person_id, user_id, full_name, photo_url, photo_thumb_url, role, designation,
        organization_id, site_assignment, skills, certifications,
        verification_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)`
  ).bind(
    personId, user.user_id, full_name.trim(), photoUrl, photoThumbUrl,
    role, designation || null, organization_id || user.organization_id || null,
    site_assignment || null, JSON.stringify(skillsJson), JSON.stringify(certsJson),
    now, now
  ).run();

  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'CREATE_PERSONNEL', 'PERSONNEL', ?, ?)`
  ).bind(generateId(), user.user_id, personId, now).run();

  const created = await env.DB.prepare('SELECT * FROM personnel WHERE person_id = ?').bind(personId).first();
  return success({
    ...created,
    skills: safeJsonParse(created.skills, []),
    certifications: safeJsonParse(created.certifications, []),
  }, 201);
}

// ─────────────────────────────────────────────────────────
// GET /api/personnel/:id
// ─────────────────────────────────────────────────────────
async function getPersonnel(request, env, personId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const person = await env.DB.prepare('SELECT * FROM personnel WHERE person_id = ?').bind(personId).first();
  if (!person) return error('Personnel record not found.', 404);

  // Get current checkin status
  const currentCheckin = await env.DB.prepare(
    `SELECT * FROM site_checkins WHERE person_id = ? AND checked_out_at IS NULL LIMIT 1`
  ).bind(personId).first();

  return success({
    ...person,
    skills: safeJsonParse(person.skills, []),
    certifications: safeJsonParse(person.certifications, []),
    current_checkin: currentCheckin || null,
  });
}

// ─────────────────────────────────────────────────────────
// PATCH /api/personnel/:id
// ─────────────────────────────────────────────────────────
async function updatePersonnel(request, env, personId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const person = await env.DB.prepare('SELECT * FROM personnel WHERE person_id = ?').bind(personId).first();
  if (!person) return error('Personnel record not found.', 404);

  // Only own record or Level 2+
  if (person.user_id !== user.user_id && user.access_level > 2) {
    return error('Cannot update another person\'s record.', 403);
  }

  const now = new Date().toISOString();
  let fields = {};
  let photoFile = null;

  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    for (const [key, value] of formData.entries()) {
      if (key === 'photo') photoFile = value;
      else fields[key] = value;
    }
  } else {
    try {
      fields = await request.json();
    } catch {
      return error('Invalid JSON body.', 400);
    }
  }

  let photoUrl = person.photo_url;
  let photoThumbUrl = person.photo_thumb_url;
  if (photoFile) {
    try {
      const { url, thumbUrl } = await uploadPhoto(photoFile, personId, env);
      photoUrl = url;
      photoThumbUrl = thumbUrl;
    } catch (e) {
      return error(e.message, 400);
    }
  }

  const updates = {
    full_name: fields.full_name?.trim() || person.full_name,
    role: fields.role || person.role,
    designation: fields.designation ?? person.designation,
    site_assignment: fields.site_assignment ?? person.site_assignment,
    skills: JSON.stringify(normalizeJsonField(fields.skills, safeJsonParse(person.skills, []))),
    certifications: JSON.stringify(normalizeJsonField(fields.certifications, safeJsonParse(person.certifications, []))),
    photo_url: photoUrl,
    photo_thumb_url: photoThumbUrl,
    updated_at: now,
  };

  await env.DB.prepare(
    `UPDATE personnel SET full_name=?, role=?, designation=?, site_assignment=?,
     skills=?, certifications=?, photo_url=?, photo_thumb_url=?, updated_at=?
     WHERE person_id = ?`
  ).bind(
    updates.full_name, updates.role, updates.designation, updates.site_assignment,
    updates.skills, updates.certifications, updates.photo_url, updates.photo_thumb_url,
    updates.updated_at, personId
  ).run();

  const updated = await env.DB.prepare('SELECT * FROM personnel WHERE person_id = ?').bind(personId).first();
  return success({
    ...updated,
    skills: safeJsonParse(updated.skills, []),
    certifications: safeJsonParse(updated.certifications, []),
  });
}

// ─────────────────────────────────────────────────────────
// POST /api/personnel/:id/verify
// ─────────────────────────────────────────────────────────
async function verifyPersonnel(request, env, personId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'VERIFY_PERSONNEL');
  if (permCheck) return permCheck;

  const person = await env.DB.prepare('SELECT * FROM personnel WHERE person_id = ?').bind(personId).first();
  if (!person) return error('Personnel record not found.', 404);

  // Same org enforcement
  if (user.access_level > 1 && person.organization_id !== user.organization_id) {
    return error('You can only verify personnel within your own organization.', 403);
  }

  let body = {};
  try { body = await request.json(); } catch { /* no body */ }
  const action = body.action === 'REJECT' ? 'REJECTED' : 'VERIFIED';

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE personnel SET verification_status = ?, verified_by = ?, verified_at = ?, updated_at = ?
     WHERE person_id = ?`
  ).bind(action, user.user_id, now, now, personId).run();

  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, ?, 'PERSONNEL', ?, ?, ?)`
  ).bind(generateId(), user.user_id, `VERIFY_PERSONNEL_${action}`, personId,
    JSON.stringify({ verified_by: user.user_id, status: action }), now).run();

  const updated = await env.DB.prepare('SELECT * FROM personnel WHERE person_id = ?').bind(personId).first();
  return success({ ...updated, skills: safeJsonParse(updated.skills, []), certifications: safeJsonParse(updated.certifications, []) });
}

// ─────────────────────────────────────────────────────────
// POST /api/personnel/:id/checkin
// ─────────────────────────────────────────────────────────
async function checkinPersonnel(request, env, personId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'CHECKIN_CHECKOUT');
  if (permCheck) return permCheck;

  const person = await env.DB.prepare('SELECT * FROM personnel WHERE person_id = ?').bind(personId).first();
  if (!person) return error('Personnel record not found.', 404);

  // Auto-checkout stale sessions first
  await autoCheckoutStale(env);

  // Idempotency — check if already checked in
  const existing = await env.DB.prepare(
    `SELECT * FROM site_checkins WHERE person_id = ? AND checked_out_at IS NULL LIMIT 1`
  ).bind(personId).first();

  if (existing) {
    return success({ checkin: existing, already_checked_in: true }, 200);
  }

  let body = {};
  try { body = await request.json(); } catch { /* optional body */ }

  const { site_name, lat, lng, notes } = body;
  if (!site_name) return error('site_name is required.', 400);

  const now = new Date().toISOString();
  const checkinId = generateId();

  await env.DB.prepare(
    `INSERT INTO site_checkins (checkin_id, person_id, site_name, lat, lng, checked_in_at, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(checkinId, personId, site_name.trim(), lat || null, lng || null, now, notes || null).run();

  // Update site assignment on person record
  await env.DB.prepare(
    `UPDATE personnel SET site_assignment = ?, updated_at = ? WHERE person_id = ?`
  ).bind(site_name.trim(), now, personId).run();

  const checkin = await env.DB.prepare('SELECT * FROM site_checkins WHERE checkin_id = ?').bind(checkinId).first();
  return success({ checkin, already_checked_in: false }, 201);
}

// ─────────────────────────────────────────────────────────
// POST /api/personnel/:id/checkout
// ─────────────────────────────────────────────────────────
async function checkoutPersonnel(request, env, personId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'CHECKIN_CHECKOUT');
  if (permCheck) return permCheck;

  const existing = await env.DB.prepare(
    `SELECT * FROM site_checkins WHERE person_id = ? AND checked_out_at IS NULL LIMIT 1`
  ).bind(personId).first();

  if (!existing) return error('No active check-in found for this person.', 404);

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE site_checkins SET checked_out_at = ? WHERE checkin_id = ?`
  ).bind(now, existing.checkin_id).run();

  const updated = await env.DB.prepare('SELECT * FROM site_checkins WHERE checkin_id = ?').bind(existing.checkin_id).first();
  return success(updated);
}

// ─────────────────────────────────────────────────────────
// GET /api/personnel/:id/history
// ─────────────────────────────────────────────────────────
async function getCheckinHistory(request, env, personId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const history = await env.DB.prepare(
    `SELECT * FROM site_checkins WHERE person_id = ? ORDER BY checked_in_at DESC LIMIT 50`
  ).bind(personId).all();

  return success(history.results);
}

// ─────────────────────────────────────────────────────────
// GET /api/roster
// ─────────────────────────────────────────────────────────
async function getRoster(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const url = new URL(request.url);
  const site = url.searchParams.get('site');
  const date = url.searchParams.get('date'); // YYYY-MM-DD

  let query = `
    SELECT dr.*, p.full_name, p.role, p.photo_thumb_url, p.verification_status
    FROM duty_roster dr
    JOIN personnel p ON p.person_id = dr.person_id
    WHERE 1=1`;
  const params = [];

  if (site) { query += ' AND dr.site = ?'; params.push(site); }
  if (date) {
    // Match shifts that overlap with the given date
    query += ' AND date(dr.shift_start) <= ? AND date(dr.shift_end) >= ?';
    params.push(date, date);
  }

  query += ' ORDER BY dr.shift_start ASC LIMIT 100';

  const results = await env.DB.prepare(query).bind(...params).all();
  return success(results.results);
}

// ─────────────────────────────────────────────────────────
// POST /api/roster
// ─────────────────────────────────────────────────────────
async function createRosterEntry(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'MANAGE_ROSTER');
  if (permCheck) return permCheck;

  let body;
  try { body = await request.json(); } catch { return error('Invalid JSON body.', 400); }

  const { person_id, shift_start, shift_end, site, role_for_shift } = body;

  if (!person_id) return error('person_id is required.', 400);
  if (!shift_start || !shift_end) return error('shift_start and shift_end are required.', 400);
  if (!site) return error('site is required.', 400);

  const person = await env.DB.prepare('SELECT person_id FROM personnel WHERE person_id = ?').bind(person_id).first();
  if (!person) return error('Personnel record not found.', 404);

  const now = new Date().toISOString();
  const rosterId = generateId();

  await env.DB.prepare(
    `INSERT INTO duty_roster (roster_id, person_id, shift_start, shift_end, site, role_for_shift, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(rosterId, person_id, shift_start, shift_end, site.trim(), role_for_shift || null, user.user_id, now).run();

  const created = await env.DB.prepare('SELECT * FROM duty_roster WHERE roster_id = ?').bind(rosterId).first();
  return success(created, 201);
}

// ─────────────────────────────────────────────────────────
// UTILITIES
// ─────────────────────────────────────────────────────────
function safeJsonParse(str, fallback) {
  try { return JSON.parse(str); } catch { return fallback; }
}

function normalizeJsonField(value, fallback) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : fallback; }
    catch { return value.split(',').map(s => s.trim()).filter(Boolean); }
  }
  return fallback;
}

// ─────────────────────────────────────────────────────────
// ROUTER
// ─────────────────────────────────────────────────────────
export async function handlePersonnel(request, env, pathname) {
  // GET/POST /api/personnel
  if (pathname === '/api/personnel') {
    if (request.method === 'GET') return listPersonnel(request, env);
    if (request.method === 'POST') return createPersonnel(request, env);
  }

  // GET /api/roster / POST /api/roster
  if (pathname === '/api/roster') {
    if (request.method === 'GET') return getRoster(request, env);
    if (request.method === 'POST') return createRosterEntry(request, env);
  }

  // Routes with :id
  const idMatch = pathname.match(/^\/api\/personnel\/([^/]+)(\/(.+))?$/);
  if (!idMatch) return error('Not found.', 404);

  const personId = idMatch[1];
  const sub = idMatch[3]; // e.g. "verify", "checkin", "checkout", "history"

  if (!sub) {
    if (request.method === 'GET') return getPersonnel(request, env, personId);
    if (request.method === 'PATCH') return updatePersonnel(request, env, personId);
  }

  if (sub === 'verify' && request.method === 'POST') return verifyPersonnel(request, env, personId);
  if (sub === 'checkin' && request.method === 'POST') return checkinPersonnel(request, env, personId);
  if (sub === 'checkout' && request.method === 'POST') return checkoutPersonnel(request, env, personId);
  if (sub === 'history' && request.method === 'GET') return getCheckinHistory(request, env, personId);

  return error('Method not allowed.', 405);
}
