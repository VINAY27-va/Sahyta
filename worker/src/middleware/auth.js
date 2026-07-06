/**
 * SAHYTA — Auth Middleware (Phase 2)
 * JWT verification + permission-based access control
 *
 * Access levels (lower = more privileged):
 *   1 = Master Admin
 *   2 = Org Head / Command Officer
 *   3 = Ground Worker / Rescuer
 *   4 = Communications Officer
 *   5 = Public (no account required)
 */

import { verifyToken } from '../utils/jwt.js';
import { error } from '../utils/response.js';

// ─────────────────────────────────────────────────────────
// PERMISSIONS MAP
// Each key maps to the set of access levels that hold it.
// ─────────────────────────────────────────────────────────
export const PERMISSIONS = {
  VIEW_MAP:            [1, 2, 3, 4, 5],
  SUBMIT_SOS:          [1, 2, 3, 4, 5],
  UPLOAD_PHOTO:        [1, 2, 3, 4, 5],
  MARK_SAFE:           [1, 2, 3, 4, 5],
  VIEW_CAMPS:          [1, 2, 3, 4, 5],
  VIEW_ROUTES:         [1, 2, 3, 4, 5],
  REPORT_ROUTE:        [1, 2, 3, 4, 5],
  CREATE_CAMP:         [1, 2],
  BROADCAST_ALERT:     [1, 2, 4],
  VERIFY_PERSONNEL:    [1, 2],
  VIEW_ANALYTICS:      [1, 2],
  MANAGE_ORGS:         [1],
  VIEW_ALL_DASHBOARDS: [1],
  MANAGE_ROSTER:       [1, 2],
  CHECKIN_CHECKOUT:    [1, 2, 3],
  VERIFY_ROUTE:        [1, 2],
  // Phase 4
  REGISTER_HOSPITAL:   [1, 2],
  MANAGE_BEDS:         [1, 2, 3],
  SCORE_ASSESSMENT:    [1, 2, 3],
  REGISTER_PATIENT:    [1, 2, 3],
  VIEW_DECEASED:       [1, 2],
  REPORT_FOUND_PERSON: [1, 2, 3],
  MANAGE_TASKS:        [1, 2],
  VERIFY_VOLUNTEER:    [1, 2],
  CONFIRM_MATCH:       [1, 2, 4],
  // Phase 6
  MANAGE_PREDICTIONS:  [1, 2],
};

/**
 * Authenticate a request by verifying the JWT in the Authorization header.
 * Returns the user payload on success, or an error response.
 * @param {Request} request
 * @param {object} env
 * @returns {Promise<{ user: object|null, response: Response|null }>}
 */
export async function authenticate(request, env) {
  const authHeader = request.headers.get('Authorization');

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      user: null,
      response: error('Authentication required. Provide a valid Bearer token.', 401),
    };
  }

  const token = authHeader.slice(7);

  try {
    const payload = await verifyToken(token, env.JWT_SECRET);
    return {
      user: {
        user_id:         payload.user_id,
        access_level:    payload.access_level,
        organization_id: payload.organization_id || null,
        name:            payload.name,
        phone:           payload.phone || null,
      },
      response: null,
    };
  } catch (err) {
    const message =
      err.code === 'ERR_JWT_EXPIRED'
        ? 'Token expired. Please log in again.'
        : 'Invalid token.';
    return { user: null, response: error(message, 401) };
  }
}

/**
 * Optionally authenticate — does not fail if no token is present,
 * but populates user if valid token exists.
 * @param {Request} request
 * @param {object} env
 * @returns {Promise<object|null>}
 */
export async function optionalAuth(request, env) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;

  try {
    const token = authHeader.slice(7);
    const payload = await verifyToken(token, env.JWT_SECRET);
    return {
      user_id:         payload.user_id,
      access_level:    payload.access_level,
      organization_id: payload.organization_id || null,
      name:            payload.name,
      phone:           payload.phone || null,
    };
  } catch {
    return null;
  }
}

/**
 * Check if authenticated user meets minimum access level.
 * Lower number = more privilege. Level 5 is least privileged.
 * @param {object} user
 * @param {number} minLevel - e.g. requireLevel(user, 2) → must be level 1 or 2
 * @returns {Response|null}
 */
export function requireLevel(user, minLevel) {
  if (!user) {
    return error('Authentication required.', 401);
  }
  if (user.access_level > minLevel) {
    return error(
      `Insufficient permissions. Required level: ${minLevel} or higher.`,
      403
    );
  }
  return null;
}

/**
 * Check if a user has a named permission.
 * @param {object|null} user - Authenticated user (or null for public)
 * @param {string} permission - Key from PERMISSIONS map
 * @returns {boolean}
 */
export function hasPermission(user, permission) {
  const allowed = PERMISSIONS[permission];
  if (!allowed) return false;
  const level = user?.access_level ?? 5;
  return allowed.includes(level);
}

/**
 * Require a named permission, returning an error response if denied.
 * @param {object|null} user
 * @param {string} permission
 * @returns {Response|null}
 */
export function requirePermission(user, permission) {
  if (!hasPermission(user, permission)) {
    if (!user) return error('Authentication required.', 401);
    return error(`Permission denied: ${permission} not granted for your access level.`, 403);
  }
  return null;
}
