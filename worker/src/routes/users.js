/**
 * SAHYTA — User Management Routes
 * GET   /api/users             — List users (Level 4+)
 * PATCH /api/users/:id/level   — Change access level (Level 5 = Master Admin only)
 * PATCH /api/users/:id/verify  — Verify a user (Level 4+)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requireLevel } from '../middleware/auth.js';

/**
 * GET /api/users?level=&org=&search=
 */
async function listUsers(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 4);
  if (levelCheck) return levelCheck;

  const url = new URL(request.url);
  const levelFilter = url.searchParams.get('level');
  const orgFilter = url.searchParams.get('org');
  const search = url.searchParams.get('search');
  const page = parseInt(url.searchParams.get('page')) || 1;
  const limit = Math.min(parseInt(url.searchParams.get('limit')) || 50, 100);
  const offset = (page - 1) * limit;

  let query = `SELECT user_id, name, phone, email, access_level, organization_id, is_verified, language, created_at FROM users WHERE 1=1`;
  let countQuery = `SELECT COUNT(*) as total FROM users WHERE 1=1`;
  const bindParams = [];
  const countParams = [];

  if (levelFilter) {
    const lvl = parseInt(levelFilter);
    if (lvl >= 1 && lvl <= 5) {
      query += ' AND access_level = ?';
      countQuery += ' AND access_level = ?';
      bindParams.push(lvl);
      countParams.push(lvl);
    }
  }

  if (orgFilter) {
    query += ' AND organization_id = ?';
    countQuery += ' AND organization_id = ?';
    bindParams.push(orgFilter);
    countParams.push(orgFilter);
  }

  if (search) {
    query += ' AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)';
    countQuery += ' AND (name LIKE ? OR phone LIKE ? OR email LIKE ?)';
    const s = `%${search}%`;
    bindParams.push(s, s, s);
    countParams.push(s, s, s);
  }

  query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  bindParams.push(limit, offset);

  const [results, countResult] = await Promise.all([
    env.DB.prepare(query).bind(...bindParams).all(),
    env.DB.prepare(countQuery).bind(...countParams).first(),
  ]);

  return success({
    users: results.results,
    pagination: {
      total: countResult.total,
      page,
      limit,
      totalPages: Math.ceil(countResult.total / limit),
    },
  });
}

/**
 * PATCH /api/users/:id/level
 * Body: { access_level: 1-5 }
 * Master Admin (Level 1) only
 */
async function changeLevel(request, env, targetUserId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 1);
  if (levelCheck) return levelCheck;

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { access_level } = body;
  if (!access_level || access_level < 1 || access_level > 5) {
    return error('access_level must be between 1 and 5.', 400);
  }

  const targetUser = await env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(targetUserId).first();
  if (!targetUser) return error('User not found.', 404);

  const now = new Date().toISOString();

  await env.DB.prepare(
    'UPDATE users SET access_level = ?, updated_at = ? WHERE user_id = ?'
  ).bind(access_level, now, targetUserId).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, details, created_at)
     VALUES (?, ?, 'CHANGE_LEVEL', 'USER', ?, ?, ?)`
  ).bind(
    generateId(), user.user_id, targetUserId,
    JSON.stringify({ from: targetUser.access_level, to: access_level }),
    now
  ).run();

  return success({
    user_id: targetUserId,
    name: targetUser.name,
    access_level,
    updated_at: now,
  });
}

/**
 * PATCH /api/users/:id/verify
 * Level 4+ (Comm Officers)
 */
async function verifyUser(request, env, targetUserId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const levelCheck = requireLevel(user, 4);
  if (levelCheck) return levelCheck;

  const targetUser = await env.DB.prepare('SELECT * FROM users WHERE user_id = ?').bind(targetUserId).first();
  if (!targetUser) return error('User not found.', 404);

  const now = new Date().toISOString();

  await env.DB.prepare(
    'UPDATE users SET is_verified = 1, updated_at = ? WHERE user_id = ?'
  ).bind(now, targetUserId).run();

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'VERIFY_USER', 'USER', ?, ?)`
  ).bind(generateId(), user.user_id, targetUserId, now).run();

  return success({
    user_id: targetUserId,
    name: targetUser.name,
    is_verified: 1,
    updated_at: now,
  });
}

/**
 * Route user requests
 */
export async function handleUsers(request, env, pathname) {
  if (pathname === '/api/users' && request.method === 'GET') {
    return listUsers(request, env);
  }

  const levelMatch = pathname.match(/^\/api\/users\/([^/]+)\/level$/);
  if (levelMatch && request.method === 'PATCH') {
    return changeLevel(request, env, levelMatch[1]);
  }

  const verifyMatch = pathname.match(/^\/api\/users\/([^/]+)\/verify$/);
  if (verifyMatch && request.method === 'PATCH') {
    return verifyUser(request, env, verifyMatch[1]);
  }

  return error('Not found.', 404);
}
