/**
 * SAHYTA — Hospital & Medical API (Phase 4)
 *
 * GET    /api/hospitals?bbox=&status=&type=
 * GET    /api/hospitals/nearby?lat=&lng=&radius=
 * GET    /api/hospitals/:id
 * POST   /api/hospitals
 * PATCH  /api/hospitals/:id/status
 * GET/PATCH /api/hospitals/:id/beds
 * GET/PATCH /api/hospitals/:id/blood
 * GET    /api/hospitals/:id/ambulances
 * PATCH  /api/ambulances/:id/status
 * PATCH  /api/ambulances/:id/location
 * GET    /api/hospitals/:id/doctors
 * PATCH  /api/doctors/:id/duty
 * GET/PATCH /api/hospitals/:id/medicines
 * POST   /api/alarms/:id/acknowledge
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toR = d => d * Math.PI / 180;
  const dLat = toR(lat2 - lat1), dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toR(lat1))*Math.cos(toR(lat2))*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

export async function handleHospitals(request, env, pathname) {
  const method = request.method;
  const url = new URL(request.url);
  const { user, response: authErr } = await authenticate(request, env);

  // POST /api/alarms/:id/acknowledge
  const alarmAck = pathname.match(/^\/api\/alarms\/([^/]+)\/acknowledge$/);
  if (alarmAck && method === 'POST') {
    if (authErr) return authErr;
    const alarm_id = alarmAck[1];
    const alarm = await env.DB.prepare('SELECT alarm_id FROM patient_alarms WHERE alarm_id=?').bind(alarm_id).first();
    if (!alarm) return error('Alarm not found.', 404);
    await env.DB.prepare('UPDATE patient_alarms SET acknowledged=1, acknowledged_by=?, acknowledged_at=datetime("now") WHERE alarm_id=?').bind(user.user_id, alarm_id).run();
    return success({ alarm_id, acknowledged: true });
  }

  // PATCH /api/ambulances/:id/status
  const ambStatus = pathname.match(/^\/api\/ambulances\/([^/]+)\/status$/);
  if (ambStatus && method === 'PATCH') {
    if (authErr) return authErr;
    const id = ambStatus[1];
    const { status } = await request.json();
    if (!['AVAILABLE','EN_ROUTE','BUSY'].includes(status)) return error('Invalid status.', 400);
    await env.DB.prepare('UPDATE ambulances SET status=?, updated_at=datetime("now") WHERE ambulance_id=?').bind(status, id).run();
    return success({ ambulance_id: id, status });
  }

  // PATCH /api/ambulances/:id/location
  const ambLoc = pathname.match(/^\/api\/ambulances\/([^/]+)\/location$/);
  if (ambLoc && method === 'PATCH') {
    if (authErr) return authErr;
    const id = ambLoc[1];
    const { lat, lng } = await request.json();
    await env.DB.prepare('UPDATE ambulances SET current_lat=?, current_lng=?, updated_at=datetime("now") WHERE ambulance_id=?').bind(lat, lng, id).run();
    return success({ ambulance_id: id, lat, lng });
  }

  // PATCH /api/doctors/:id/duty
  const docDuty = pathname.match(/^\/api\/doctors\/([^/]+)\/duty$/);
  if (docDuty && method === 'PATCH') {
    if (authErr) return authErr;
    const id = docDuty[1];
    const { is_on_duty, teleconsult_available } = await request.json();
    await env.DB.prepare('UPDATE doctors SET is_on_duty=?, teleconsult_available=?, updated_at=datetime("now") WHERE doctor_id=?').bind(is_on_duty?1:0, teleconsult_available?1:0, id).run();
    return success({ doctor_id: id });
  }

  // GET /api/hospitals/nearby
  if (pathname === '/api/hospitals/nearby' && method === 'GET') {
    const lat = parseFloat(url.searchParams.get('lat') || '20.5937');
    const lng = parseFloat(url.searchParams.get('lng') || '78.9629');
    const radius = parseFloat(url.searchParams.get('radius') || '50');
    const { results: all } = await env.DB.prepare("SELECT * FROM hospitals WHERE status != 'CLOSED'").all();
    const nearby = (all||[])
      .map(h => ({ ...h, distance_km: Math.round(haversineKm(lat, lng, h.lat, h.lng)*10)/10 }))
      .filter(h => h.distance_km <= radius)
      .sort((a,b) => a.distance_km - b.distance_km);
    return success(nearby);
  }

  // Sub-resources: /api/hospitals/:id/beds|blood|ambulances|doctors|medicines|status
  const subMatch = pathname.match(/^\/api\/hospitals\/([^/]+)\/(beds|blood|ambulances|doctors|medicines|status)$/);
  if (subMatch) {
    if (authErr) return authErr;
    const [, hospitalId, sub] = subMatch;

    if (sub === 'beds') {
      if (method === 'GET') {
        const { results } = await env.DB.prepare('SELECT * FROM hospital_beds WHERE hospital_id=?').bind(hospitalId).all();
        return success(results||[]);
      }
      if (method === 'PATCH') {
        const deny = requirePermission(user, 'MANAGE_BEDS');
        if (deny) return deny;
        const { bed_type, total, available } = await request.json();
        const ex = await env.DB.prepare('SELECT * FROM hospital_beds WHERE hospital_id=? AND bed_type=?').bind(hospitalId, bed_type).first();
        if (ex) {
          await env.DB.prepare('UPDATE hospital_beds SET total=?, available=?, updated_by=?, updated_at=datetime("now") WHERE bed_record_id=?').bind(total, available, user.user_id, ex.bed_record_id).run();
          return success({ updated: true, bed_record_id: ex.bed_record_id });
        }
        const id = generateId();
        await env.DB.prepare('INSERT INTO hospital_beds(bed_record_id,hospital_id,bed_type,total,available,updated_by) VALUES(?,?,?,?,?,?)').bind(id, hospitalId, bed_type, total, available, user.user_id).run();
        return success({ created: true, bed_record_id: id }, 201);
      }
    }

    if (sub === 'blood') {
      if (method === 'GET') {
        const { results } = await env.DB.prepare('SELECT * FROM blood_bank WHERE hospital_id=?').bind(hospitalId).all();
        return success(results||[]);
      }
      if (method === 'PATCH') {
        const { blood_group, units_available, units_needed } = await request.json();
        const ex = await env.DB.prepare('SELECT * FROM blood_bank WHERE hospital_id=? AND blood_group=?').bind(hospitalId, blood_group).first();
        if (ex) {
          await env.DB.prepare('UPDATE blood_bank SET units_available=?, units_needed=?, updated_at=datetime("now") WHERE blood_id=?').bind(units_available, units_needed??ex.units_needed, ex.blood_id).run();
        } else {
          const id = generateId();
          await env.DB.prepare('INSERT INTO blood_bank(blood_id,hospital_id,blood_group,units_available,units_needed) VALUES(?,?,?,?,?)').bind(id, hospitalId, blood_group, units_available, units_needed??0).run();
        }
        return success({ updated: true });
      }
    }

    if (sub === 'ambulances' && method === 'GET') {
      const { results } = await env.DB.prepare('SELECT * FROM ambulances WHERE hospital_id=?').bind(hospitalId).all();
      return success(results||[]);
    }

    if (sub === 'doctors' && method === 'GET') {
      const { results } = await env.DB.prepare('SELECT * FROM doctors WHERE hospital_id=? ORDER BY is_on_duty DESC').bind(hospitalId).all();
      return success(results||[]);
    }

    if (sub === 'medicines') {
      if (method === 'GET') {
        const { results } = await env.DB.prepare('SELECT * FROM medicine_stock WHERE hospital_id=? ORDER BY shortage_flag DESC, is_critical DESC').bind(hospitalId).all();
        return success(results||[]);
      }
      if (method === 'PATCH') {
        const { medicine_name, category, quantity, unit, is_critical } = await request.json();
        const shortage = quantity < 10 ? 1 : 0;
        const ex = await env.DB.prepare('SELECT * FROM medicine_stock WHERE hospital_id=? AND medicine_name=?').bind(hospitalId, medicine_name).first();
        if (ex) {
          await env.DB.prepare('UPDATE medicine_stock SET quantity=?, shortage_flag=?, is_critical=?, updated_at=datetime("now") WHERE stock_id=?').bind(quantity, shortage, is_critical?1:0, ex.stock_id).run();
        } else {
          const id = generateId();
          await env.DB.prepare('INSERT INTO medicine_stock(stock_id,hospital_id,medicine_name,category,quantity,unit,is_critical,shortage_flag) VALUES(?,?,?,?,?,?,?,?)').bind(id, hospitalId, medicine_name, category||null, quantity, unit||null, is_critical?1:0, shortage).run();
        }
        return success({ updated: true });
      }
    }

    if (sub === 'status' && method === 'PATCH') {
      const deny = requirePermission(user, 'REGISTER_HOSPITAL');
      if (deny) return deny;
      const { status } = await request.json();
      if (!['OPERATIONAL','OVERWHELMED','CLOSED'].includes(status)) return error('Invalid status.', 400);
      await env.DB.prepare('UPDATE hospitals SET status=? WHERE hospital_id=?').bind(status, hospitalId).run();
      return success({ hospital_id: hospitalId, status });
    }
  }

  // GET /api/hospitals/:id (full detail)
  const byId = pathname.match(/^\/api\/hospitals\/([^/]+)$/);
  if (byId && method === 'GET') {
    const id = byId[1];
    const hospital = await env.DB.prepare('SELECT * FROM hospitals WHERE hospital_id=?').bind(id).first();
    if (!hospital) return error('Hospital not found.', 404);
    const [beds, blood, ambulances, doctors, alarms] = await Promise.all([
      env.DB.prepare('SELECT * FROM hospital_beds WHERE hospital_id=?').bind(id).all(),
      env.DB.prepare('SELECT * FROM blood_bank WHERE hospital_id=?').bind(id).all(),
      env.DB.prepare('SELECT * FROM ambulances WHERE hospital_id=?').bind(id).all(),
      env.DB.prepare('SELECT * FROM doctors WHERE hospital_id=? ORDER BY is_on_duty DESC').bind(id).all(),
      env.DB.prepare("SELECT * FROM patient_alarms WHERE hospital_id=? AND acknowledged=0 ORDER BY created_at DESC LIMIT 10").bind(id).all(),
    ]);
    return success({ ...hospital, beds: beds.results||[], blood: blood.results||[], ambulances: ambulances.results||[], doctors: doctors.results||[], active_alarms: alarms.results||[] });
  }

  // GET/POST /api/hospitals
  if (pathname === '/api/hospitals') {
    if (method === 'GET') {
      const status = url.searchParams.get('status');
      const type = url.searchParams.get('type');
      const bbox = url.searchParams.get('bbox');
      let q = 'SELECT * FROM hospitals WHERE 1=1';
      const p = [];
      if (status) { q += ' AND status=?'; p.push(status); }
      if (type) { q += ' AND type=?'; p.push(type); }
      if (bbox) {
        const [minLat,minLng,maxLat,maxLng] = bbox.split(',').map(Number);
        q += ' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?';
        p.push(minLat, maxLat, minLng, maxLng);
      }
      q += ' ORDER BY name';
      const { results } = await env.DB.prepare(q).bind(...p).all();
      return success(results||[]);
    }
    if (method === 'POST') {
      if (authErr) return authErr;
      const deny = requirePermission(user, 'REGISTER_HOSPITAL');
      if (deny) return deny;
      const { name, lat, lng, address, contact_phone, emergency_phone, organization_id, type='GOVT' } = await request.json();
      if (!name || lat == null || lng == null) return error('name, lat, lng required.', 400);
      const id = generateId();
      await env.DB.prepare('INSERT INTO hospitals(hospital_id,name,lat,lng,address,contact_phone,emergency_phone,organization_id,type) VALUES(?,?,?,?,?,?,?,?,?)').bind(id, name, lat, lng, address||null, contact_phone||null, emergency_phone||null, organization_id||null, type).run();
      return success({ hospital_id: id, name }, 201);
    }
  }

  return error('Endpoint not found.', 404);
}
