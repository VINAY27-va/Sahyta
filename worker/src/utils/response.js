/**
 * SAHYTA — Standardized JSON Response Utilities
 * All API responses follow: { success, data, error, timestamp }
 */

/**
 * Create a success response
 * @param {*} data - Response data
 * @param {number} status - HTTP status code
 * @returns {Response}
 */
export function success(data = null, status = 200) {
  return new Response(
    JSON.stringify({
      success: true,
      data,
      error: null,
      timestamp: new Date().toISOString(),
    }),
    {
      status,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

/**
 * Create an error response
 * @param {string} message - Error message
 * @param {number} status - HTTP status code
 * @returns {Response}
 */
export function error(message = 'Something went wrong', status = 400) {
  return new Response(
    JSON.stringify({
      success: false,
      data: null,
      error: message,
      timestamp: new Date().toISOString(),
    }),
    {
      status,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

/**
 * Create a paginated success response
 * @param {Array} data - Array of items
 * @param {number} total - Total count
 * @param {number} page - Current page
 * @param {number} limit - Items per page
 * @returns {Response}
 */
export function paginated(data, total, page, limit) {
  return new Response(
    JSON.stringify({
      success: true,
      data,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      error: null,
      timestamp: new Date().toISOString(),
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

/**
 * Generate a UUID v4
 * @returns {string}
 */
export function generateId() {
  return crypto.randomUUID();
}
