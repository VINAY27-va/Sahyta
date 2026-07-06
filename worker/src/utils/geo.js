/**
 * SAHYTA — Geo Utilities
 * Bounding box parsing, haversine distance, coordinate helpers
 */

const EARTH_RADIUS_KM = 6371;

/**
 * Parse bbox from query string: "minLat,minLng,maxLat,maxLng"
 * @param {string} bboxStr
 * @returns {{ minLat: number, minLng: number, maxLat: number, maxLng: number } | null}
 */
export function parseBbox(bboxStr) {
  if (!bboxStr) return null;
  const parts = bboxStr.split(',').map(Number);
  if (parts.length !== 4 || parts.some(isNaN)) return null;
  const [minLat, minLng, maxLat, maxLng] = parts;
  return { minLat, minLng, maxLat, maxLng };
}

/**
 * Generate a bounding box from a center point and radius
 * @param {number} lat - Center latitude
 * @param {number} lng - Center longitude
 * @param {number} radiusKm - Radius in kilometers
 * @returns {{ minLat: number, minLng: number, maxLat: number, maxLng: number }}
 */
export function bboxFromCenter(lat, lng, radiusKm) {
  const latDelta = radiusKm / 111.32;
  const lngDelta = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));

  return {
    minLat: lat - latDelta,
    minLng: lng - lngDelta,
    maxLat: lat + latDelta,
    maxLng: lng + lngDelta,
  };
}

/**
 * Haversine distance between two coordinates
 * @param {number} lat1
 * @param {number} lng1
 * @param {number} lat2
 * @param {number} lng2
 * @returns {number} Distance in km
 */
export function haversineDistance(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * Check if a point is inside a bounding box
 * @param {number} lat
 * @param {number} lng
 * @param {{ minLat: number, minLng: number, maxLat: number, maxLng: number }} bbox
 * @returns {boolean}
 */
export function isPointInBbox(lat, lng, bbox) {
  return (
    lat >= bbox.minLat &&
    lat <= bbox.maxLat &&
    lng >= bbox.minLng &&
    lng <= bbox.maxLng
  );
}

/**
 * Get bbox from request URL params. Falls back to center + default radius.
 * @param {URL} url - Request URL
 * @param {number} defaultLat - Default center latitude (India center)
 * @param {number} defaultLng - Default center longitude
 * @param {number} defaultRadiusKm - Default radius
 * @returns {{ minLat: number, minLng: number, maxLat: number, maxLng: number }}
 */
export function getBboxFromRequest(url, defaultLat = 20.5937, defaultLng = 78.9629, defaultRadiusKm = 50) {
  const bboxStr = url.searchParams.get('bbox');
  const parsed = parseBbox(bboxStr);
  if (parsed) return parsed;

  // Fallback: use lat/lng params or India center with default radius
  const lat = parseFloat(url.searchParams.get('lat')) || defaultLat;
  const lng = parseFloat(url.searchParams.get('lng')) || defaultLng;
  const radius = parseFloat(url.searchParams.get('radius')) || defaultRadiusKm;

  return bboxFromCenter(lat, lng, radius);
}

/**
 * Build SQL WHERE clause for bounding box filtering
 * @param {{ minLat: number, minLng: number, maxLat: number, maxLng: number }} bbox
 * @param {string} latCol - Column name for latitude
 * @param {string} lngCol - Column name for longitude
 * @returns {{ clause: string, params: number[] }}
 */
export function bboxWhereClause(bbox, latCol = 'lat', lngCol = 'lng') {
  return {
    clause: `${latCol} BETWEEN ? AND ? AND ${lngCol} BETWEEN ? AND ?`,
    params: [bbox.minLat, bbox.maxLat, bbox.minLng, bbox.maxLng],
  };
}
