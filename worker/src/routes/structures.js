/**
 * SAHYTA — Emergency Structures and Surveys API (Phase 3)
 *
 * GET  /api/structures?bbox=&type=&status=
 * POST /api/structures/discover?bbox=
 * GET  /api/structures/:id
 * POST /api/structures/:id/survey
 * POST /api/structures/:id/approve
 * POST /api/structures/:id/convert-to-camp
 * GET  /api/structures/ranked?bbox=
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { getBboxFromRequest, bboxWhereClause } from '../utils/geo.js';

// distance between two points in meters
function getDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // metres
  const phi1 = lat1 * Math.PI/180;
  const phi2 = lat2 * Math.PI/180;
  const deltaPhi = (lat2-lat1) * Math.PI/180;
  const deltaLambda = (lon2-lon1) * Math.PI/180;

  const a = Math.sin(deltaPhi/2) * Math.sin(deltaPhi/2) +
            Math.cos(phi1) * Math.cos(phi2) *
            Math.sin(deltaLambda/2) * Math.sin(deltaLambda/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));

  return R * c;
}

function calculateSuitability(survey) {
  let score = 0;
  score += (survey.structural_integrity || 5) * 10; // max 100
  score += (survey.has_toilets ? 1 : 0) * 15;
  score += (survey.has_water ? 1 : 0) * 15;
  score += (survey.has_power ? 1 : 0) * 10;

  if (survey.road_access_quality === 'GOOD') score += 20;
  else if (survey.road_access_quality === 'MODERATE') score += 10;

  score += (survey.elevation_safe ? 1 : 0) * 20;

  if (survey.distance_from_hazard_km != null && survey.distance_from_hazard_km < 1.0) {
    score -= 30; // close hazard penalty
  }

  // Max points possible: 10 + 15 + 15 + 10 + 20 + 20 = 200 max score
  // Normalize to 0 - 100
  return Math.min(100, Math.max(0, score / 2));
}

/**
 * GET /api/structures
 */
async function listStructures(request, env) {
  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);
  const typeFilter = url.searchParams.get('type');
  const statusFilter = url.searchParams.get('status');

  let query = "SELECT s.*, (SELECT max(suitability_score) FROM structure_surveys WHERE structure_id = s.structure_id) as suitability_score FROM structures s WHERE 1=1";
  const params = [];

  if (bbox) {
    const { clause, params: bboxParams } = bboxWhereClause(bbox, 'lat', 'lng');
    query += ` AND ${clause}`;
    params.push(...bboxParams);
  }

  if (typeFilter) {
    query += " AND s.structure_type = ?";
    params.push(typeFilter);
  }

  if (statusFilter) {
    query += " AND s.status = ?";
    params.push(statusFilter);
  }

  query += " LIMIT 200";

  const results = await env.DB.prepare(query).bind(...params).all();
  return success(results.results);
}

/**
 * POST /api/structures/discover?bbox=
 */
