/**
 * SAHYTA — Family Reconnect API (Phase 4)
 *
 * POST  /api/missing              report missing person (photo upload)
 * GET   /api/missing?name=&age=&gender=&area=
 * GET   /api/missing/:id
 * PATCH /api/missing/:id/close
 *
 * POST  /api/found               worker reports found person
 * GET   /api/found               public browse board
 * GET   /api/found/:tracking_id  track by ID
 * PATCH /api/found/:id/update-location
 * POST  /api/found/:id/match/:missing_id  Level 4 confirms match
 *
 * POST  /api/safe                "I am safe" broadcast
 * GET   /api/safe?phone=
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

function haversineKm(lat1, lon1, lat2, lon2) {
  const toR = d => d * Math.PI / 180;
  const dLat = toR(lat2-lat1), dLon = toR(lon2-lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toR(lat1))*Math.cos(toR(lat2))*Math.sin(dLon/2)**2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

// Generate ranked missing-person candidates for a found person
async function findMatchCandidates(env, found) {
  const { age_approx, gender, found_at_lat, found_at_lng } = found;
  const ageMin = (age_approx || 0) - 10;
  const ageMax = (age_approx || 150) + 10;
  const { results: candidates } = await env.DB.prepare(`
    SELECT * FROM missing_persons
    WHERE status='MISSING'
      AND (gender=? OR gender='UNKNOWN' OR ?='UNKNOWN')
      AND (age_approx IS NULL OR (age_approx BETWEEN ? AND ?))
    ORDER BY created_at DESC LIMIT 20
  `).bind(gender || 'UNKNOWN', gender || 'UNKNOWN', ageMin, ageMax).all();

  return (candidates || []).map(c => {
    let score = 0;
    if (c.gender === gender) score += 30;
    if (c.age_approx && age_approx && Math.abs(c.age_approx - age_approx) <= 5) score += 20;
    if (c.last_seen_lat && found_at_lat) {
      const dist = haversineKm(c.last_seen_lat, c.last_seen_lng, found_at_lat, found_at_lng);
      if (dist < 5) score += 30;
      else if (dist < 20) score += 15;
    }
    return { ...c, match_score: score };
  }).filter(c => c.match_score > 0).sort((a,b) => b.match_score - a.match_score);
}

export async function handleFamily(request, env, pathname) {
  const method = request.method;
  const url = new URL(request.url);
  const { user, response: authErr } = await authenticate(request, env);

  // POST /api/found/:id/match/:missing_id
  const matchRoute = pathname.match(/^\/api\/found\/([^/]+)\/match\/([^/]+)$/);
  if (matchRoute && method === 'POST') {
    if (authErr) return authErr;
    const deny = requirePermission(user, 'CONFIRM_MATCH');
    if (deny) return deny;
    const [, foundId, missingId] = matchRoute;
    const found = await env.DB.prepare('SELECT * FROM found_persons WHERE found_id=?').bind(foundId).first();
    const missing = await env.DB.prepare('SELECT * FROM missing_persons WHERE missing_id=?').bind(missingId).first();
    if (!found || !missing) return error('Found or missing record not found.', 404);

    await env.DB.prepare('UPDATE found_persons SET matched_missing_id=?, status="REUNITED" WHERE found_id=?').bind(missingId, foundId).run();
    await env.DB.prepare('UPDATE missing_persons SET status="FOUND", found_person_id=? WHERE missing_id=?').bind(foundId, missingId).run();

    // In production: send SMS + push to missing.contact_phone
    const msg = `Your family member ${found.name || 'a person matching your description'} was found at ${found.destination_name || 'a safe location'} by SAHYTA responders. Tracking ID: ${found.tracking_id}`;
    console.log(`[FAMILY NOTIFY] To: ${missing.contact_phone} | ${msg}`);

    return success({
      matched: true,
      found_id: foundId,
      missing_id: missingId,
      tracking_id: found.tracking_id,
      notification_sent: !!missing.contact_phone,
    });
  }

  // PATCH /api/found/:id/update-location
  const foundLocMatch = pathname.match(/^\/api\/found\/([^/]+)\/update-location$/);
  if (foundLocMatch && method === 'PATCH') {
    if (authErr) return authErr;
    const foundId = foundLocMatch[1];
    const { destination_type, destination_id, destination_name } = await request.json();
    await env.DB.prepare('UPDATE found_persons SET destination_type=?, destination_id=?, destination_name=? WHERE found_id=?').bind(destination_type||null, destination_id||null, destination_name||null, foundId).run();
    return success({ found_id: foundId, updated: true });
  }

  // GET /api/found/:tracking_id (track by ID — public)
  const trackingMatch = pathname.match(/^\/api\/found\/([^/]+)$/);
  if (trackingMatch && method === 'GET') {
    const tid = trackingMatch[1];
    // Try tracking_id first, then found_id
    let found = await env.DB.prepare('SELECT * FROM found_persons WHERE tracking_id=?').bind(tid).first();
    if (!found) found = await env.DB.prepare('SELECT * FROM found_persons WHERE found_id=?').bind(tid).first();
    if (!found) return error('Person not found with this tracking ID.', 404);
    return success(found);
  }

  // GET/POST /api/found
  if (pathname === '/api/found') {
    if (method === 'GET') {
      const condition = url.searchParams.get('condition');
      const status = url.searchParams.get('status') || 'FOUND';
      const limit = parseInt(url.searchParams.get('limit') || '50');
      let q = 'SELECT * FROM found_persons WHERE 1=1';
      const p = [];
      if (condition) { q += ' AND condition=?'; p.push(condition); }
      if (status) { q += ' AND status=?'; p.push(status); }
      q += ' ORDER BY created_at DESC LIMIT ?';
      p.push(limit);
      const { results } = await env.DB.prepare(q).bind(...p).all();
      return success(results||[]);
    }

    if (method === 'POST') {
      if (authErr) return authErr;
      const deny = requirePermission(user, 'REPORT_FOUND_PERSON');
      if (deny) return deny;

      let photo_url = null;
      let body = {};
      const contentType = request.headers.get('content-type') || '';
      if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        body = Object.fromEntries(form.entries());
        const file = form.get('photo');
        if (file && env.BUCKET) {
          const key = `found/${generateId()}.jpg`;
          await env.BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
          photo_url = `/media/${key}`;
        }
      } else {
        body = await request.json();
        photo_url = body.photo_url || null;
      }

      const { name, age_approx, gender, description, condition, found_at_lat, found_at_lng, destination_type, destination_id, destination_name, patient_id } = body;
      if (!found_at_lat || !found_at_lng) return error('found_at_lat and found_at_lng required.', 400);

      const id = generateId();
      const seqRow = await env.DB.prepare('SELECT COUNT(*) as cnt FROM found_persons').first();
      const seq = String((seqRow?.cnt || 0) + 1).padStart(5, '0');
      const now = new Date();
      const year = now.getFullYear();
      const tracking_id = `SAHYTA-FOUND-${year}-${seq}`;

      await env.DB.prepare(`
        INSERT INTO found_persons(found_id,tracking_id,reported_by,name,age_approx,gender,photo_url,description,condition,found_at_lat,found_at_lng,destination_type,destination_id,destination_name,worker_id,patient_id)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).bind(id, tracking_id, user.user_id, name||null, age_approx||null, gender||'UNKNOWN', photo_url, description||null, condition||'HEALTHY', parseFloat(found_at_lat), parseFloat(found_at_lng), destination_type||null, destination_id||null, destination_name||null, user.user_id, patient_id||null).run();

      // Auto find match candidates
      const candidates = await findMatchCandidates(env, {
        age_approx: age_approx ? parseInt(age_approx) : null,
        gender: gender || 'UNKNOWN',
        found_at_lat: parseFloat(found_at_lat),
        found_at_lng: parseFloat(found_at_lng),
      });

      return success({ found_id: id, tracking_id, match_candidates: candidates.slice(0, 5) }, 201);
    }
  }

  // PATCH /api/missing/:id/close
  const missingCloseMatch = pathname.match(/^\/api\/missing\/([^/]+)\/close$/);
  if (missingCloseMatch && method === 'PATCH') {
    if (authErr) return authErr;
    const id = missingCloseMatch[1];
    await env.DB.prepare("UPDATE missing_persons SET status='CLOSED' WHERE missing_id=?").bind(id).run();
    return success({ missing_id: id, status: 'CLOSED' });
  }

  // GET /api/missing/:id
  const missingIdMatch = pathname.match(/^\/api\/missing\/([^/]+)$/);
  if (missingIdMatch && method === 'GET') {
    const id = missingIdMatch[1];
    const person = await env.DB.prepare('SELECT * FROM missing_persons WHERE missing_id=?').bind(id).first();
    if (!person) return error('Missing person report not found.', 404);
    return success(person);
  }

  // GET/POST /api/missing
  if (pathname === '/api/missing') {
    if (method === 'GET') {
      const name = url.searchParams.get('name');
      const age = url.searchParams.get('age');
      const gender = url.searchParams.get('gender');
      const status = url.searchParams.get('status') || 'MISSING';
      let q = 'SELECT * FROM missing_persons WHERE 1=1';
      const p = [];
      if (status) { q += ' AND status=?'; p.push(status); }
      if (name) { q += ' AND name LIKE ?'; p.push(`%${name}%`); }
      if (age) { q += ' AND ABS(COALESCE(age_approx,0)-?) <= 10'; p.push(parseInt(age)); }
      if (gender) { q += ' AND gender=?'; p.push(gender); }
      q += ' ORDER BY created_at DESC LIMIT 100';
      const { results } = await env.DB.prepare(q).bind(...p).all();
      return success(results||[]);
    }

    if (method === 'POST') {
      let photo_url = null;
      let body = {};
      const contentType = request.headers.get('content-type') || '';
      if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        body = Object.fromEntries(form.entries());
        const file = form.get('photo');
        if (file && env.BUCKET) {
          const key = `missing/${generateId()}.jpg`;
          await env.BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
          photo_url = `/media/${key}`;
        }
      } else {
        body = await request.json();
        photo_url = body.photo_url || null;
      }
      const { name, age_approx, gender, last_seen_location, last_seen_lat, last_seen_lng, last_seen_at, description, contact_phone } = body;
      if (!name) return error('name is required.', 400);
      const id = generateId();
      const reporter = authErr ? null : user?.user_id;
      await env.DB.prepare(`
        INSERT INTO missing_persons(missing_id,reported_by,name,age_approx,gender,photo_url,last_seen_location,last_seen_lat,last_seen_lng,last_seen_at,description,contact_phone)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
      `).bind(id, reporter, name, age_approx||null, gender||'UNKNOWN', photo_url, last_seen_location||null, last_seen_lat||null, last_seen_lng||null, last_seen_at||null, description||null, contact_phone||null).run();
      return success({ missing_id: id, name }, 201);
    }
  }

  // POST /api/safe
  if (pathname === '/api/safe' && method === 'POST') {
    const body = await request.json();
    const { name, phone, message, lat, lng, notified_contacts } = body;
    const id = generateId();
    const userId = authErr ? null : user?.user_id;
    await env.DB.prepare('INSERT INTO safe_status(status_id,user_id,phone,name,message,lat,lng,notified_contacts) VALUES(?,?,?,?,?,?,?,?)')
      .bind(id, userId, phone||null, name||null, message||null, lat||null, lng||null, notified_contacts ? JSON.stringify(notified_contacts) : null).run();
    return success({ status_id: id, message: 'Safe status broadcast recorded.' }, 201);
  }

  // GET /api/safe?phone=
  if (pathname === '/api/safe' && method === 'GET') {
    const phone = url.searchParams.get('phone');
    const userId = url.searchParams.get('user_id');
    let q = 'SELECT * FROM safe_status WHERE 1=1';
    const p = [];
    if (phone) { q += ' AND phone=?'; p.push(phone); }
    if (userId) { q += ' AND user_id=?'; p.push(userId); }
    q += ' ORDER BY created_at DESC LIMIT 5';
    const { results } = await env.DB.prepare(q).bind(...p).all();
    return success(results||[]);
  }

  return error('Endpoint not found.', 404);
}
