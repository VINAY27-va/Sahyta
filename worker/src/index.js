/**
 * SAHYTA — Main Worker Router
 * Cloudflare Workers entry point
 * Routes all API requests to appropriate handlers
 */

import { handleCors, addCorsHeaders } from './middleware/cors.js';
import { checkRateLimit } from './middleware/rateLimit.js';
import { optionalAuth, authenticate } from './middleware/auth.js';
import { success, error, generateId } from './utils/response.js';

// Route handlers
import { handleAuth } from './routes/auth.js';
import { handleSos } from './routes/sos.js';
import { handleLocations } from './routes/locations.js';
import { handleCamps } from './routes/camps.js';
import { handleRoutes } from './routes/routes.js';
import { handleResources } from './routes/resources.js';
import { handleAlerts } from './routes/alerts.js';
import { handleUsers } from './routes/users.js';
import { handleSms } from './routes/sms.js';
import { handleUssd } from './routes/ussd.js';
import { handlePersonnel } from './routes/personnel.js';
import { handleRoutePhotos } from './routes/routePhotos.js';
import { handleTracks } from './routes/tracks.js';
import { handlePhotoRequests } from './routes/photoRequests.js';
import { handleTerrain } from './routes/terrain.js';
import { handleStructures } from './routes/structures.js';
import { handleHospitals } from './routes/hospitals.js';
import { handlePatients } from './routes/patients.js';
import { handleFamily } from './routes/family.js';
import { handleVolunteers } from './routes/volunteers.js';
import { handleCommunications } from './routes/communications.js';
import { handleNgos } from './routes/ngos.js';
import { handleAnalytics } from './routes/analytics.js';
import { handlePush } from './routes/push.js';
import { handlePredictions } from './routes/predictions.js';
import { handleScheduled } from './routes/cron.js';

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const pathname = url.pathname;

      // --- CORS preflight ---
      const corsResponse = handleCors(request, env);
      if (corsResponse) return corsResponse;

      // --- Health check ---
      if (pathname === '/api/health') {
        return addCorsHeaders(success({
          status: 'ok',
          service: 'sahyta-api',
          version: '1.0.0',
        }), env);
      }

      // --- Rate limiting ---
      // Get user info for rate limit tier (authenticated vs public)
      const user = await optionalAuth(request, env);
      const rateLimitResponse = await checkRateLimit(request, env, user, pathname);
      if (rateLimitResponse) return addCorsHeaders(rateLimitResponse, env);

      // --- API Routes ---
      let response;

      // Auth routes (public)
      if (pathname.startsWith('/api/auth')) {
        response = await handleAuth(request, env, pathname);
      }
      // SOS routes
      else if (pathname.startsWith('/api/sos')) {
        response = await handleSos(request, env, pathname);
      }
      // Live Location routes
      else if (pathname.startsWith('/api/locations')) {
        response = await handleLocations(request, env, pathname);
      }
      // Relief Camp routes
      else if (pathname.startsWith('/api/camps')) {
        response = await handleCamps(request, env, pathname);
      }
      // Route Report routes
      else if (pathname.startsWith('/api/routes')) {
        response = await handleRoutes(request, env, pathname);
      }
      // Resource routes
      else if (pathname.startsWith('/api/resources')) {
        response = await handleResources(request, env, pathname);
      }
      // Alert routes
      else if (pathname.startsWith('/api/alerts')) {
        response = await handleAlerts(request, env, pathname);
      }
      // User management routes
      else if (pathname.startsWith('/api/users')) {
        response = await handleUsers(request, env, pathname);
      }
      // SMS fallback inbound
      else if (pathname.startsWith('/api/sms')) {
        response = await handleSms(request, env, pathname);
      }
      // USSD session handler
      else if (pathname.startsWith('/api/ussd')) {
        response = await handleUssd(request, env, pathname);
      }
      // Personnel records + roster
      else if (pathname.startsWith('/api/personnel') || pathname.startsWith('/api/roster')) {
        response = await handlePersonnel(request, env, pathname);
      }
      // Route Photos
      else if (pathname.startsWith('/api/route-photos')) {
        response = await handleRoutePhotos(request, env, pathname);
      }
      // Route Tracks
      else if (pathname.startsWith('/api/tracks')) {
        response = await handleTracks(request, env, pathname);
      }
      // Photo Requests
      else if (pathname.startsWith('/api/photo-requests')) {
        response = await handlePhotoRequests(request, env, pathname);
      }
      // Terrain Intelligence
      else if (pathname.startsWith('/api/terrain')) {
        response = await handleTerrain(request, env, pathname);
      }
      // Structures & Building Survey
      else if (pathname.startsWith('/api/structures')) {
        response = await handleStructures(request, env, pathname);
      }
      // Hospitals & Medical (Phase 4)
      else if (pathname.startsWith('/api/hospitals') || pathname.startsWith('/api/ambulances') || pathname.startsWith('/api/doctors') || pathname.startsWith('/api/alarms')) {
        response = await handleHospitals(request, env, pathname);
      }
      // Patients & Triage Assessments (Phase 4)
      else if (pathname.startsWith('/api/patients') || pathname.startsWith('/api/assessments')) {
        response = await handlePatients(request, env, pathname);
      }
      // Family Reconnect (Phase 4)
      else if (pathname.startsWith('/api/missing') || pathname.startsWith('/api/found') || pathname.startsWith('/api/safe')) {
        response = await handleFamily(request, env, pathname);
      }
      // Volunteers & Tasks (Phase 4)
      else if (pathname.startsWith('/api/volunteers') || pathname.startsWith('/api/tasks')) {
        response = await handleVolunteers(request, env, pathname);
      }
      // Communications (Phase 5)
      else if (pathname.startsWith('/api/org-conversations') || pathname.startsWith('/api/resource-transfers')) {
        response = await handleCommunications(request, env, pathname);
      }
      // NGOs & Task Overlaps (Phase 5)
      else if (pathname.startsWith('/api/ngos') || pathname.startsWith('/api/task-overlap')) {
        response = await handleNgos(request, env, pathname);
      }
      // Analytics & Dashboard (Phase 5)
      else if (pathname.startsWith('/api/analytics')) {
        response = await handleAnalytics(request, env, pathname);
      }
      // Web Push & Alerts (Phase 5)
      else if (pathname.startsWith('/api/push')) {
        response = await handlePush(request, env, pathname);
      }
      // Disaster Predictions (Phase 6)
      else if (pathname.startsWith('/api/predictions')) {
        response = await handlePredictions(request, env, pathname);
      }
      // Sync queue (bulk offline sync)
      else if (pathname === '/api/sync' && request.method === 'POST') {
        response = await handleSync(request, env);
      }
      // Media files from R2
      else if (pathname.startsWith('/media/')) {
        response = await handleMedia(request, env, pathname);
      }
      // Fallback — 404
      else {
        response = error('Endpoint not found.', 404);
      }

      return addCorsHeaders(response, env);
    } catch (err) {
      console.error('Unhandled error:', err);
      return addCorsHeaders(
        error('Internal server error.', 500),
        env
      );
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(handleScheduled(event, env));
  },
};