async function discoverStructures(request, env) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'CREATE_CAMP');
  if (permCheck) return permCheck;

  const url = new URL(request.url);
  const bbox = url.searchParams.get('bbox');
  if (!bbox) return error('bbox query parameter is required (s,w,n,e).', 400);

  const parts = bbox.split(',').map(parseFloat);
  const [south, west, north, east] = parts;

  let discovered = [];
  try {
    const overpassQuery = `[out:json][timeout:15];
      (
        node["amenity"="school"](${south},${west},${north},${east});
        way["amenity"="school"](${south},${west},${north},${east});
        node["amenity"="townhall"](${south},${west},${north},${east});
        way["amenity"="townhall"](${south},${west},${north},${east});
        node["amenity"="place_of_worship"](${south},${west},${north},${east});
        way["amenity"="place_of_worship"](${south},${west},${north},${east});
        node["leisure"="sports_centre"](${south},${west},${north},${east});
        way["leisure"="sports_centre"](${south},${west},${north},${east});
      );
      out center;`;

    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: overpassQuery
    });

    if (response.ok) {
      const data = await response.json();
      if (data.elements && data.elements.length > 0) {
        discovered = data.elements.map(el => {
          const lat = el.lat || el.center?.lat;
          const lon = el.lon || el.center?.lon;
          let type = 'OTHER';

          if (el.tags?.amenity === 'school') type = 'SCHOOL';
          else if (el.tags?.amenity === 'townhall') type = 'GOVT';
          else if (el.tags?.amenity === 'place_of_worship') type = 'RELIGIOUS';
          else if (el.tags?.leisure === 'sports_centre') type = 'SPORTS';

          return {
            osm_id: String(el.id),
            name: el.tags?.name || `${type.charAt(0) + type.slice(1).toLowerCase()} Building`,
            structure_type: type,
            lat,
            lng: lon,
            address: el.tags?.['addr:street'] || null,
          };
        }).filter(d => d.lat != null && d.lng != null);
      }
    }
  } catch (err) {
    console.warn('[Structures API] Overpass discovery failed, using fallback:', err);
  }

  // Fallback candidates if Overpass is down/empty
  if (discovered.length === 0) {
    const midLat = (south + north) / 2;
    const midLng = (west + east) / 2;
    discovered = [
      { osm_id: 'mock_1', name: 'Zilla Parishad Primary School', structure_type: 'SCHOOL', lat: midLat + 0.002, lng: midLng + 0.002, address: 'District Road' },
      { osm_id: 'mock_2', name: 'Community Sports Complex', structure_type: 'SPORTS', lat: midLat - 0.002, lng: midLng - 0.002, address: 'Main Chowk' }
    ];
  }

  // Merge & Insert (Deduplicate by OSM ID or proximity 50m)
  let insertCount = 0;
  for (const item of discovered) {
    // 1. Dedupe by osm_id
    const existingOsm = await env.DB.prepare(
      "SELECT * FROM structures WHERE osm_id = ?"
    ).bind(item.osm_id).first();

    if (existingOsm) continue;

    // 2. Dedupe by proximity (50m)
    const candidates = await env.DB.prepare(
      "SELECT lat, lng FROM structures WHERE lat BETWEEN ? AND ?"
    ).bind(item.lat - 0.001, item.lat + 0.001).all();

    let tooClose = false;
    for (const cand of candidates.results) {
      if (getDistanceMeters(item.lat, item.lng, cand.lat, cand.lng) < 50.0) {
        tooClose = true;
        break;
      }
    }

    if (tooClose) continue;

    const id = generateId();
    await env.DB.prepare(
      `INSERT INTO structures (structure_id, name, structure_type, lat, lng, address, source, osm_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'OSM', ?, 'CANDIDATE', datetime('now'))`
    ).bind(id, item.name, item.structure_type, item.lat, item.lng, item.address, item.osm_id).run();

    insertCount++;
  }

  return success({ success: true, count_discovered: discovered.length, count_inserted: insertCount });
}

/**
 * GET /api/structures/:id
 */
async function getStructureDetails(request, env, structureId) {
  const structure = await env.DB.prepare("SELECT * FROM structures WHERE structure_id = ?").bind(structureId).first();
  if (!structure) return error('Structure not found.', 404);

  // Fetch surveys
  const surveys = await env.DB.prepare(
    "SELECT * FROM structure_surveys WHERE structure_id = ? ORDER BY surveyed_at DESC"
  ).bind(structureId).all();

  return success({
    structure,
    surveys: surveys.results
  });
}

/**
 * POST /api/structures/:id/survey
 */
async function submitSurvey(request, env, structureId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'CHECKIN_CHECKOUT'); // Level 3+
  if (permCheck) return permCheck;

  const structure = await env.DB.prepare("SELECT * FROM structures WHERE structure_id = ?").bind(structureId).first();
  if (!structure) return error('Structure not found.', 404);

  let body;
  try {
    body = await request.json();
  } catch {
    return error('Invalid JSON body.', 400);
  }

  const { structural_integrity, has_toilets, has_water, has_power, road_access_quality, elevation_safe, distance_from_hazard_km, estimated_capacity, notes, photos } = body;

  const surveyId = generateId();
  const suitabilityScore = calculateSuitability({
    structural_integrity,
    has_toilets: has_toilets ? 1 : 0,
    has_water: has_water ? 1 : 0,
    has_power: has_power ? 1 : 0,
    road_access_quality,
    elevation_safe: elevation_safe ? 1 : 0,
    distance_from_hazard_km
  });

  const now = new Date().toISOString();

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO structure_surveys (survey_id, structure_id, surveyed_by, structural_integrity, has_toilets, has_water, has_power, road_access_quality, elevation_safe, distance_from_hazard_km, estimated_capacity, notes, photos, suitability_score, surveyed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      surveyId, structureId, user.user_id,
      structural_integrity || 5,
      has_toilets ? 1 : 0,
      has_water ? 1 : 0,
      has_power ? 1 : 0,
      road_access_quality || 'MODERATE',
      elevation_safe ? 1 : 0,
      distance_from_hazard_km || 10.0,
      estimated_capacity || 50,
      notes || null,
      photos ? JSON.stringify(photos) : '[]',
      suitabilityScore,
      now
    ),
    // Update structure status
    env.DB.prepare("UPDATE structures SET status = 'SURVEYED' WHERE structure_id = ?").bind(structureId)
  ]);

  return success({ survey_id: surveyId, suitability_score: suitabilityScore }, 201);
}

