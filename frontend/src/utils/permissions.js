/**
 * SAHYTA — Frontend Permissions Utility
 * Mirrors the backend PERMISSIONS map from worker/src/middleware/auth.js
 * Provides centralized access control for UI components.
 *
 * Access levels (lower = more privileged):
 *   1 = Master Admin (NDMA/SDMA)
 *   2 = Org Head / Command Officer (NDRF, SDRF, Army, Hospital Admin, NGO Lead)
 *   3 = Ground Worker / Rescuer / Field Medic
 *   4 = Communications Officer / Help-desk
 *   5 = Public (no account required)
 */

// ─────────────────────────────────────────────────────────
// ACCESS LEVEL METADATA
// ─────────────────────────────────────────────────────────

export const ACCESS_LEVEL_LABELS = {
  1: 'Master Admin',
  2: 'Org Head',
  3: 'Ground Worker',
  4: 'Comm Officer',
  5: 'Public',
};

export const ACCESS_LEVEL_DESCRIPTIONS = {
  1: 'Full platform control — NDMA / SDMA command center',
  2: 'Organization management — NDRF, SDRF, Army, Hospital, NGO leads',
  3: 'Field operations — Rescuers, medics, logistics personnel',
  4: 'Communications — Control room, help-desk, citizen liaison',
  5: 'Citizen access — SOS, map, family reconnect, AI assistant',
};

export const ACCESS_LEVEL_COLORS = {
  1: '#ef4444', // Red — highest authority
  2: '#f59e0b', // Amber — org management
  3: '#3b82f6', // Blue — field ops
  4: '#a855f7', // Purple — communications
  5: '#22c55e', // Green — public
};

export const ACCESS_LEVEL_ICONS = {
  1: '🛡️',
  2: '⚙️',
  3: '👷',
  4: '📡',
  5: '👤',
};

// ─────────────────────────────────────────────────────────
// PERMISSIONS MAP (mirrors backend exactly)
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
  REGISTER_HOSPITAL:   [1, 2],
  MANAGE_BEDS:         [1, 2, 3],
  SCORE_ASSESSMENT:    [1, 2, 3],
  REGISTER_PATIENT:    [1, 2, 3],
  VIEW_DECEASED:       [1, 2],
  REPORT_FOUND_PERSON: [1, 2, 3],
  MANAGE_TASKS:        [1, 2],
  VERIFY_VOLUNTEER:    [1, 2],
  CONFIRM_MATCH:       [1, 2, 4],
  MANAGE_PREDICTIONS:  [1, 2],
  MANAGE_USERS:        [1],
};

// ─────────────────────────────────────────────────────────
// PANEL ACCESS MAP
// Defines which access levels can see each panel/tab
// ─────────────────────────────────────────────────────────

export const PANEL_ACCESS = {
  // Universally accessible panels
  layers:          [1, 2, 3, 4, 5],
  alerts:          [1, 2, 3, 4, 5],
  resources:       [1, 2, 3, 4, 5],
  report:          [1, 2, 3, 4, 5],
  gallery:         [1, 2, 3, 4, 5],
  discover_camps:  [1, 2, 3, 4, 5],
  hospitals:       [1, 2, 3, 4, 5],
  family:          [1, 2, 3, 4, 5],
  volunteers:      [1, 2, 3, 4, 5],
  ngos:            [1, 2, 3, 4, 5],
  push:            [1, 2, 3, 4, 5],
  predictions:     [1, 2, 3, 4, 5],
  ai_assistant:    [1, 2, 3, 4, 5],
  offlinemaps:     [1, 2, 3, 4, 5],
  settings:        [1, 2, 3, 4, 5],

  // Restricted panels
  personnel:       [1, 2, 3],
  terrain:         [1, 2],
  org_chat:        [1, 2],
  analytics:       [1, 2],
  admin:           [1],
};

// ─────────────────────────────────────────────────────────
// HELPER FUNCTIONS
// ─────────────────────────────────────────────────────────

/**
 * Check if a user has a named permission.
 * @param {object|null} user - User object with access_level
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
 * Check if a user can access a specific panel.
 * @param {object|null} user - User object with access_level
 * @param {string} panelId - Key from PANEL_ACCESS map
 * @returns {boolean}
 */
export function canAccessPanel(user, panelId) {
  const allowed = PANEL_ACCESS[panelId];
  if (!allowed) return true; // default: allow if not specified
  const level = user?.access_level ?? 5;
  return allowed.includes(level);
}

/**
 * Get the role label for a user's access level.
 * @param {object|null} user
 * @returns {string}
 */
export function getRoleLabel(user) {
  const level = user?.access_level ?? 5;
  return ACCESS_LEVEL_LABELS[level] || 'Unknown';
}

/**
 * Get the role color for a user's access level.
 * @param {object|null} user
 * @returns {string}
 */
export function getRoleColor(user) {
  const level = user?.access_level ?? 5;
  return ACCESS_LEVEL_COLORS[level] || '#6b7280';
}

/**
 * Get the role icon for a user's access level.
 * @param {object|null} user
 * @returns {string}
 */
export function getRoleIcon(user) {
  const level = user?.access_level ?? 5;
  return ACCESS_LEVEL_ICONS[level] || '👤';
}