/**
 * POST /api/sync
 * Bulk offline sync — processes an array of queued actions
 * Body: { actions: [{ action, payload, client_request_id }] }
 */
async function handleSync(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { actions } = body;
  if (!Array.isArray(actions) || actions.length === 0) {
    return error('actions must be a non-empty array.', 400);
  }

  // Cap at 50 actions per sync
  if (actions.length > 50) {
    return error('Maximum 50 actions per sync request.', 400);
  }

  const results = [];
  const now = new Date().toISOString();

  for (const item of actions) {
    const { action, payload, client_request_id } = item;
    const queueId = generateId();

    try {
      // Check idempotency
      if (client_request_id) {
        const existing = await env.DB.prepare(
          'SELECT * FROM sync_queue WHERE client_request_id = ?'
        ).bind(client_request_id).first();

        if (existing) {
          results.push({
            client_request_id,
            status: existing.status,
            message: 'Already processed',
          });
          continue;
        }
      }

      // Store in sync queue
      await env.DB.prepare(
        `INSERT INTO sync_queue (queue_id, user_id, action, payload, status, client_request_id, created_at)
         VALUES (?, ?, ?, ?, 'PENDING', ?, ?)`
      ).bind(
        queueId, user.user_id, action,
        JSON.stringify(payload), client_request_id || null, now
      ).run();

      // Process the action immediately
      let processResult;
      try {
        processResult = await processAction(action, payload, user, env);
        await env.DB.prepare(
          `UPDATE sync_queue SET status = 'SYNCED', synced_at = ? WHERE queue_id = ?`
        ).bind(new Date().toISOString(), queueId).run();

        results.push({
          client_request_id,
          status: 'SYNCED',
          data: processResult,
        });
      } catch (processErr) {
        await env.DB.prepare(
          `UPDATE sync_queue SET status = 'FAILED' WHERE queue_id = ?`
        ).bind(queueId).run();

        results.push({
          client_request_id,
          status: 'FAILED',
          error: processErr.message,
        });
      }
    } catch (err) {
      results.push({
        client_request_id,
        status: 'FAILED',
        error: err.message,
      });
    }
  }

  return success({ processed: results.length, results });
}

