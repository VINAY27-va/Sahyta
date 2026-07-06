/**
 * SAHYTA — Rate Limiting Middleware
 * Uses Cloudflare KV for distributed rate limit counters
 * - 100 req/min for unauthenticated users (by IP)
 * - 500 req/min for authenticated users (by user_id)
 * - SOS endpoint is exempt
 */

import { error } from '../utils/response.js';

/**
 * Check rate limit for a request
 * @param {Request} request
 * @param {object} env - Must have RATE_LIMIT KV binding
 * @param {object|null} user - Authenticated user (null if unauthenticated)
 * @param {string} pathname - Request path
 * @returns {Promise<Response|null>} 429 response if exceeded, null if OK
 */
export async function checkRateLimit(request, env, user, pathname) {
  // SOS endpoint is exempt from rate limiting
  if (pathname === '/api/sos' && request.method === 'POST') {
    return null;
  }

  // If KV is not bound (e.g. local dev without KV), skip rate limiting
  if (!env.RATE_LIMIT) {
    return null;
  }

  const ip = request.headers.get('CF-Connecting-IP') ||
             request.headers.get('X-Forwarded-For') ||
             'unknown';

  // Use user_id for authenticated, IP for anonymous
  const identifier = user ? `user:${user.user_id}` : `ip:${ip}`;
  const limit = user ? 500 : 100;

  // Create a time bucket key (1-minute windows)
  const minuteBucket = Math.floor(Date.now() / 60000);
  const key = `rl:${identifier}:${minuteBucket}`;

  try {
    const current = parseInt(await env.RATE_LIMIT.get(key)) || 0;

    if (current >= limit) {
      return error(
        `Rate limit exceeded. Max ${limit} requests per minute.`,
        429
      );
    }

    // Increment counter with 120s TTL (auto-cleanup after 2 min windows)
    await env.RATE_LIMIT.put(key, String(current + 1), {
      expirationTtl: 120,
    });
  } catch (err) {
    // If KV fails, don't block the request — fail open
    console.error('Rate limit KV error:', err);
  }

  return null;
}
