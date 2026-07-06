/**
 * SAHYTA — CORS Middleware
 * Handles preflight OPTIONS and adds CORS headers to all responses
 */

const DEFAULT_HEADERS = {
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

/**
 * Handle CORS preflight request
 * @param {Request} request
 * @param {object} env
 * @returns {Response|null} Response for OPTIONS, null otherwise
 */
export function handleCors(request, env) {
  const origin = env.CORS_ORIGIN || '*';

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...DEFAULT_HEADERS,
        'Access-Control-Allow-Origin': origin,
      },
    });
  }

  return null;
}

/**
 * Add CORS headers to an existing response
 * @param {Response} response
 * @param {object} env
 * @returns {Response}
 */
export function addCorsHeaders(response, env) {
  const origin = env.CORS_ORIGIN || '*';
  const newResponse = new Response(response.body, response);
  newResponse.headers.set('Access-Control-Allow-Origin', origin);
  newResponse.headers.set('Access-Control-Allow-Methods', DEFAULT_HEADERS['Access-Control-Allow-Methods']);
  newResponse.headers.set('Access-Control-Allow-Headers', DEFAULT_HEADERS['Access-Control-Allow-Headers']);
  return newResponse;
}
