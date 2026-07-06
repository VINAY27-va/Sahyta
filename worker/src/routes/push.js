/**
 * SAHYTA — Multi-channel Alerts & Web Push Notifications API (Phase 5)
 *
 * POST   /api/push/subscribe
 * DELETE /api/push/subscribe
 * POST   /api/push/send (Level 4+ only)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

export async function handlePush(request, env, pathname) {
  const method = request.method;

  // Authenticate user
  const { user, response: authErr } = await authenticate(request, env);
  if (authErr) return authErr;

  // ── POST /api/push/subscribe ─────────────────────────────────────────
  if (pathname === '/api/push/subscribe' && method === 'POST') {
    const { endpoint, keys } = await request.json();
    if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
      return error('endpoint and keys (p256dh, auth) are required.', 400);
    }

    const subId = generateId();
    // Use INSERT OR REPLACE if existing subscription exists for the same endpoint
    await env.DB.prepare(`
      INSERT OR REPLACE INTO push_subscriptions (sub_id, user_id, endpoint, p256dh, auth)
      VALUES (?, ?, ?, ?, ?)
    `).bind(subId, user.user_id, endpoint, keys.p256dh, keys.auth).run();

    return success({ sub_id: subId, status: 'SUBSCRIBED' }, 201);
  }

  // ── DELETE /api/push/subscribe ──────────────────────────────────────
  if (pathname === '/api/push/subscribe' && method === 'DELETE') {
    const { endpoint } = await request.json();
    if (!endpoint) return error('endpoint is required.', 400);

    await env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')
      .bind(user.user_id, endpoint).run();

    return success({ status: 'UNSUBSCRIBED' });
  }

  // ── POST /api/push/send (Broadcast alert) ─────────────────────────────
  if (pathname === '/api/push/send' && method === 'POST') {
    const deny = requirePermission(user, 'BROADCAST_ALERT');
    if (deny) return deny;

    const { title, message, channel = 'PUSH', lat, lng, radius_km = 10, priority = 'ORANGE' } = await request.json();
    if (!title || !message) return error('title and message are required.', 400);

    // Save notification to log
    const notifId = generateId();
    await env.DB.prepare(`
      INSERT INTO notification_log (notif_id, user_id, channel, title, message, status)
      VALUES (?, ?, ?, ?, ?, 'SENT')
    `).bind(notifId, user.user_id, channel, title, message).run();

    // Geo-filtered Push Simulation: select all subscriptions near center if lat/lng present
    let targets = [];
    if (lat && lng) {
      // For simulation, we pull all subscribers (in production we filter by user location)
      const { results } = await env.DB.prepare('SELECT user_id, endpoint FROM push_subscriptions').all();
      targets = results || [];
    } else {
      const { results } = await env.DB.prepare('SELECT user_id, endpoint FROM push_subscriptions').all();
      targets = results || [];
    }

    console.log(`[ALERT BROADCAST] Channel: ${channel} | Title: ${title} | Targets count: ${targets.length}`);
    if (channel === 'SMS') {
      console.log(`[SMS ALERT] respecting TRAI rules / logging success to SMS targets.`);
    }

    return success({
      notification_id: notifId,
      broadcast_channel: channel,
      recipients_count: targets.length,
      priority
    });
  }

  return error('Endpoint not found.', 404);
}
