/**
 * SAHYTA — GPS Route Path Tracks API (Phase 3)
 *
 * POST /api/tracks/start (begin journey session)
 * POST /api/tracks/point (add GPS point to session)
 * POST /api/tracks/end   (close session)
 * GET  /api/tracks       (list tracks with optional bbox / worker_id / date filters)
 * GET  /api/tracks/:id   (retrieve single track detail with full points array)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate } from '../middleware/auth.js';

// Auto-close period: 8 hours
const AUTO_CLOSE_MS = 8 * 60 * 60 * 1000;

// Haversine formula to calculate distance between two points in km
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius of the earth in km
  const dLat = deg2rad(lat2 - lat1);
  const dLon = deg2rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function deg2rad(deg) {
  return deg * (Math.PI / 180);
}

/**
 * Auto-close active journeys that have run for more than 8 hours.
 */
async function autoCloseStaleTracks(env) {
  const threshold = new Date(Date.now() - AUTO_CLOSE_MS).toISOString();
  
  // Find open tracks older than 8 hours
  const staleTracks = await env.DB.prepare(
    "SELECT track_id, points, start_time FROM route_tracks WHERE end_time IS NULL AND start_time < ?"
  ).bind(threshold).all();

  if (staleTracks.results && staleTracks.results.length > 0) {
    for (const track of staleTracks.results) {
      let points = [];
      try {
        points = JSON.parse(track.points || '[]');
      } catch {
        points = [];
      }

      // Estimate end time: start_time + 8 hours or last point time
      let estimatedEnd = new Date(new Date(track.start_time).getTime() + AUTO_CLOSE_MS).toISOString();
      if (points.length > 0 && points[points.length - 1].timestamp) {
        estimatedEnd = points[points.length - 1].timestamp;
      }

      // Calculate total distance
      let dist = 0.0;
      for (let i = 1; i < points.length; i++) {
        dist += calculateDistance(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
      }

      await env.DB.prepare(
        "UPDATE route_tracks SET end_time = ?, total_distance_km = ?, route_status_summary = ? WHERE track_id = ?"
      ).bind(estimatedEnd, dist, "AUTO-CLOSED: Timeout (8h)", track.track_id).run();
    }
  }
}

/**
 * POST /api/tracks/start
 */
async function startTrack(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  await autoCloseStaleTracks(env);

  let body = {};
  try { body = await request.json(); } catch { /* ok */ }

  const sessionId = body.session_id || generateId();
  const trackId = generateId();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO route_tracks (track_id, worker_id, session_id, points, start_time, end_time, total_distance_km, route_status_summary, created_at)
     VALUES (?, ?, ?, '[]', ?, NULL, 0.0, ?, ?)`
  ).bind(trackId, user.user_id, sessionId, now, body.route_status_summary || 'ACTIVE', now).run();

  const created = await env.DB.prepare('SELECT * FROM route_tracks WHERE track_id = ?').bind(trackId).first();
  return success(created, 201);
}

/**
 * POST /api/tracks/point
 */
async function addTrackPoint(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { session_id, lat, lng, timestamp } = body;
  if (!session_id || lat == null || lng == null) {
    return error('session_id, lat, and lng are required.', 400);
  }

  // Find active track for this session
  const track = await env.DB.prepare(
    "SELECT * FROM route_tracks WHERE session_id = ? AND end_time IS NULL LIMIT 1"
  ).bind(session_id).first();

  if (!track) {
    return error('No active track session found. Start a track first.', 404);
  }

  // Update points JSON array
  let points = [];
  try {
    points = JSON.parse(track.points || '[]');
  } catch {
    points = [];
  }

  const newPoint = {
    lat: parseFloat(lat),
    lng: parseFloat(lng),
    timestamp: timestamp || new Date().toISOString(),
  };
  points.push(newPoint);

  // Calculate distance incrementally
  let additionalDistance = 0.0;
  if (points.length > 1) {
    const prev = points[points.length - 2];
    additionalDistance = calculateDistance(prev.lat, prev.lng, newPoint.lat, newPoint.lng);
  }
  const newDistance = (track.total_distance_km || 0.0) + additionalDistance;

  await env.DB.prepare(
    "UPDATE route_tracks SET points = ?, total_distance_km = ? WHERE track_id = ?"
  ).bind(JSON.stringify(points), newDistance, track.track_id).run();

  return success({ success: true, points_count: points.length, total_distance_km: newDistance });
}

/**
 * POST /api/tracks/end
 */
async function endTrack(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  let body = {};
  try { body = await request.json(); } catch { /* ok */ }

  const { session_id, route_status_summary } = body;
  if (!session_id) {
    return error('session_id is required.', 400);
  }

  const track = await env.DB.prepare(
    "SELECT * FROM route_tracks WHERE session_id = ? AND end_time IS NULL LIMIT 1"
  ).bind(session_id).first();

  if (!track) {
    return error('No active track session found to end.', 404);
  }

  const now = new Date().toISOString();

  // Final distance calc
  let points = [];
  try { points = JSON.parse(track.points || '[]'); } catch { points = []; }

  let finalDist = 0.0;
  for (let i = 1; i < points.length; i++) {
    finalDist += calculateDistance(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
  }

  await env.DB.prepare(
    "UPDATE route_tracks SET end_time = ?, total_distance_km = ?, route_status_summary = ? WHERE track_id = ?"
  ).bind(now, finalDist, route_status_summary || 'COMPLETED', track.track_id).run();

  const updated = await env.DB.prepare('SELECT * FROM route_tracks WHERE track_id = ?').bind(track.track_id).first();
  return success(updated);
}

/**
 * GET /api/tracks
 */
async function listTracks(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  await autoCloseStaleTracks(env);

  const url = new URL(request.url);
  const workerId = url.searchParams.get('worker_id');
  const dateStr = url.searchParams.get('date'); // YYYY-MM-DD

  let query = "SELECT track_id, worker_id, session_id, start_time, end_time, total_distance_km, route_status_summary, created_at FROM route_tracks WHERE 1=1";
  const params = [];

  if (workerId) {
    query += " AND worker_id = ?";
    params.push(workerId);
  }

  if (dateStr) {
    query += " AND date(start_time) = ?";
    params.push(dateStr);
  }

  query += " ORDER BY start_time DESC LIMIT 100";

  const results = await env.DB.prepare(query).bind(...params).all();
  return success(results.results);
}

/**
 * GET /api/tracks/:id
 */
async function getTrackDetails(request, env, trackId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const track = await env.DB.prepare(
    "SELECT * FROM route_tracks WHERE track_id = ?"
  ).bind(trackId).first();

  if (!track) {
    return error('Track session not found.', 404);
  }

  try {
    track.points = JSON.parse(track.points || '[]');
  } catch {
    track.points = [];
  }

  return success(track);
}

/**
 * Route handler
 */
export async function handleTracks(request, env, pathname) {
  if (pathname === '/api/tracks/start' && request.method === 'POST') {
    return startTrack(request, env);
  }
  if (pathname === '/api/tracks/point' && request.method === 'POST') {
    return addTrackPoint(request, env);
  }
  if (pathname === '/api/tracks/end' && request.method === 'POST') {
    return endTrack(request, env);
  }
  if (pathname === '/api/tracks' && request.method === 'GET') {
    return listTracks(request, env);
  }

  const idMatch = pathname.match(/^\/api\/tracks\/([^/]+)$/);
  if (idMatch && request.method === 'GET') {
    return getTrackDetails(request, env, idMatch[1]);
  }

  return error('Not found.', 404);
}
