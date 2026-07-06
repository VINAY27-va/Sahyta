/**
 * SAHYTA — JWT Utilities
 * Uses `jose` library for Web Crypto API compatible JWT operations (HS256)
 */

import { SignJWT, jwtVerify } from 'jose';

/**
 * Encode a secret string to a CryptoKey for HS256
 * @param {string} secret
 * @returns {Promise<Uint8Array>}
 */
function getSecretKey(secret) {
  return new TextEncoder().encode(secret);
}

/**
 * Create a signed JWT access token
 * @param {object} payload - Token payload (user_id, access_level, etc.)
 * @param {string} secret - HS256 signing secret
 * @param {string} expiresIn - Expiration time (e.g. '24h')
 * @returns {Promise<string>}
 */
export async function createToken(payload, secret, expiresIn = '24h') {
  const key = getSecretKey(secret);
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .setIssuer('sahyta')
    .sign(key);
}

/**
 * Create a refresh token with longer expiry
 * @param {object} payload
 * @param {string} secret
 * @returns {Promise<string>}
 */
export async function createRefreshToken(payload, secret) {
  const key = getSecretKey(secret);
  return await new SignJWT({ ...payload, type: 'refresh' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .setIssuer('sahyta')
    .sign(key);
}

/**
 * Verify a JWT and return the payload
 * @param {string} token
 * @param {string} secret
 * @returns {Promise<object>} Decoded payload
 * @throws {Error} If verification fails
 */
export async function verifyToken(token, secret) {
  const key = getSecretKey(secret);
  const { payload } = await jwtVerify(token, key, {
    issuer: 'sahyta',
  });
  return payload;
}

/**
 * Hash a password using PBKDF2 with Web Crypto API
 * @param {string} password - Plain text password
 * @returns {Promise<string>} Format: base64(salt):base64(hash)
 */
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const encoder = new TextEncoder();

  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );

  const saltB64 = btoa(String.fromCharCode(...salt));
  const hashB64 = btoa(String.fromCharCode(...new Uint8Array(derivedBits)));

  return `${saltB64}:${hashB64}`;
}

/**
 * Verify a password against a stored hash
 * @param {string} password - Plain text password to verify
 * @param {string} storedHash - Format: base64(salt):base64(hash)
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, storedHash) {
  const [saltB64, expectedHashB64] = storedHash.split(':');
  const salt = Uint8Array.from(atob(saltB64), c => c.charCodeAt(0));
  const encoder = new TextEncoder();

  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    256
  );

  const computedHashB64 = btoa(String.fromCharCode(...new Uint8Array(derivedBits)));
  return computedHashB64 === expectedHashB64;
}
