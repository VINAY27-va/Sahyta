/**
 * SAHYTA — Volunteer Management API (Phase 4)
 *
 * POST  /api/volunteers/register
 * GET   /api/volunteers?skill=&availability=&org=
 * PATCH /api/volunteers/:id/verify      (Level 2)
 * PATCH /api/volunteers/:id/availability
 * GET   /api/volunteers/:id/contributions
 *
 * GET   /api/tasks?skill=&status=&bbox=
 * POST  /api/tasks                      (Level 2+)
 * GET   /api/tasks/:id
 * POST  /api/tasks/:id/assign           (Level 2+ or auto)
 * POST  /api/tasks/:id/accept           (volunteer)
 * POST  /api/tasks/:id/complete         (volunteer)
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requirePermission } from '../middleware/auth.js';

function haversineKm(lat1, lon1, lat2, lon2) {
  const toR = d => d * Math.PI / 180;
  const dLat = toR(lat2-lat1), dLon = toR(lon2-lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toR(lat1))*Math.cos(toR(lat2))*Math.sin(dLon/2)**2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

// Award badges based on cumulative task count and hours
function computeBadges(tasks_completed, contribution_hours) {
  const badges = [];
  if (tasks_completed >= 10) badges.push({ id: 'bronze_responder', label: '🥉 Bronze Responder', earned_at: 'tasks_10' });
  if (tasks_completed >= 50) badges.push({ id: 'silver_responder', label: '🥈 Silver Responder', earned_at: 'tasks_50' });
  if (tasks_completed >= 100) badges.push({ id: 'gold_responder', label: '🥇 Gold Responder', earned_at: 'tasks_100' });
  if (contribution_hours >= 500) badges.push({ id: 'sahyta_star', label: '⭐ Sahyta Star', earned_at: 'hours_500' });
  return badges;
}

export async function handleVolunteers(request, env, pathname) {
  const method = request.method;
  const url = new URL(request.url);
  const { user, response: authErr } = await authenticate(request, env);

  // POST /api/tasks/:id/complete
  const taskCompleteMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/complete$/);
  if (taskCompleteMatch && method === 'POST') {
    if (authErr) return authErr;
    const taskId = taskCompleteMatch[1];
    const { hours_logged, notes } = await request.json();

    // Find volunteer record
    const vol = await env.DB.prepare('SELECT * FROM volunteers WHERE user_id=?').bind(user.user_id).first();
    if (!vol) return error('You are not registered as a volunteer.', 403);

    const assignment = await env.DB.prepare('SELECT * FROM task_assignments WHERE task_id=? AND volunteer_id=?').bind(taskId, vol.volunteer_id).first();
    if (!assignment) return error('Assignment not found.', 404);

    const now = new Date().toISOString();
    const hrs = parseFloat(hours_logged) || 0;

    await env.DB.prepare('UPDATE task_assignments SET completed_at=?, hours_logged=?, notes=? WHERE assignment_id=?').bind(now, hrs, notes||null, assignment.assignment_id).run();
    await env.DB.prepare("UPDATE tasks SET status='DONE' WHERE task_id=?").bind(taskId).run();

    // Update volunteer contribution stats
    const newTaskCount = vol.tasks_completed + 1;
    const newHours = (vol.contribution_hours || 0) + hrs;
    const newBadges = computeBadges(newTaskCount, newHours);

    await env.DB.prepare('UPDATE volunteers SET tasks_completed=?, contribution_hours=?, availability="AVAILABLE", badges=? WHERE volunteer_id=?')
      .bind(newTaskCount, newHours, JSON.stringify(newBadges), vol.volunteer_id).run();

    return success({
      task_id: taskId,
      completed: true,
      tasks_completed: newTaskCount,
      contribution_hours: newHours,
      badges: newBadges,
    });
  }

  // POST /api/tasks/:id/accept
  const taskAcceptMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/accept$/);
  if (taskAcceptMatch && method === 'POST') {
    if (authErr) return authErr;
    const taskId = taskAcceptMatch[1];
    const vol = await env.DB.prepare('SELECT * FROM volunteers WHERE user_id=?').bind(user.user_id).first();
    if (!vol) return error('Volunteer record not found.', 403);
    const assignment = await env.DB.prepare('SELECT * FROM task_assignments WHERE task_id=? AND volunteer_id=?').bind(taskId, vol.volunteer_id).first();
    if (!assignment) return error('Assignment not found.', 404);
    const now = new Date().toISOString();
    await env.DB.prepare("UPDATE task_assignments SET accepted=1, accepted_at=? WHERE assignment_id=?").bind(now, assignment.assignment_id).run();
    await env.DB.prepare("UPDATE tasks SET status='IN_PROGRESS' WHERE task_id=?").bind(taskId).run();
    await env.DB.prepare("UPDATE volunteers SET availability='ON_TASK' WHERE volunteer_id=?").bind(vol.volunteer_id).run();
    return success({ task_id: taskId, accepted: true });
  }

  // POST /api/tasks/:id/assign
  const taskAssignMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/assign$/);
  if (taskAssignMatch && method === 'POST') {
    if (authErr) return authErr;
    const deny = requirePermission(user, 'MANAGE_TASKS');
    if (deny) return deny;
    const taskId = taskAssignMatch[1];
    const body = await request.json();
    const task = await env.DB.prepare('SELECT * FROM tasks WHERE task_id=?').bind(taskId).first();
    if (!task) return error('Task not found.', 404);

    let volunteerId = body.volunteer_id;

    // Auto-assign if no volunteer specified
    if (!volunteerId) {
      const requiredSkills = JSON.parse(task.required_skills || '[]');
      const { results: avail } = await env.DB.prepare(
        "SELECT * FROM volunteers WHERE availability='AVAILABLE' AND verification_status='VERIFIED'"
      ).all();

      let best = null;
      let bestScore = -1;
      for (const v of (avail || [])) {
        const vSkills = JSON.parse(v.skills || '[]');
        const skillMatch = requiredSkills.filter(s => vSkills.includes(s)).length;
        let dist = 9999;
        if (task.lat && task.lng && v.lat && v.lng) {
          dist = haversineKm(task.lat, task.lng, v.lat, v.lng);
        }
        if (dist > 10) continue; // Too far
        const score = skillMatch * 20 - dist;
        if (score > bestScore || (score === bestScore && skillMatch > 0)) {
          bestScore = score;
          best = v;
        }
      }
      if (!best) return error('No available volunteer found within 10km with matching skills.', 404);
      volunteerId = best.volunteer_id;
    }

    const assignId = generateId();
    await env.DB.prepare('INSERT INTO task_assignments(assignment_id,task_id,volunteer_id,assigned_by) VALUES(?,?,?,?)').bind(assignId, taskId, volunteerId, user.user_id).run();
    await env.DB.prepare("UPDATE tasks SET status='ASSIGNED' WHERE task_id=?").bind(taskId).run();
    return success({ assignment_id: assignId, task_id: taskId, volunteer_id: volunteerId });
  }

  // GET /api/tasks/:id
  const taskIdMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (taskIdMatch && method === 'GET') {
    const id = taskIdMatch[1];
    const task = await env.DB.prepare('SELECT * FROM tasks WHERE task_id=?').bind(id).first();
    if (!task) return error('Task not found.', 404);
    const { results: assignments } = await env.DB.prepare('SELECT ta.*, v.full_name as volunteer_name FROM task_assignments ta JOIN volunteers v ON ta.volunteer_id=v.volunteer_id WHERE ta.task_id=?').bind(id).all();
    return success({ ...task, assignments: assignments||[] });
  }

  // GET/POST /api/tasks
  if (pathname === '/api/tasks') {
    if (method === 'GET') {
      const skill = url.searchParams.get('skill');
      const status = url.searchParams.get('status');
      const bbox = url.searchParams.get('bbox');
      const disaster_id = url.searchParams.get('disaster_id');
      let q = 'SELECT * FROM tasks WHERE 1=1';
      const p = [];
      if (status) { q += ' AND status=?'; p.push(status); }
      if (disaster_id) { q += ' AND disaster_id=?'; p.push(disaster_id); }
      if (skill) { q += ' AND required_skills LIKE ?'; p.push(`%${skill}%`); }
      if (bbox) {
        const [minLat,minLng,maxLat,maxLng] = bbox.split(',').map(Number);
        q += ' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?';
        p.push(minLat, maxLat, minLng, maxLng);
      }
      q += ' ORDER BY priority ASC, created_at DESC LIMIT 100';
      const { results } = await env.DB.prepare(q).bind(...p).all();
      return success(results||[]);
    }

    if (method === 'POST') {
      if (authErr) return authErr;
      const deny = requirePermission(user, 'MANAGE_TASKS');
      if (deny) return deny;
      const { title, description, task_type, lat, lng, location_name, priority, required_skills, disaster_id, due_at } = await request.json();
      if (!title || !task_type) return error('title and task_type required.', 400);

      // Deduplication check: same type within 500 meters
      const overlaps = [];
      if (lat != null && lng != null) {
        const { results: similar } = await env.DB.prepare(
          "SELECT task_id, title, lat, lng FROM tasks WHERE task_type = ? AND status != 'DONE'"
        ).bind(task_type).all();

        for (const t of (similar || [])) {
          if (t.lat != null && t.lng != null) {
            // haversine calculation
            const R = 6371000; // meters
            const toR = d => d * Math.PI / 180;
            const dLat = toR(t.lat - lat), dLon = toR(t.lng - lng);
            const a = Math.sin(dLat/2)**2 + Math.cos(toR(lat))*Math.cos(toR(t.lat))*Math.sin(dLon/2)**2;
            const dist = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

            if (dist <= 500) {
              overlaps.push({
                task_id: t.task_id,
                title: t.title,
                distance_meters: Math.round(dist)
              });
            }
          }
        }
      }

      const id = generateId();
      await env.DB.prepare(`
        INSERT INTO tasks(task_id,title,description,task_type,lat,lng,location_name,priority,required_skills,created_by,disaster_id,due_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
      `).bind(id, title, description||null, task_type, lat||null, lng||null, location_name||null, priority||2, JSON.stringify(required_skills||[]), user.user_id, disaster_id||null, due_at||null).run();

      return success({
        task_id: id,
        title,
        overlap_warnings: overlaps
      }, 201);
    }
  }

  // GET /api/volunteers/:id/contributions
  const contribMatch = pathname.match(/^\/api\/volunteers\/([^/]+)\/contributions$/);
  if (contribMatch && method === 'GET') {
    const id = contribMatch[1];
    const vol = await env.DB.prepare('SELECT volunteer_id,full_name,tasks_completed,contribution_hours,badges FROM volunteers WHERE volunteer_id=?').bind(id).first();
    if (!vol) return error('Volunteer not found.', 404);
    const { results: assignments } = await env.DB.prepare(`
      SELECT ta.*, t.title, t.task_type FROM task_assignments ta JOIN tasks t ON ta.task_id=t.task_id WHERE ta.volunteer_id=? AND ta.completed_at IS NOT NULL ORDER BY ta.completed_at DESC LIMIT 20
    `).bind(id).all();
    const nextBadge = vol.tasks_completed < 10 ? { label: '🥉 Bronze Responder', tasks_needed: 10 - vol.tasks_completed }
      : vol.tasks_completed < 50 ? { label: '🥈 Silver Responder', tasks_needed: 50 - vol.tasks_completed }
      : vol.tasks_completed < 100 ? { label: '🥇 Gold Responder', tasks_needed: 100 - vol.tasks_completed }
      : vol.contribution_hours < 500 ? { label: '⭐ Sahyta Star', hours_needed: Math.round(500 - vol.contribution_hours) }
      : null;
    return success({ ...vol, badges: JSON.parse(vol.badges||'[]'), completed_tasks: assignments||[], next_badge: nextBadge });
  }

  // PATCH /api/volunteers/:id/availability
  const availMatch = pathname.match(/^\/api\/volunteers\/([^/]+)\/availability$/);
  if (availMatch && method === 'PATCH') {
    if (authErr) return authErr;
    const id = availMatch[1];
    const { availability } = await request.json();
    if (!['AVAILABLE','ON_TASK','OFF'].includes(availability)) return error('Invalid availability.', 400);
    await env.DB.prepare('UPDATE volunteers SET availability=? WHERE volunteer_id=?').bind(availability, id).run();
    return success({ volunteer_id: id, availability });
  }

  // PATCH /api/volunteers/:id/verify
  const verifyMatch = pathname.match(/^\/api\/volunteers\/([^/]+)\/verify$/);
  if (verifyMatch && method === 'PATCH') {
    if (authErr) return authErr;
    const deny = requirePermission(user, 'VERIFY_VOLUNTEER');
    if (deny) return deny;
    const id = verifyMatch[1];
    const { status } = await request.json();
    if (!['VERIFIED','REJECTED'].includes(status)) return error('Invalid verification status.', 400);
    await env.DB.prepare('UPDATE volunteers SET verification_status=?, verified_by=? WHERE volunteer_id=?').bind(status, user.user_id, id).run();
    return success({ volunteer_id: id, verification_status: status });
  }

  // GET /api/volunteers
  if (pathname === '/api/volunteers' && method === 'GET') {
    const skill = url.searchParams.get('skill');
    const availability = url.searchParams.get('availability');
    const org = url.searchParams.get('org');
    let q = "SELECT volunteer_id,full_name,skills,availability,verification_status,tasks_completed,contribution_hours,badges,org_assigned FROM volunteers WHERE 1=1";
    const p = [];
    if (availability) { q += ' AND availability=?'; p.push(availability); }
    if (org) { q += ' AND org_assigned=?'; p.push(org); }
    if (skill) { q += ' AND skills LIKE ?'; p.push(`%${skill}%`); }
    q += ' ORDER BY tasks_completed DESC LIMIT 100';
    const { results } = await env.DB.prepare(q).bind(...p).all();
    return success((results||[]).map(v => ({ ...v, skills: JSON.parse(v.skills||'[]'), badges: JSON.parse(v.badges||'[]') })));
  }

  // POST /api/volunteers/register
  if (pathname === '/api/volunteers/register' && method === 'POST') {
    if (authErr) return authErr;
    const { full_name, phone, skills, org_assigned, disaster_assigned } = await request.json();
    if (!full_name) return error('full_name is required.', 400);
    const existing = await env.DB.prepare('SELECT volunteer_id FROM volunteers WHERE user_id=?').bind(user.user_id).first();
    if (existing) return error('Already registered as a volunteer.', 409);
    const id = generateId();
    await env.DB.prepare('INSERT INTO volunteers(volunteer_id,user_id,full_name,phone,skills,org_assigned,disaster_assigned) VALUES(?,?,?,?,?,?,?)')
      .bind(id, user.user_id, full_name, phone||null, JSON.stringify(skills||[]), org_assigned||null, disaster_assigned||null).run();
    return success({ volunteer_id: id, full_name, verification_status: 'PENDING' }, 201);
  }

  return error('Endpoint not found.', 404);
}
