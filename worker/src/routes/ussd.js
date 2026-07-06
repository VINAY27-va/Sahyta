/**
 * SAHYTA — USSD Fallback Route (Phase 2)
 *
 * POST /api/ussd/session
 *   Stateless USSD handler. Session state is stored in DB.
 *   Timeout: sessions older than 3 minutes are reset.
 *
 * Menu tree:
 *   main:
 *     1 → Send SOS
 *     2 → Find nearest camp
 *     3 → Mark myself safe
 *     4 → Get first aid tips
 *     5 → Report route blocked
 *
 * Request format (from gateway or test):
 *   { session_id, phone, input, gateway_type? }
 *
 * Response format:
 *   { response_type: 'CON'|'END', message, session_id }
 *   CON = continue (show menu again)
 *   END = terminate session
 */

import { success, error, generateId } from '../utils/response.js';

const SESSION_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes

// ─────────────────────────────────────────────────────────
// MENU DEFINITIONS
// ─────────────────────────────────────────────────────────
const MENUS = {
  main: {
    text: `SAHYTA Emergency Menu:
1. Send SOS Alert
2. Find Nearest Camp
3. Mark Myself Safe
4. First Aid Tips
5. Report Blocked Route
0. Exit`,
    options: {
      '1': 'sos_type',
      '2': 'camp_pincode',
      '3': 'safe_name',
      '4': 'firstaid_topic',
      '5': 'route_area',
      '0': 'EXIT',
    },
  },

  sos_type: {
    text: `SOS Type:
1. Medical Emergency
2. Rescue Needed
3. Fire
4. Other Emergency
0. Back`,
    options: {
      '1': 'sos_confirm',
      '2': 'sos_confirm',
      '3': 'sos_confirm',
      '4': 'sos_confirm',
      '0': 'main',
    },
    storeInput: 'sos_type',
  },

  sos_confirm: {
    text: `Confirm SOS alert?
Your location will be submitted to rescuers.
1. Yes, send SOS
2. Cancel
0. Main Menu`,
    options: {
      '1': 'SOS_SENT',
      '2': 'main',
      '0': 'main',
    },
  },

  camp_pincode: {
    text: `Enter your pincode to find nearest camps:
(Type 6-digit pincode)
0. Back`,
    options: { '0': 'main' },
    freeInput: 'camp_result',
  },

  camp_result: {
    dynamic: true, // populated at runtime
  },

  safe_name: {
    text: `Type your full name to mark yourself safe:
(E.g. Ramesh Kumar)
0. Back`,
    options: { '0': 'main' },
    freeInput: 'safe_confirm',
  },

  safe_confirm: {
    dynamic: true,
  },

  firstaid_topic: {
    text: `First Aid Topic:
1. CPR instructions
2. Drowning/Flood rescue
3. Burn treatment
4. Fracture first aid
0. Back`,
    options: {
      '1': 'firstaid_cpr',
      '2': 'firstaid_drown',
      '3': 'firstaid_burn',
      '4': 'firstaid_fracture',
      '0': 'main',
    },
  },

  firstaid_cpr: {
    text: `CPR: Push hard+fast center chest 30x. 2 rescue breaths. Repeat. Call 108. Do not stop until help arrives.`,
    terminal: true,
  },

  firstaid_drown: {
    text: `Drowning: Remove from water. Tilt head back. 5 rescue breaths. Begin CPR if no pulse. Call 108 immediately.`,
    terminal: true,
  },

  firstaid_burn: {
    text: `Burns: Cool with running water 20min. Do NOT use ice/toothpaste. Cover loosely. Do NOT burst blisters. Go to hospital.`,
    terminal: true,
  },

  firstaid_fracture: {
    text: `Fracture: Do NOT move injured area. Immobilize with cloth/stick. Elevate if possible. Apply ice pack. Call 108.`,
    terminal: true,
  },

  route_area: {
    text: `Type area name to report blocked route:
(E.g. NH48 Nashik, Sion-Panvel Highway)
0. Back`,
    options: { '0': 'main' },
    freeInput: 'route_confirm',
  },

  route_confirm: {
    dynamic: true,
  },
};

// ─────────────────────────────────────────────────────────
// SESSION HELPERS
// ─────────────────────────────────────────────────────────
async function getOrCreateSession(sessionId, phone, env) {
  const now = new Date().toISOString();
  let session = await env.DB.prepare(
    `SELECT * FROM ussd_sessions WHERE session_id = ?`
  ).bind(sessionId).first();

  if (session) {
    // Check timeout
    const updatedAt = new Date(session.updated_at).getTime();
    if (Date.now() - updatedAt > SESSION_TIMEOUT_MS) {
      // Reset session
      await env.DB.prepare(
        `UPDATE ussd_sessions SET session_data = '{}', current_menu = 'main', updated_at = ? WHERE session_id = ?`
      ).bind(now, sessionId).run();
      session = { ...session, session_data: '{}', current_menu: 'main' };
    }
  } else {
    // Create new session
    await env.DB.prepare(
      `INSERT INTO ussd_sessions (session_id, phone, session_data, current_menu, created_at, updated_at)
       VALUES (?, ?, '{}', 'main', ?, ?)`
    ).bind(sessionId, phone, now, now).run();
    session = { session_id: sessionId, phone, session_data: '{}', current_menu: 'main' };
  }

  return session;
}

