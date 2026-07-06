/**
 * SAHYTA — SMS Fallback Route (Phase 2)
 *
 * POST /api/sms/inbound
 *   Receives inbound SMS webhook from gateway.
 *   Parses command, executes action, returns mock reply.
 *   Wire real gateway keys (Twilio/MSG91) later via env vars.
 *
 * Supported commands (case-insensitive):
 *   SOS <lat> <lng> [message]       — create SOS alert
 *   SOS <landmark>                  — geocode stub + create SOS
 *   CAMP <pincode>                  — find nearest camps
 *   BLOOD <group> <pincode>         — blood availability (stub)
 *   SAFE <name>                     — mark person safe (audit log)
 *   ROUTE <area>                    — route status for area
 *   HELP                            — list all commands
 */

import { success, error, generateId } from '../utils/response.js';

const COMMAND_HELP = `SAHYTA Commands:
SOS <lat> <lng> - Send SOS
SOS <place> - SOS at landmark  
CAMP <pincode> - Find nearby camps
BLOOD <group> <pin> - Blood availability
SAFE <name> - Mark person safe
ROUTE <area> - Route status
HELP - This message`;

/**
 * Parse an SMS message and extract command + arguments.
 * Returns { command, args } where command is uppercased.
 */
function parseSmsCommand(message) {
  const parts = message.trim().split(/\s+/);
  const command = parts[0].toUpperCase();
  const args = parts.slice(1);
  return { command, args };
}

/**
 * Build a mock outbound SMS reply.
 * In production: call env.SMS_GATEWAY_URL with env.SMS_GATEWAY_KEY.
 */
async function sendSmsReply(phone, message, env) {
  const smsId = generateId();
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO sms_log (sms_id, phone, direction, message, status, created_at)
     VALUES (?, ?, 'OUT', ?, 'SENT', ?)`
  ).bind(smsId, phone, message, now).run();

  // Stub: log only. Wire real gateway here:
  // await fetch(env.SMS_GATEWAY_URL, { method: 'POST', body: JSON.stringify({ to: phone, message }) })
  console.log(`[SMS-STUB] To: ${phone} | Message: ${message}`);

  return { sent: true, sms_id: smsId, reply: message };
}

/**
 * Handle SOS command from SMS
 */
async function handleSosCommand(phone, args, env) {
  const now = new Date().toISOString();
  let lat, lng, message;

  // Try to parse lat/lng from first two args
  if (args.length >= 2 && !isNaN(parseFloat(args[0])) && !isNaN(parseFloat(args[1]))) {
    lat = parseFloat(args[0]);
    lng = parseFloat(args[1]);
    message = args.slice(2).join(' ') || null;
  } else {
    // Landmark stub — use India center with note
    lat = 20.5937;
    lng = 78.9629;
    message = `SOS from landmark: ${args.join(' ')}`;
  }

  // Find or create a phone-based system user
  let sysUser = await env.DB.prepare(
    `SELECT user_id FROM users WHERE phone = ? LIMIT 1`
  ).bind(phone).first();

  let userId;
  if (!sysUser) {
    userId = generateId();
    await env.DB.prepare(
      `INSERT INTO users (user_id, name, phone, access_level, created_at, updated_at)
       VALUES (?, ?, ?, 5, ?, ?)`
    ).bind(userId, `SMS User ${phone.slice(-4)}`, phone, now, now).run();
  } else {
    userId = sysUser.user_id;
  }

  const sosId = generateId();
  const clientRequestId = `sms_sos_${phone}_${Date.now()}`;

  await env.DB.prepare(
    `INSERT INTO sos_alerts (sos_id, user_id, lat, lng, message, type, status, client_request_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'OTHER', 'OPEN', ?, ?, ?)`
  ).bind(sosId, userId, lat, lng, message, clientRequestId, now, now).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, 'SMS_SOS', 'SOS', ?, ?, ?)`
  ).bind(generateId(), userId, sosId, JSON.stringify({ phone, lat, lng }), now).run();

  return {
    action: 'CREATE_SOS',
    entity_id: sosId,
    reply: `SOS RECEIVED. Help is being dispatched. Your SOS ID: ${sosId.slice(0, 8).toUpperCase()}. Stay in a safe location.`,
  };
}

/**
 * Handle CAMP command — find nearest camps by pincode (stub geocode)
 */
async function handleCampCommand(args, env) {
  // Stub: return first 3 open camps
  const camps = await env.DB.prepare(
    `SELECT name, contact_phone, current_occupancy, capacity, status
     FROM relief_camps WHERE status = 'OPEN' LIMIT 3`
  ).all();

  if (!camps.results.length) {
    return {
      action: 'FIND_CAMP',
      reply: 'No relief camps found near your area. Call 1078 for assistance.',
    };
  }

  const list = camps.results
    .map((c, i) => `${i + 1}. ${c.name} - ${c.current_occupancy}/${c.capacity} (${c.contact_phone || 'No phone'})`)
    .join('\n');

  return {
    action: 'FIND_CAMP',
    reply: `Nearest camps:\n${list}\nFor help call 1078.`,
  };
}