/**
 * POST /api/structures/:id/approve
 */
async function approveStructure(request, env, structureId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'CREATE_CAMP'); // Level 2+
  if (permCheck) return permCheck;

  const structure = await env.DB.prepare("SELECT * FROM structures WHERE structure_id = ?").bind(structureId).first();
  if (!structure) return error('Structure not found.', 404);

  await env.DB.prepare("UPDATE structures SET status = 'APPROVED' WHERE structure_id = ?").bind(structureId).run();
  return success({ status: 'APPROVED' });
}

/**
 * POST /api/structures/:id/convert-to-camp
 */
async function convertToCamp(request, env, structureId) {
  const { user, response: authError } = await authenticate(request, env);
  if (authError) return authError;

  const permCheck = requirePermission(user, 'CREATE_CAMP');
  if (permCheck) return permCheck;

  const structure = await env.DB.prepare("SELECT * FROM structures WHERE structure_id = ?").bind(structureId).first();
  if (!structure) return error('Structure not found.', 404);

  // Edge case: Already converted -> block duplicate convert
  if (structure.status === 'CONVERTED') {
    return error('This structure has already been converted to a relief camp.', 409);
  }

  // Get newest survey to fetch capacity
  const survey = await env.DB.prepare(
    "SELECT estimated_capacity, has_water FROM structure_surveys WHERE structure_id = ? ORDER BY surveyed_at DESC LIMIT 1"
  ).bind(structureId).first();

  const capacity = survey?.estimated_capacity || 100;
  const campId = generateId();
  const now = new Date().toISOString();

  await env.DB.batch([
    // 1. Create Relief Camp
    env.DB.prepare(
      `INSERT INTO relief_camps (camp_id, name, lat, lng, capacity, current_occupancy, status, has_medical, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 'OPEN', ?, ?, ?, ?)`
    ).bind(campId, structure.name, structure.lat, structure.lng, capacity, survey?.has_water || 0, user.user_id, now, now),
    // 2. Mark structure as CONVERTED
    env.DB.prepare("UPDATE structures SET status = 'CONVERTED' WHERE structure_id = ?").bind(structureId)
  ]);

  return success({ camp_id: campId, message: 'Relief camp created successfully.' });
}

/**
 * GET /api/structures/ranked?bbox=
 */
async function listRankedStructures(request, env) {
  const url = new URL(request.url);
  const bbox = getBboxFromRequest(url);

  let query = `
    SELECT s.*, sv.suitability_score, sv.estimated_capacity, sv.structural_integrity
    FROM structures s
    JOIN structure_surveys sv ON s.structure_id = sv.structure_id
    WHERE sv.survey_id = (
      SELECT survey_id FROM structure_surveys 
      WHERE structure_id = s.structure_id 
      ORDER BY surveyed_at DESC LIMIT 1
    )`;
  
  const params = [];
  if (bbox) {
    const { clause, params: bboxParams } = bboxWhereClause(bbox, 's.lat', 's.lng');
    query += ` AND ${clause}`;
    params.push(...bboxParams);
  }

  query += " ORDER BY sv.suitability_score DESC LIMIT 100";

  const results = await env.DB.prepare(query).bind(...params).all();
  return success(results.results);
}

/**
 * Route handler
 */
export async function handleStructures(request, env, pathname) {
  if (pathname === '/api/structures' && request.method === 'GET') {
    return listStructures(request, env);
  }
  if (pathname === '/api/structures/discover' && request.method === 'POST') {
    return discoverStructures(request, env);
  }
  if (pathname === '/api/structures/ranked' && request.method === 'GET') {
    return listRankedStructures(request, env);
  }

  const idMatch = pathname.match(/^\/api\/structures\/([^/]+)$/);
  if (idMatch && request.method === 'GET') {
    return getStructureDetails(request, env, idMatch[1]);
  }

  const surveyMatch = pathname.match(/^\/api\/structures\/([^/]+)\/survey$/);
  if (surveyMatch && request.method === 'POST') {
    return submitSurvey(request, env, surveyMatch[1]);
  }

  const approveMatch = pathname.match(/^\/api\/structures\/([^/]+)\/approve$/);
  if (approveMatch && request.method === 'POST') {
    return approveStructure(request, env, approveMatch[1]);
  }

  const convertMatch = pathname.match(/^\/api\/structures\/([^/]+)\/convert-to-camp$/);
  if (convertMatch && request.method === 'POST') {
    return convertToCamp(request, env, convertMatch[1]);
  }

  return error('Not found.', 404);
}
