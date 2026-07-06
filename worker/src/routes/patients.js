/**
 * SAHYTA — Patients & Human-Scored Injury Assessment API (Phase 4)
 *
 * CRITICAL: Injury severity_score (1-10) MUST be set by a human
 * medical professional. AI only provides ai_hint (non-binding checklist).
 *
 * POST  /api/patients                    register found person
 * GET   /api/patients/:id
 * PATCH /api/patients/:id/location
 * PATCH /api/patients/:id/status
 *
 * POST  /api/assessments                 worker submits photo + observations
 * GET   /api/assessments/pending         medical pro queue
 * GET   /api/assessments/:id
 * PATCH /api/assessments/:id/score       medical pro assigns 1-10 (HUMAN ONLY)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

// Non-binding first-aid checklist generator based on observations text
function generateAiHint(observations) {
  if (!observations) return null;
  const obs = observations.toLowerCase();
  const hints = [];
  if (obs.includes('bleed') || obs.includes('blood'))
    hints.push('Apply direct pressure to wound. Do not remove embedded objects.');
  if (obs.includes('unconscious') || obs.includes('unresponsive'))
    hints.push('Check for breathing. Place in recovery position if breathing. Do not move if spinal injury suspected.');
  if (obs.includes('breathing') || obs.includes('breath'))
    hints.push('Clear airway. Loosen tight clothing. Monitor respiratory rate.');
  if (obs.includes('trapped'))
    hints.push('Do not attempt to free patient without structural assessment. Monitor consciousness and vitals.');
  if (obs.includes('burn'))
    hints.push('Cool with running water for 10-20 min. Do not apply ice or butter. Cover loosely.');
  if (obs.includes('fracture') || obs.includes('broken') || obs.includes('bone'))
    hints.push('Immobilise the limb. Do not attempt to realign. Monitor for circulation below fracture.');
  if (hints.length === 0)
    hints.push('Assess ABCDE: Airway, Breathing, Circulation, Disability, Exposure. Keep patient warm and calm.');
  return JSON.stringify({
    warning: 'NON-BINDING — This checklist is for initial guidance only. A qualified medical professional must evaluate and score the patient.',
    checklist: hints,
  });
}

// Determine bed type needed from severity score
function bedTypeForSeverity(score) {
  if (score >= 8) return 'VENTILATOR';
  if (score >= 6) return 'ICU';
  if (score >= 4) return 'OXYGEN';
  return 'GENERAL';
}

// Find nearest hospital with available bed of required type
async function findNearestHospitalWithBed(env, patLat, patLng, bedType) {
  const hospitals = await env.DB.prepare(
    "SELECT h.hospital_id,h.name,h.lat,h.lng,b.available FROM hospitals h JOIN hospital_beds b ON h.hospital_id=b.hospital_id WHERE h.status='OPERATIONAL' AND b.bed_type=? AND b.available>0"
  ).bind(bedType).all();
  if (!hospitals.results || hospitals.results.length === 0) return null;
  const toR = d => d * Math.PI / 180;
  return hospitals.results.reduce((closest, h) => {
    const dLat = toR(h.lat - patLat), dLon = toR(h.lng - patLng);
    const a = Math.sin(dLat/2)**2 + Math.cos(toR(patLat))*Math.cos(toR(h.lat))*Math.sin(dLon/2)**2;
    const dist = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return (!closest || dist < closest.dist) ? { ...h, dist } : closest;
  }, null);
}

export async function handlePatients(request, env, pathname) {
  const method = request.method;
  const { user, response: authErr } = await authenticate(request, env);

  // ── PATCH /api/assessments/:id/score ─────────────────────────────────
  // CRITICAL: Only a human medical professional may set this score.
  const scoreMatch = pathname.match(/^\/api\/assessments\/([^/]+)\/score$/);
  if (scoreMatch && method === 'PATCH') {
    if (authErr) return authErr;
    const deny = requirePermission(user, 'SCORE_ASSESSMENT');
    if (deny) return deny;

    const assessment_id = scoreMatch[1];
    const body = await request.json();
    const score = parseInt(body.severity_score, 10);
    const eta = body.eta_minutes ? parseInt(body.eta_minutes, 10) : null;
    const targetHospitalId = body.target_hospital_id || null;

    if (isNaN(score) || score < 1 || score > 10)
      return error('severity_score must be an integer 1-10, set by a qualified human medical professional.', 400);

    const assessment = await env.DB.prepare('SELECT * FROM injury_assessments WHERE assessment_id=?').bind(assessment_id).first();
    if (!assessment) return error('Assessment not found.', 404);
    if (assessment.severity_score !== null)
      return error('This assessment has already been scored. Create a new assessment to re-evaluate.', 409);

    const now = new Date().toISOString();
    await env.DB.prepare(`
      UPDATE injury_assessments SET
        severity_score=?, scored_by_user_id=?, scored_by_name=?, scored_at=?,
        target_hospital_id=?, eta_minutes=?
      WHERE assessment_id=?
    `).bind(score, user.user_id, user.name, now, targetHospitalId, eta, assessment_id).run();

    // Auto-create patient alarm if score >= 6 (configurable threshold)
    const ALARM_THRESHOLD = 6;
    if (score >= ALARM_THRESHOLD) {
      const patient = await env.DB.prepare('SELECT * FROM patients WHERE patient_id=?').bind(assessment.patient_id).first();
      let hospitalId = targetHospitalId;

      // If no target hospital specified, find nearest with appropriate beds
      if (!hospitalId && patient) {
        const bedType = bedTypeForSeverity(score);
        const nearest = await findNearestHospitalWithBed(env, patient.found_at_lat || 20.5937, patient.found_at_lng || 78.9629, bedType);
        if (nearest) hospitalId = nearest.hospital_id;
      }

      if (hospitalId) {
        const alarmId = generateId();
        const bedType = bedTypeForSeverity(score);
        await env.DB.prepare(`
          INSERT INTO patient_alarms(alarm_id,assessment_id,hospital_id,patient_count,severity_score,eta_minutes,bed_type_needed)
          VALUES(?,?,?,1,?,?,?)
        `).bind(alarmId, assessment_id, hospitalId, score, eta, bedType).run();

        await env.DB.prepare('UPDATE injury_assessments SET hospital_alarm_sent=1, alarm_sent_at=datetime("now"), target_hospital_id=? WHERE assessment_id=?')
          .bind(hospitalId, assessment_id).run();
      }
    }

    return success({
      assessment_id,
      severity_score: score,
      scored_by: user.name,
      scored_at: now,
      alarm_created: score >= ALARM_THRESHOLD,
    });
  }

  // ── GET /api/assessments/pending ─────────────────────────────────────
  if (pathname === '/api/assessments/pending' && method === 'GET') {
    if (authErr) return authErr;
    const deny = requirePermission(user, 'SCORE_ASSESSMENT');
    if (deny) return deny;
    const { results } = await env.DB.prepare(`
      SELECT ia.*, p.name as patient_name, p.anonymous_id, p.age_approx, p.gender,
             p.status as patient_status, p.found_at_lat, p.found_at_lng,
             u.name as worker_name
      FROM injury_assessments ia
      JOIN patients p ON ia.patient_id=p.patient_id
      JOIN users u ON ia.worker_id=u.user_id
      WHERE ia.severity_score IS NULL
      ORDER BY ia.created_at ASC
    `).all();

    // Escalation check: if pending > 30 min, flag for escalation
    const thirtyMinAgo = new Date(Date.now() - 30*60*1000).toISOString();
    const flagged = (results||[]).map(a => ({
      ...a,
      needs_escalation: a.created_at < thirtyMinAgo,
    }));
    return success(flagged);
  }

  // ── GET /api/assessments/:id ─────────────────────────────────────────
  const assessIdMatch = pathname.match(/^\/api\/assessments\/([^/]+)$/);
  if (assessIdMatch && method === 'GET') {
    if (authErr) return authErr;
    const id = assessIdMatch[1];
    const assessment = await env.DB.prepare(`
      SELECT ia.*, p.name as patient_name, p.anonymous_id, p.status as patient_status
      FROM injury_assessments ia JOIN patients p ON ia.patient_id=p.patient_id
      WHERE ia.assessment_id=?
    `).bind(id).first();
    if (!assessment) return error('Assessment not found.', 404);
    return success(assessment);
  }

  // ── POST /api/assessments ─────────────────────────────────────────────
  if (pathname === '/api/assessments' && method === 'POST') {
    if (authErr) return authErr;
    const deny = requirePermission(user, 'REGISTER_PATIENT');
    if (deny) return deny;

    let photo_url = null;
    let patient_id, observations;

    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      patient_id = form.get('patient_id');
      observations = form.get('observations');
      // Photo upload would go to R2 in production; store URL after upload
      const file = form.get('photo');
      if (file && env.BUCKET) {
        const key = `assessments/${generateId()}.jpg`;
        await env.BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
        photo_url = `/media/${key}`;
      }
    } else {
      const body = await request.json();
      patient_id = body.patient_id;
      observations = body.observations;
      photo_url = body.photo_url || null;
    }

    if (!patient_id) return error('patient_id is required.', 400);

    const patient = await env.DB.prepare('SELECT * FROM patients WHERE patient_id=?').bind(patient_id).first();
    if (!patient) return error('Patient not found.', 404);

    // Generate non-binding AI checklist hint
    const ai_hint = generateAiHint(observations);
    const id = generateId();

    await env.DB.prepare(`
      INSERT INTO injury_assessments(assessment_id,patient_id,worker_id,photo_url,observations,ai_hint)
      VALUES(?,?,?,?,?,?)
    `).bind(id, patient_id, user.user_id, photo_url, observations || null, ai_hint).run();

    return success({
      assessment_id: id,
      patient_id,
      severity_score: null,
      note: 'Awaiting score from a qualified medical professional.',
      ai_hint_preview: ai_hint ? JSON.parse(ai_hint).warning : null,
    }, 201);
  }

  // ── PATCH /api/patients/:id/status ────────────────────────────────────
  const patStatusMatch = pathname.match(/^\/api\/patients\/([^/]+)\/status$/);
  if (patStatusMatch && method === 'PATCH') {
    if (authErr) return authErr;
    const id = patStatusMatch[1];
    const { status } = await request.json();
    const VALID = ['STABLE','CRITICAL','DISCHARGED','DECEASED'];
    if (!VALID.includes(status)) return error('Invalid status.', 400);
    // Restrict DECEASED update to Level 1-2
    if (status === 'DECEASED') {
      const deny = requirePermission(user, 'VIEW_DECEASED');
      if (deny) return error('Only Level 1-2 may mark a patient as DECEASED.', 403);
    }
    await env.DB.prepare('UPDATE patients SET status=?, updated_at=datetime("now") WHERE patient_id=?').bind(status, id).run();
    return success({ patient_id: id, status });
  }

  // ── PATCH /api/patients/:id/location ─────────────────────────────────
  const patLocMatch = pathname.match(/^\/api\/patients\/([^/]+)\/location$/);
  if (patLocMatch && method === 'PATCH') {
    if (authErr) return authErr;
    const id = patLocMatch[1];
    const { current_location_type, current_location_id, hospital_id } = await request.json();
    await env.DB.prepare(`
      UPDATE patients SET current_location_type=?, current_location_id=?, hospital_id=COALESCE(?,hospital_id), updated_at=datetime("now")
      WHERE patient_id=?
    `).bind(current_location_type, current_location_id || null, hospital_id || null, id).run();
    return success({ patient_id: id, current_location_type });
  }

  // ── GET /api/patients/:id ─────────────────────────────────────────────
  const patIdMatch = pathname.match(/^\/api\/patients\/([^/]+)$/);
  if (patIdMatch && method === 'GET') {
    if (authErr) return authErr;
    const id = patIdMatch[1];
    const patient = await env.DB.prepare('SELECT * FROM patients WHERE patient_id=?').bind(id).first();
    if (!patient) return error('Patient not found.', 404);
    // Restrict DECEASED to Level 1-2 only
    if (patient.status === 'DECEASED' && user.access_level > 2)
      return error('Access restricted.', 403);
    const assessments = await env.DB.prepare('SELECT * FROM injury_assessments WHERE patient_id=? ORDER BY created_at DESC').bind(id).all();
    return success({ ...patient, assessments: assessments.results || [] });
  }

  // ── POST /api/patients ────────────────────────────────────────────────
  if (pathname === '/api/patients' && method === 'POST') {
    if (authErr) return authErr;
    const deny = requirePermission(user, 'REGISTER_PATIENT');
    if (deny) return deny;

    let photo_url = null;
    let body = {};
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      body = Object.fromEntries(form.entries());
      const file = form.get('photo');
      if (file && env.BUCKET) {
        const key = `patients/${generateId()}.jpg`;
        await env.BUCKET.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
        photo_url = `/media/${key}`;
      }
    } else {
      body = await request.json();
      photo_url = body.photo_url || null;
    }

    const { name, age_approx, gender, current_location_type, current_location_id, hospital_id, found_at_lat, found_at_lng } = body;
    const id = generateId();
    const seqRow = await env.DB.prepare('SELECT COUNT(*) as cnt FROM patients').first();
    const seq = String((seqRow?.cnt || 0) + 1).padStart(4, '0');
    const anonymous_id = `SAHYTA-PT-${seq}`;

    await env.DB.prepare(`
      INSERT INTO patients(patient_id,anonymous_id,name,age_approx,gender,photo_url,current_location_type,current_location_id,hospital_id,found_by,found_at_lat,found_at_lng)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    `).bind(id, anonymous_id, name||null, age_approx||null, gender||'UNKNOWN', photo_url, current_location_type||'SITE', current_location_id||null, hospital_id||null, user.user_id, found_at_lat||null, found_at_lng||null).run();

    return success({ patient_id: id, anonymous_id }, 201);
  }

  return error('Endpoint not found.', 404);
}
