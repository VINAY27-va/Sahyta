/**
 * SAHYTA — Alert Routes
 * POST /api/alerts          — Broadcast alert (Level 4+)
 * GET  /api/alerts/mine     — Alerts near user's location
 * POST /api/alerts/:id/read — Mark alert as read
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requireLevel } from '../middleware/auth.js';
import { haversineDistance } from '../utils/geo.js';

/**
 * POST /api/alerts
 * Body: { message, target_lat?, target_lng?, radius_km?, target_level?, disaster_id? }
 * Level 4+ (Comm Officers and Master Admin)
 */
async function createAlert(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 4);
  if (levelCheck) return levelCheck;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { message, target_lat, target_lng, radius_km, target_level, disaster_id } = body;

  if (!message) return error('Alert message is required.', 400);

  const alertId = generateId();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO alerts (alert_id, sent_by, message, target_lat, target_lng, radius_km, target_level, disaster_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    alertId,
    user.user_id,
    message,
    target_lat || null,
    target_lng || null,
    radius_km || null,
    target_level || null,
    disaster_id || null,
    now
  ).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, 'CREATE_ALERT', 'ALERT', ?, ?, ?)`
  ).bind(generateId(), user.user_id, alertId, JSON.stringify({ message: message.substring(0, 100), radius_km }), now).run();

  const created = await env.DB.prepare('SELECT * FROM alerts WHERE alert_id = ?').bind(alertId).first();
  return success(created, 201);
}

/**
 * GET /api/alerts/mine?lat=&lng=
 * Returns alerts relevant to the user's location and access level
 */
async function myAlerts(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const url = new URL(request.url);
  const userLat = parseFloat(url.searchParams.get('lat'));
  const userLng = parseFloat(url.searchParams.get('lng'));

  // Get recent alerts (last 7 days)
  const alerts = await env.DB.prepare(
    `SELECT a.*, u.name as sender_name,
       (SELECT 1 FROM alert_reads ar WHERE ar.alert_id = a.alert_id AND ar.user_id = ?) as is_read
     FROM alerts a
     LEFT JOIN users u ON a.sent_by = u.user_id
     WHERE a.created_at > datetime('now', '-7 days')
     ORDER BY a.created_at DESC
     LIMIT 100`
  ).bind(user.user_id).all();

  // Filter by geo-proximity and target level
  let filtered = alerts.results;

  if (userLat && userLng) {
    filtered = filtered.filter(alert => {
      // If alert has no geo target, it's a broadcast — include it
      if (!alert.target_lat || !alert.target_lng) return true;

      const distance = haversineDistance(userLat, userLng, alert.target_lat, alert.target_lng);
      const radius = alert.radius_km || 50; // Default 50km
      return distance <= radius;
    });
  }

  // Filter by target access level (if set, only show to users at that level or below)
  filtered = filtered.filter(alert => {
    if (!alert.target_level) return true;
    return user.access_level <= alert.target_level;
  });

  return success(filtered);
}

/**
 * POST /api/alerts/:id/read
 * Mark an alert as read for the current user
 */
async function markRead(request, env, alertId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const alert = await env.DB.prepare('SELECT * FROM alerts WHERE alert_id = ?').bind(alertId).first();
  if (!alert) return error('Alert not found.', 404);

  // Check if already read
  const existing = await env.DB.prepare(
    'SELECT * FROM alert_reads WHERE alert_id = ? AND user_id = ?'
  ).bind(alertId, user.user_id).first();

  if (existing) return success({ already_read: true });

  const readId = generateId();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO alert_reads (id, alert_id, user_id, read_at)
     VALUES (?, ?, ?, ?)`
  ).bind(readId, alertId, user.user_id, now).run();

  return success({ alert_id: alertId, read_at: now });
}

/**
 * Route alert requests
 */
export async function handleAlerts(request, env, pathname) {
  if (pathname === '/api/alerts' && request.method === 'POST') {
    return createAlert(request, env);
  }
  if (pathname === '/api/alerts/mine' && request.method === 'GET') {
    return myAlerts(request, env);
  }

  const readMatch = pathname.match(/^\/api\/alerts\/([^/]+)\/read$/);
  if (readMatch && request.method === 'POST') {
    return markRead(request, env, readMatch[1]);
  }

  return error('Not found.', 404);
}
