/**
 * SAHYTA — Disaster Prediction Events API (Phase 6)
 *
 * GET  /api/predictions?bbox=&type=&severity=&source=
 * GET  /api/predictions/:id
 * POST /api/predictions/fetch   (Level 1-2 manual trigger)
 * POST /api/predictions          (Level 1-2 manual create)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requireLevel } from '../middleware/auth.js';

const PREP_CHECKLISTS = {
  FLOOD: [
    'Move to higher ground immediately',
    'Store 3 days of drinking water in sealed containers',
    'Charge all mobile devices and power banks',
    'Know the nearest relief camp location',
    'Keep important documents in a waterproof bag',
    'Turn off electrical mains if water enters home',
    'Do not walk through moving floodwater',
    'Alert elderly neighbours and help them evacuate'
  ],
  EARTHQUAKE: [
    'Drop, Cover, and Hold On during shaking',
    'Stay away from windows and exterior walls',
    'Know your exit routes before disaster',
    'Keep a 72-hour emergency kit ready',
    'After shaking: check for gas leaks before lighting anything',
    'Do not use elevators after an earthquake',
    'Stay away from damaged buildings',
    'Check on neighbours, especially elderly and disabled'
  ],
  CYCLONE: [
    'Stay indoors and away from windows',
    'Store water and food for at least 3 days',
    'Secure loose outdoor objects',
    'Know your evacuation route and shelter location',
    'Keep a battery-powered radio for updates',
    'Keep mobile charged and save emergency numbers',
    'Do not go outside during the eye of the storm',
    'After storm: beware of downed power lines and flooding'
  ],
  HEATWAVE: [
    'Stay indoors during peak afternoon hours (11am–4pm)',
    'Drink water regularly even if not thirsty',
    'Wear light, loose, light-coloured clothing',
    'Never leave children or elderly alone in vehicles',
    'Use ORS (Oral Rehydration Salt) if feeling weak',
    'Check on elderly neighbours',
    'Avoid strenuous outdoor activities',
    'Apply wet cloth to pulse points if overheated'
  ],
  LANDSLIDE: [
    'Stay alert for sounds of cracking trees or rumbling',
    'Evacuate immediately if you are near slopes',
    'Move to higher, stable ground away from slide path',
    'Stay away from the slide area — secondary slides possible',
    'Do not cross streams or bridges near slide areas',
    'Contact authorities to report blocked roads or missing persons',
    'Do not return home until official clearance'
  ],
  TSUNAMI: [
    'If you feel a strong earthquake near coast: go inland immediately',
    'Do not wait for official warning — move to high ground',
    'A receding ocean is a tsunami warning sign — run',
    'Go to at least 30 metres elevation or 3km inland',
    'Do not go to shore to watch the waves',
    'Stay away from coast until authorities declare all-clear',
    'Tsunamis come in waves — the first may not be the largest'
  ],
  FIRE: [
    'Get low and go — crawl below smoke',
    'Feel doors before opening — if hot, use another exit',
    'Close doors between you and fire to slow its spread',
    'Never use elevator during fire',
    'Once outside, stay outside — do not go back for belongings',
    'Call fire services immediately: 101',
    'Help mobility-impaired persons to exits if safe to do so',
    'Meet at pre-agreed assembly point'
  ],
  OTHER: [
    'Stay calm and await official instructions',
    'Keep mobile charged',
    'Know your nearest safe shelter',
    'Stay informed via NDMA and local authorities',
    'Help vulnerable neighbours evacuate if safe'
  ]
};

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toR = d => d * Math.PI / 180;
  const dLat = toR(lat2 - lat1), dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toR(lat1))*Math.cos(toR(lat2))*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

export async function handlePredictions(request, env, pathname) {
  const method = request.method;
  const url = new URL(request.url);

  // ── POST /api/predictions/fetch (manual trigger) ─────────────────────
  if (pathname === '/api/predictions/fetch' && method === 'POST') {
    const { user, response: authErr } = await authenticate(request, env);
    if (authErr) return authErr;
    const levelErr = requireLevel(user, 2);
    if (levelErr) return levelErr;

    // Delegate to cron logic
    const { runAllFetchers } = await import('./cron.js');
    const result = await runAllFetchers(env);
    return success({ triggered: true, ...result });
  }

  // ── GET /api/predictions ─────────────────────────────────────────────
  if (pathname === '/api/predictions' && method === 'GET') {
    const bbox    = url.searchParams.get('bbox');
    const type    = url.searchParams.get('type');
    const severity = url.searchParams.get('severity');
    const source  = url.searchParams.get('source');

    let q = 'SELECT * FROM prediction_events WHERE 1=1';
    const p = [];

    if (type)     { q += ' AND event_type = ?'; p.push(type.toUpperCase()); }
    if (severity) { q += ' AND severity = ?';   p.push(severity.toUpperCase()); }
    if (source)   { q += ' AND source = ?';     p.push(source.toUpperCase()); }

    // Only show still-valid events (valid_until is null or in the future)
    q += " AND (valid_until IS NULL OR valid_until > datetime('now'))";

    if (bbox) {
      const [minLat, minLng, maxLat, maxLng] = bbox.split(',').map(Number);
      q += ' AND center_lat BETWEEN ? AND ? AND center_lng BETWEEN ? AND ?';
      p.push(minLat, maxLat, minLng, maxLng);
    }

    q += ' ORDER BY CASE severity WHEN "EXTREME" THEN 1 WHEN "WARNING" THEN 2 WHEN "ADVISORY" THEN 3 ELSE 4 END, created_at DESC LIMIT 50';

    const { results } = await env.DB.prepare(q).bind(...p).all();
    return success((results || []).map(r => ({
      ...r,
      prep_checklist: JSON.parse(r.prep_checklist || '[]'),
      affected_area: r.affected_area ? JSON.parse(r.affected_area) : null
    })));
  }

  // ── GET /api/predictions/:id ─────────────────────────────────────────
  const single = pathname.match(/^\/api\/predictions\/([^/]+)$/);
  if (single && method === 'GET') {
    const id = single[1];
    const event = await env.DB.prepare('SELECT * FROM prediction_events WHERE event_id = ?').bind(id).first();
    if (!event) return error('Prediction event not found.', 404);
    return success({
      ...event,
      prep_checklist: JSON.parse(event.prep_checklist || '[]'),
      affected_area: event.affected_area ? JSON.parse(event.affected_area) : null
    });
  }

  // ── POST /api/predictions (manual create for Level 1-2) ──────────────
  if (pathname === '/api/predictions' && method === 'POST') {
    const { user, response: authErr } = await authenticate(request, env);
    if (authErr) return authErr;
    const levelErr = requireLevel(user, 2);
    if (levelErr) return levelErr;

    const { source = 'MANUAL', event_type, severity = 'WATCH', center_lat, center_lng,
            radius_km = 50, description, source_url, valid_from, valid_until, affected_area } = await request.json();

    if (!event_type || center_lat == null || center_lng == null) {
      return error('event_type, center_lat, center_lng are required.', 400);
    }

    const checklist = PREP_CHECKLISTS[event_type] || PREP_CHECKLISTS.OTHER;
    const id = generateId();

    await env.DB.prepare(`
      INSERT INTO prediction_events
        (event_id, source, event_type, severity, center_lat, center_lng, radius_km,
         description, source_url, valid_from, valid_until, prep_checklist, affected_area)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id, source, event_type, severity, center_lat, center_lng, radius_km,
      description || null, source_url || null,
      valid_from || new Date().toISOString(),
      valid_until || null,
      JSON.stringify(checklist),
      affected_area ? JSON.stringify(affected_area) : null
    ).run();

    return success({ event_id: id, event_type, severity }, 201);
  }

  return error('Endpoint not found.', 404);
}