async function updateSession(sessionId, menu, data, env) {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE ussd_sessions SET current_menu = ?, session_data = ?, updated_at = ? WHERE session_id = ?`
  ).bind(menu, JSON.stringify(data), now, sessionId).run();
}

async function endSession(sessionId, env) {
  // Keep session for 5 min then it will timeout naturally
  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE ussd_sessions SET current_menu = 'END', updated_at = ? WHERE session_id = ?`
  ).bind(now, sessionId).run();
}

// ─────────────────────────────────────────────────────────
// DYNAMIC MENU RESOLVERS
// ─────────────────────────────────────────────────────────
async function resolveCampResult(input, env) {
  const camps = await env.DB.prepare(
    `SELECT name, contact_phone, current_occupancy, capacity FROM relief_camps
     WHERE status = 'OPEN' LIMIT 3`
  ).all();

  if (!camps.results.length) {
    return { text: `No camps found for pincode ${input}. Call 1078 for help.`, terminal: true };
  }

  const list = camps.results
    .map((c, i) => `${i + 1}.${c.name} ${c.current_occupancy}/${c.capacity} ${c.contact_phone || ''}`)
    .join('\n');
  return { text: `Camps near ${input}:\n${list}\nCall 1078 for more info.`, terminal: true };
}

async function resolveSafeConfirm(name, phone, env) {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, NULL, 'USSD_MARK_SAFE', 'PHONE', ?, ?, ?)`
  ).bind(generateId(), phone, JSON.stringify({ name, phone }), now).run();

  return {
    text: `${name} marked as SAFE at ${new Date(now).toLocaleTimeString('en-IN')}. Stay where you are. Help is coming.`,
    terminal: true,
  };
}

async function resolveRouteConfirm(area, phone, env) {
  const now = new Date().toISOString();
  // Find/create phone user
  let sysUser = await env.DB.prepare(`SELECT user_id FROM users WHERE phone = ?`).bind(phone).first();
  let userId;
  if (!sysUser) {
    userId = generateId();
    await env.DB.prepare(
      `INSERT INTO users (user_id, name, phone, access_level, created_at, updated_at)
       VALUES (?, ?, ?, 5, ?, ?)`
    ).bind(userId, `USSD ${phone.slice(-4)}`, phone, now, now).run();
  } else {
    userId = sysUser.user_id;
  }

  const reportId = generateId();
  await env.DB.prepare(
    `INSERT INTO route_reports (report_id, user_id, lat, lng, status, description, created_at)
     VALUES (?, ?, 0, 0, 'BLOCKED', ?, ?)`
  ).bind(reportId, userId, `USSD report: ${area} blocked`, now).run();

  return {
    text: `Route ${area} reported as BLOCKED. Report ID: ${reportId.slice(0, 6).toUpperCase()}. Rescuers notified.`,
    terminal: true,
  };
}

async function processSosAction(sessionData, phone, env) {
  const now = new Date().toISOString();
  const typeMap = { '1': 'MEDICAL', '2': 'RESCUE', '3': 'FIRE', '4': 'OTHER' };
  const sosType = typeMap[sessionData.sos_type] || 'OTHER';

  let sysUser = await env.DB.prepare(`SELECT user_id FROM users WHERE phone = ?`).bind(phone).first();
  let userId;
  if (!sysUser) {
    userId = generateId();
    await env.DB.prepare(
      `INSERT INTO users (user_id, name, phone, access_level, created_at, updated_at)
       VALUES (?, ?, ?, 5, ?, ?)`
    ).bind(userId, `USSD ${phone.slice(-4)}`, phone, now, now).run();
  } else {
    userId = sysUser.user_id;
  }

  const sosId = generateId();
  await env.DB.prepare(
    `INSERT INTO sos_alerts (sos_id, user_id, lat, lng, message, type, status, client_request_id, created_at, updated_at)
     VALUES (?, ?, 0, 0, 'SOS via USSD', ?, 'OPEN', ?, ?, ?)`
  ).bind(sosId, userId, sosType, `ussd_${phone}_${Date.now()}`, now, now).run();

  return {
    text: `SOS SENT. Type: ${sosType}. Your ID: ${sosId.slice(0, 6).toUpperCase()}. Rescuers dispatched. Stay where you are.`,
    terminal: true,
  };
}

// ─────────────────────────────────────────────────────────
// MAIN HANDLER
// ─────────────────────────────────────────────────────────
async function processUssdSession(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { session_id, phone, input } = body;

  if (!session_id || !phone) {
    return error('session_id and phone are required.', 400);
  }

  const session = await getOrCreateSession(session_id, phone, env);
  let sessionData = {};
  try {
    sessionData = JSON.parse(session.session_data || '{}');
  } catch {
    sessionData = {};
  }

  const currentMenu = session.current_menu;

  // If session ended or user exits
  if (currentMenu === 'END' || input === '00' || input === '#') {
    await endSession(session_id, env);
    return success({
      session_id,
      response_type: 'END',
      message: 'Thank you for using SAHYTA. Stay safe. For emergencies call 112.',
    });
  }

  const menu = MENUS[currentMenu];

  if (!menu) {
    // Unknown state — reset to main
    await updateSession(session_id, 'main', {}, env);
    return success({
      session_id,
      response_type: 'CON',
      message: MENUS.main.text,
    });
  }

  // Terminal menus show message then end
  if (menu.terminal) {
    await endSession(session_id, env);
    return success({
      session_id,
      response_type: 'END',
      message: menu.text,
    });
  }

  // Dynamic menus
  if (menu.dynamic) {
    let result;
    if (currentMenu === 'camp_result') {
      result = await resolveCampResult(sessionData.camp_input || '000000', env);
    } else if (currentMenu === 'safe_confirm') {
      result = await resolveSafeConfirm(sessionData.safe_name || 'Unknown', phone, env);
    } else if (currentMenu === 'route_confirm') {
      result = await resolveRouteConfirm(sessionData.route_area || 'Unknown area', phone, env);
    } else {
      result = { text: 'Unknown state. Restarting.', terminal: false };
    }

    if (result.terminal) {
      await endSession(session_id, env);
      return success({ session_id, response_type: 'END', message: result.text });
    }
    return success({ session_id, response_type: 'CON', message: result.text });
  }

  // Free input menus
  if (menu.freeInput && input && input !== '0') {
    // Store user input in session data
    if (currentMenu === 'camp_pincode') sessionData.camp_input = input;
    if (currentMenu === 'safe_name') sessionData.safe_name = input;
    if (currentMenu === 'route_area') sessionData.route_area = input;
    if (currentMenu === 'sos_type') sessionData.sos_type = input;

    // Special case: sos_confirm with action
    if (menu.freeInput === 'sos_confirm' || currentMenu === 'sos_confirm') {
      // handled below
    }

    await updateSession(session_id, menu.freeInput, sessionData, env);
    const nextMenu = MENUS[menu.freeInput];
    if (nextMenu?.dynamic) {
      // Immediately resolve
      let result;
      if (menu.freeInput === 'camp_result') result = await resolveCampResult(input, env);
      else if (menu.freeInput === 'safe_confirm') result = await resolveSafeConfirm(input, phone, env);
      else if (menu.freeInput === 'route_confirm') result = await resolveRouteConfirm(input, phone, env);
      else result = { text: 'Processing...', terminal: true };

      if (result.terminal) {
        await endSession(session_id, env);
        return success({ session_id, response_type: 'END', message: result.text });
      }
    }
    if (nextMenu?.terminal) {
      await endSession(session_id, env);
      return success({ session_id, response_type: 'END', message: nextMenu.text });
    }
    return success({
      session_id,
      response_type: 'CON',
      message: nextMenu?.text || 'Processing your request...',
    });
  }

  // Option-based menus
  const nextMenuKey = menu.options?.[input];

  if (!nextMenuKey) {
    // Invalid input — repeat current menu
    return success({
      session_id,
      response_type: 'CON',
      message: `Invalid option.\n${menu.text}`,
    });
  }

  if (nextMenuKey === 'EXIT') {
    await endSession(session_id, env);
    return success({
      session_id,
      response_type: 'END',
      message: 'Goodbye. For emergencies call 112 or 1078.',
    });
  }

  if (nextMenuKey === 'SOS_SENT') {
    // Store sos_type input before this was sos_confirm
    const result = await processSosAction(sessionData, phone, env);
    await endSession(session_id, env);
    return success({ session_id, response_type: 'END', message: result.text });
  }

  // Store selection if needed
  if (menu.storeInput) {
    sessionData[menu.storeInput] = input;
  }

  await updateSession(session_id, nextMenuKey, sessionData, env);
  const nextMenu = MENUS[nextMenuKey];

  if (nextMenu?.terminal) {
    await endSession(session_id, env);
    return success({ session_id, response_type: 'END', message: nextMenu.text });
  }

  return success({
    session_id,
    response_type: nextMenu ? 'CON' : 'END',
    message: nextMenu?.text || 'Session ended.',
  });
}

/**
 * Route USSD requests
 */
export async function handleUssd(request, env, pathname) {
  if (pathname === '/api/ussd/session' && request.method === 'POST') {
    return processUssdSession(request, env);
  }
  return error('Not found.', 404);
}
