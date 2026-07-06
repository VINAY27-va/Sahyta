/**
 * SAHYTA — Auth Routes (Phase 2)
 * POST /api/auth/register
 * POST /api/auth/login
 * POST /api/auth/refresh
 * POST /api/auth/public   — phone-only Level 5 token (no password)
 * GET  /api/auth/me
 */

import { success, error, generateId } from '../utils/response.js';
import { createToken, createRefreshToken, hashPassword, verifyPassword, verifyToken } from '../utils/jwt.js';
import { authenticate } from '../middleware/auth.js';

/**
 * POST /api/auth/register
 * Body: { name, phone, email, password, language? }
 */
async function register(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { name, phone, email, password, language } = body;

  if (!name || !password) {
    return error('Name and password are required.', 400);
  }
  if (!phone && !email) {
    return error('Phone or email is required.', 400);
  }
  if (password.length < 6) {
    return error('Password must be at least 6 characters.', 400);
  }

  // Check for existing user
  if (phone) {
    const existing = await env.DB.prepare('SELECT user_id FROM users WHERE phone = ?').bind(phone).first();
    if (existing) return error('Phone number already registered.', 409);
  }
  if (email) {
    const existing = await env.DB.prepare('SELECT user_id FROM users WHERE email = ?').bind(email).first();
    if (existing) return error('Email already registered.', 409);
  }

  const userId = generateId();
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO users (user_id, name, phone, email, password_hash, access_level, language, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 5, ?, ?, ?)`
  )
    .bind(userId, name, phone || null, email || null, passwordHash, language || 'hi', now, now)
    .run();

  // Create tokens
  const tokenPayload = { user_id: userId, access_level: 5, name };
  const accessToken = await createToken(tokenPayload, env.JWT_SECRET);
  const refreshToken = await createRefreshToken(tokenPayload, env.JWT_SECRET);

  // Audit log
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'REGISTER', 'USER', ?, ?)`
  ).bind(generateId(), userId, userId, now).run();

  return success({
    user: { user_id: userId, name, phone, email, access_level: 5 },
    access_token: accessToken,
    refresh_token: refreshToken,
  }, 201);
}

/**
 * POST /api/auth/login
 * Body: { phone?, email?, password }
 */