/**
 * Handle BLOOD command — stub blood availability
 */
function handleBloodCommand(args) {
  const group = args[0]?.toUpperCase() || 'unknown';
  return {
    action: 'BLOOD_INFO',
    reply: `Blood group ${group} availability: Contact nearest blood bank at 104 or visit camp medical unit. Registry updating every 2 hours.`,
  };
}

/**
 * Handle SAFE command — log person as safe
 */
async function handleSafeCommand(phone, args, env) {
  const name = args.join(' ') || `Unknown (${phone})`;
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, NULL, 'SMS_MARK_SAFE', 'PHONE', ?, ?, ?)`
  ).bind(generateId(), phone, JSON.stringify({ name, phone, markedSafeAt: now }), now).run();

  return {
    action: 'MARK_SAFE',
    reply: `${name} marked as SAFE at ${new Date(now).toLocaleString('en-IN')}. Family notification logged.`,
  };
}

/**
 * Handle ROUTE command — stub route status for an area
 */
async function handleRouteCommand(args, env) {
  const area = args.join(' ');
  const recentRoutes = await env.DB.prepare(
    `SELECT status, description FROM route_reports
     ORDER BY created_at DESC LIMIT 3`
  ).all();

  if (!recentRoutes.results.length) {
    return {
      action: 'ROUTE_STATUS',
      reply: `No recent route reports for ${area}. Roads may be passable. Proceed with caution.`,
    };
  }

  const summary = recentRoutes.results
    .map((r) => `${r.status}: ${r.description || 'No details'}`)
    .join(' | ');

  return {
    action: 'ROUTE_STATUS',
    reply: `Route reports near ${area}: ${summary}. Check SAHYTA app for map view.`,
  };
}

/**
 * POST /api/sms/inbound
 */
async function handleInbound(request, env) {
  let body;
  try {
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      body = await request.json();
    } else {
      // Form-encoded (Twilio/MSG91 style)
      const text = await request.text();
      const params = new URLSearchParams(text);
      body = {
        phone: params.get('From') || params.get('from') || params.get('phone'),
        message: params.get('Body') || params.get('body') || params.get('message'),
        gateway_message_id: params.get('MessageSid') || params.get('messageId'),
      };
    }
  } catch {
    return error('Invalid request body.', 400);
  }

  const { phone, message, gateway_message_id } = body;

  if (!phone || !message) {
    return error('phone and message are required.', 400);
  }

  const now = new Date().toISOString();

  // Log inbound SMS
  const inboundId = generateId();
  await env.DB.prepare(
    `INSERT INTO sms_log (sms_id, phone, direction, message, gateway_message_id, status, created_at)
     VALUES (?, ?, 'IN', ?, ?, 'RECEIVED', ?)`
  ).bind(inboundId, phone, message, gateway_message_id || null, now).run();

  // Parse command
  const { command, args } = parseSmsCommand(message);

  let result;
  try {
    switch (command) {
      case 'SOS':
        result = await handleSosCommand(phone, args, env);
        break;
      case 'CAMP':
        result = await handleCampCommand(args, env);
        break;
      case 'BLOOD':
        result = handleBloodCommand(args);
        break;
      case 'SAFE':
        result = await handleSafeCommand(phone, args, env);
        break;
      case 'ROUTE':
        result = await handleRouteCommand(args, env);
        break;
      case 'HELP':
      default:
        result = { action: 'HELP', reply: COMMAND_HELP };
        break;
    }

    // Update inbound log with parsed action
    await env.DB.prepare(
      `UPDATE sms_log SET parsed_action = ?, related_entity_id = ?, status = 'PROCESSED' WHERE sms_id = ?`
    ).bind(result.action, result.entity_id || null, inboundId).run();

  } catch (err) {
    console.error('[SMS] Command processing error:', err);
    result = { action: 'ERROR', reply: 'Error processing your request. Please call 1078 for help.' };

    await env.DB.prepare(
      `UPDATE sms_log SET status = 'FAILED' WHERE sms_id = ?`
    ).bind(inboundId).run();
  }

  // Send reply
  const replyResult = await sendSmsReply(phone, result.reply, env);

  return success({
    received: true,
    inbound_sms_id: inboundId,
    action: result.action,
    entity_id: result.entity_id || null,
    reply: result.reply,
    reply_sent: replyResult.sent,
  }, 200);
}

/**
 * Route SMS requests
 */
export async function handleSms(request, env, pathname) {
  if (pathname === '/api/sms/inbound' && request.method === 'POST') {
    return handleInbound(request, env);
  }
  return error('Not found.', 404);
}