/**
 * Helper to check conflicts for conflict resolution (last-write-wins).
 * Returns true if server has a newer version, false otherwise.
 * If server wins, it logs the conflict to audit_logs.
 */
async function checkConflict(tableName, idCol, idVal, clientUpdatedAt, action, user, env) {
  if (!clientUpdatedAt) return false; // no timestamp provided, trust client

  const record = await env.DB.prepare(
    `SELECT updated_at FROM ${tableName} WHERE ${idCol} = ?`
  ).bind(idVal).first();

  if (record && record.updated_at) {
    const serverTime = new Date(record.updated_at).getTime();
    const clientTime = new Date(clientUpdatedAt).getTime();

    if (serverTime > clientTime) {
      // Server wins! Log conflict.
      const now = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        generateId(),
        user?.user_id || null,
        `CONFLICT_REJECTED_${action}`,
        tableName.toUpperCase(),
        idVal,
        JSON.stringify({ clientTime: new Date(clientTime).toISOString(), serverTime: record.updated_at }),
        now
      ).run();

      return true; // conflict exists, server wins
    }
  }
  return false;
}

/**
 * Process a single sync action
 */
async function processAction(action, payload, user, env) {
  const now = new Date().toISOString();
  const clientUpdatedAt = payload.updated_at || payload.timestamp || now;

  switch (action) {
    case 'CREATE_SOS': {
      const sosId = generateId();
      await env.DB.prepare(
        `INSERT INTO sos_alerts (sos_id, user_id, lat, lng, message, type, status, client_request_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?)`
      ).bind(sosId, user.user_id, payload.lat, payload.lng, payload.message || null, payload.type, payload.client_request_id || null, now, now).run();
      return { sos_id: sosId };
    }

    case 'UPDATE_LOCATION': {
      const locId = generateId();
      await env.DB.prepare(
        `INSERT INTO live_locations (location_id, user_id, lat, lng, battery_level, expires_at, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now', '+1 hour'), ?)
         ON CONFLICT(user_id) DO UPDATE SET
           lat = CASE WHEN excluded.updated_at >= live_locations.updated_at THEN excluded.lat ELSE live_locations.lat END,
           lng = CASE WHEN excluded.updated_at >= live_locations.updated_at THEN excluded.lng ELSE live_locations.lng END,
           battery_level = CASE WHEN excluded.updated_at >= live_locations.updated_at THEN excluded.battery_level ELSE live_locations.battery_level END,
           updated_at = CASE WHEN excluded.updated_at >= live_locations.updated_at THEN excluded.updated_at ELSE live_locations.updated_at END`
      ).bind(locId, user.user_id, payload.lat, payload.lng, payload.battery_level || null, clientUpdatedAt).run();
      return { updated: true };
    }

    case 'CREATE_ROUTE_REPORT': {
      const reportId = generateId();
      await env.DB.prepare(
        `INSERT INTO route_reports (report_id, user_id, lat, lng, status, description, client_request_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(reportId, user.user_id, payload.lat, payload.lng, payload.status, payload.description || null, payload.client_request_id || null, now, now).run();
      return { report_id: reportId };
    }

    case 'CREATE_RESOURCE': {
      const resId = generateId();
      await env.DB.prepare(
        `INSERT INTO resources (resource_id, location_name, lat, lng, resource_type, quantity_available, quantity_needed, urgency, reported_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(resId, payload.location_name || null, payload.lat, payload.lng, payload.resource_type, payload.quantity_available || 0, payload.quantity_needed || 0, payload.urgency || 1, user.user_id, now, now).run();
      return { resource_id: resId };
    }

    case 'UPDATE_CAMP': {
      const { camp_id } = payload;
      if (!camp_id) throw new Error('camp_id required for update');

      const conflict = await checkConflict('relief_camps', 'camp_id', camp_id, clientUpdatedAt, 'UPDATE_CAMP', user, env);
      if (conflict) {
        return { status: 'CONFLICT', message: 'Server version is newer' };
      }

      const updates = [];
      const values = [];
      if (payload.name !== undefined) { updates.push('name = ?'); values.push(payload.name); }
      if (payload.capacity !== undefined) { updates.push('capacity = ?'); values.push(payload.capacity); }
      if (payload.status !== undefined) { updates.push('status = ?'); values.push(payload.status); }
      if (payload.contact_phone !== undefined) { updates.push('contact_phone = ?'); values.push(payload.contact_phone); }
      if (payload.has_medical !== undefined) { updates.push('has_medical = ?'); values.push(payload.has_medical); }

      if (updates.length > 0) {
        updates.push('updated_at = ?');
        values.push(now);
        values.push(camp_id);
        await env.DB.prepare(
          `UPDATE relief_camps SET ${updates.join(', ')} WHERE camp_id = ?`
        ).bind(...values).run();
      }
      return { updated: true };
    }

    case 'UPDATE_RESOURCE': {
      const { resource_id } = payload;
      if (!resource_id) throw new Error('resource_id required for update');

      const conflict = await checkConflict('resources', 'resource_id', resource_id, clientUpdatedAt, 'UPDATE_RESOURCE', user, env);
      if (conflict) {
        return { status: 'CONFLICT', message: 'Server version is newer' };
      }

      const updates = [];
      const values = [];
      if (payload.quantity_available !== undefined) { updates.push('quantity_available = ?'); values.push(payload.quantity_available); }
      if (payload.quantity_needed !== undefined) { updates.push('quantity_needed = ?'); values.push(payload.quantity_needed); }
      if (payload.urgency !== undefined) { updates.push('urgency = ?'); values.push(payload.urgency); }

      if (updates.length > 0) {
        updates.push('updated_at = ?');
        values.push(now);
        values.push(resource_id);
        await env.DB.prepare(
          `UPDATE resources SET ${updates.join(', ')} WHERE resource_id = ?`
        ).bind(...values).run();
      }
      return { updated: true };
    }

    default:
      throw new Error(`Unknown sync action: ${action}`);
  }
}

/**
 * Serve media files from R2
 * GET /media/{key}
 */
async function handleMedia(request, env, pathname) {
  if (request.method !== 'GET') return error('Method not allowed.', 405);

  const key = pathname.replace('/media/', '');
  if (!key) return error('Media key required.', 400);

  try {
    const object = await env.MEDIA_BUCKET.get(key);
    if (!object) return error('File not found.', 404);

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    headers.set('Cache-Control', 'public, max-age=86400');

    return new Response(object.body, { headers });
  } catch {
    return error('Failed to retrieve file.', 500);
  }
}