async function login(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { phone, email, password } = body;

  if (!password) return error('Password is required.', 400);
  if (!phone && !email) return error('Phone or email is required.', 400);

  let user;
  if (phone) {
    user = await env.DB.prepare(
      `SELECT u.*, (CASE WHEN v.volunteer_id IS NOT NULL THEN 1 ELSE 0 END) as is_volunteer
       FROM users u
       LEFT JOIN volunteers v ON u.user_id = v.user_id
       WHERE u.phone = ?`
    ).bind(phone).first();
  } else {
    user = await env.DB.prepare(
      `SELECT u.*, (CASE WHEN v.volunteer_id IS NOT NULL THEN 1 ELSE 0 END) as is_volunteer
       FROM users u
       LEFT JOIN volunteers v ON u.user_id = v.user_id
       WHERE u.email = ?`
    ).bind(email).first();
  }

  if (!user) return error('Invalid credentials.', 401);
  if (!user.password_hash) return error('Account has no password set.', 401);

  const isValid = await verifyPassword(password, user.password_hash);
  if (!isValid) return error('Invalid credentials.', 401);

  const tokenPayload = {
    user_id: user.user_id,
    access_level: user.access_level,
    organization_id: user.organization_id,
    name: user.name,
  };

  const accessToken = await createToken(tokenPayload, env.JWT_SECRET);
  const refreshToken = await createRefreshToken(tokenPayload, env.JWT_SECRET);

  // Audit log
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, ip_address, created_at)
     VALUES (?, ?, 'LOGIN', 'USER', ?, ?, ?)`
  ).bind(generateId(), user.user_id, user.user_id, ip, new Date().toISOString()).run();

  return success({
    user: {
      user_id: user.user_id,
      name: user.name,
      phone: user.phone,
      email: user.email,
      access_level: user.access_level,
      organization_id: user.organization_id,
      is_verified: user.is_verified,
      language: user.language,
      is_volunteer: user.is_volunteer,
    },
    access_token: accessToken,
    refresh_token: refreshToken,
  });
}

/**
 * POST /api/auth/refresh
 * Body: { refresh_token }
 */
async function refresh(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { refresh_token } = body;
  if (!refresh_token) return error('Refresh token is required.', 400);

  let payload;
  try {
    payload = await verifyToken(refresh_token, env.JWT_SECRET);
  } catch {
    return error('Invalid or expired refresh token.', 401);
  }

  if (payload.type !== 'refresh') {
    return error('Invalid token type.', 401);
  }

  // Fetch fresh user data
  const user = await env.DB.prepare('SELECT * FROM users WHERE user_id = ?')
    .bind(payload.user_id).first();

  if (!user) return error('User not found.', 404);

  const tokenPayload = {
    user_id: user.user_id,
    access_level: user.access_level,
    organization_id: user.organization_id,
    name: user.name,
  };

  const accessToken = await createToken(tokenPayload, env.JWT_SECRET);
  const newRefreshToken = await createRefreshToken(tokenPayload, env.JWT_SECRET);

  return success({
    access_token: accessToken,
    refresh_token: newRefreshToken,
  });
}

/**
 * GET /api/auth/me
 * Requires authentication
 */
async function me(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const userData = await env.DB.prepare(
    `SELECT u.user_id, u.name, u.phone, u.email, u.access_level, u.organization_id, u.is_verified, u.language, u.created_at,
            (CASE WHEN v.volunteer_id IS NOT NULL THEN 1 ELSE 0 END) as is_volunteer
     FROM users u
     LEFT JOIN volunteers v ON u.user_id = v.user_id
     WHERE u.user_id = ?`
  ).bind(user.user_id).first();

  if (!userData) return error('User not found.', 404);

  return success(userData);
}

/**
 * POST /api/auth/public
 * Issues a Level 5 JWT for anonymous public users identified by phone.
 * Creates a minimal user record if not already registered.
 * Body: { phone }
 */
async function publicToken(request, env) {
  let body;
  try { body = await request.json(); } catch { return error('Invalid JSON body.', 400); }

  const { phone } = body;
  if (!phone || phone.trim().length < 8) {
    return error('A valid phone number is required.', 400);
  }

  const now = new Date().toISOString();
  let user = await env.DB.prepare('SELECT * FROM users WHERE phone = ?').bind(phone.trim()).first();

  if (!user) {
    // Auto-create a public user
    const userId = generateId();
    await env.DB.prepare(
      `INSERT INTO users (user_id, name, phone, access_level, created_at, updated_at)
       VALUES (?, ?, ?, 5, ?, ?)`
    ).bind(userId, `Guest ${phone.slice(-4)}`, phone.trim(), now, now).run();
    user = { user_id: userId, name: `Guest ${phone.slice(-4)}`, phone: phone.trim(), access_level: 5 };
  }

  // Only allow Level 5 public tokens via this endpoint
  if (user.access_level < 5) {
    return error('This account requires password login.', 403);
  }

  const tokenPayload = {
    user_id: user.user_id,
    access_level: 5,
    organization_id: null,
    name: user.name,
    phone: user.phone,
  };

  // Short-lived token (4 hours) — public users re-authenticate each session
  const accessToken = await createToken(tokenPayload, env.JWT_SECRET, '4h');

  await env.DB.prepare(
    `INSERT INTO audit_logs (log_id, user_id, action, entity_type, entity_id, created_at)
     VALUES (?, ?, 'PUBLIC_TOKEN', 'USER', ?, ?)`
  ).bind(generateId(), user.user_id, user.user_id, now).run();

  return success({
    user: { user_id: user.user_id, name: user.name, phone: user.phone, access_level: 5 },
    access_token: accessToken,
    refresh_token: null, // No refresh for public tokens
  }, 200);
}

/**
 * Route auth requests
 */
export async function handleAuth(request, env, pathname) {
  if (pathname === '/api/auth/register' && request.method === 'POST') {
    return register(request, env);
  }
  if (pathname === '/api/auth/login' && request.method === 'POST') {
    return login(request, env);
  }
  if (pathname === '/api/auth/refresh' && request.method === 'POST') {
    return refresh(request, env);
  }
  if (pathname === '/api/auth/public' && request.method === 'POST') {
    return publicToken(request, env);
  }
  if (pathname === '/api/auth/me' && request.method === 'GET') {
    return me(request, env);
  }

  return error('Not found.', 404);
}
