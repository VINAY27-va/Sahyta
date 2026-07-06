/**
 * SAHYTA — Volunteer Hub (Phase 4)
 * Tabs: Task Board | My Contributions | Register | Manage Volunteers (Level 2)
 */

import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { ClipboardList, Plus, CheckCircle, Award, Clock, MapPin, Filter, Users } from 'lucide-react';

const TASK_TYPE_ICON = { RESCUE: '🚨', MEDICAL: '🏥', LOGISTICS: '📦', COMMS: '📡', SURVEY: '🗺' };
const PRIORITY_LABEL = { 1: 'Critical', 2: 'Normal', 3: 'Low' };
const PRIORITY_COLOR = { 1: '#d92d20', 2: '#c2410c', 3: '#1a7f37' };
const STATUS_COLOR = { OPEN: '#1a7f37', ASSIGNED: '#c2410c', IN_PROGRESS: '#1d5fc2', DONE: '#8a847c' };
const SKILL_OPTIONS = ['MEDICAL', 'RESCUE', 'LOGISTICS', 'DRIVING', 'COMMS'];

export default function VolunteerHub({ user, setUser, showToast, mapCenter }) {
  const [tab, setTab] = useState('tasks');

  // Task board
  const [tasks, setTasks] = useState([]);
  const [taskFilter, setTaskFilter] = useState('OPEN');
  const [taskSkill, setTaskSkill] = useState('');
  const [tasksLoading, setTasksLoading] = useState(false);

  // Task creation (Level 2)
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newType, setNewType] = useState('RESCUE');
  const [newPriority, setNewPriority] = useState(2);
  const [newSkills, setNewSkills] = useState([]);
  const [newLocation, setNewLocation] = useState('');
  const [newDueAt, setNewDueAt] = useState('');
  const [submittingTask, setSubmittingTask] = useState(false);

  // Contributions
  const [volRecord, setVolRecord] = useState(null);
  const [contributions, setContributions] = useState(null);
  const [contribLoading, setContribLoading] = useState(false);

  // Volunteer registration
  const [regName, setRegName] = useState(user?.name || '');
  const [regPhone, setRegPhone] = useState('');
  const [regSkills, setRegSkills] = useState([]);
  const [submittingReg, setSubmittingReg] = useState(false);
  const [registered, setRegistered] = useState(false);

  // Manage volunteers (Level 2)
  const [volunteers, setVolunteers] = useState([]);
  const [volLoading, setVolLoading] = useState(false);

  const lat = mapCenter?.lat || 20.5937;
  const lng = mapCenter?.lng || 78.9629;

  useEffect(() => {
    if (tab === 'tasks') fetchTasks();
    if (tab === 'contributions') fetchContributions();
    if (tab === 'manage') fetchVolunteers();
  }, [tab, taskFilter, taskSkill]);

  async function fetchTasks() {
    setTasksLoading(true);
    try {
      let params = '';
      if (taskFilter && taskFilter !== 'ALL') params += `status=${taskFilter}`;
      if (taskSkill) params += `${params ? '&' : ''}skill=${taskSkill}`;
      const res = await api.listTasks(params ? `?${params}` : '');
      if (res.success) setTasks(res.data || []);
    } catch {}
    setTasksLoading(false);
  }

  async function fetchContributions() {
    setContribLoading(true);
    try {
      // Find volunteer record first
      const volRes = await api.listVolunteers(`?`);
      if (volRes.success) {
        const myVol = (volRes.data || []).find(v => v.user_id === user?.user_id);
        if (myVol) {
          setVolRecord(myVol);
          const res = await api.getContributions(myVol.volunteer_id);
          if (res.success) setContributions(res.data);
        }
      }
    } catch {}
    setContribLoading(false);
  }

  async function fetchVolunteers() {
    setVolLoading(true);
    try {
      const res = await api.listVolunteers('');
      if (res.success) setVolunteers(res.data || []);
    } catch {}
    setVolLoading(false);
  }

  async function handleCreateTask(e) {
    e.preventDefault();
    setSubmittingTask(true);
    try {
      const res = await api.createTask({
        title: newTitle, description: newDesc, task_type: newType,
        priority: parseInt(newPriority), required_skills: newSkills,
        location_name: newLocation || null, lat, lng,
        due_at: newDueAt || null,
      });
      if (res.success) {
        showToast('Task created!', 'success');
        setNewTitle(''); setNewDesc(''); setNewSkills([]); setNewLocation(''); setNewDueAt('');
        fetchTasks();
        setTab('tasks');
      } else showToast(res.error || 'Failed to create task.', 'error');
    } catch { showToast('Error creating task.', 'error'); }
    setSubmittingTask(false);
  }

  async function handleRegisterVolunteer(e) {
    e.preventDefault();
    setSubmittingReg(true);
    try {
      const res = await api.registerVolunteer({ full_name: regName, phone: regPhone, skills: regSkills });
      if (res.success) {
        showToast('Registered as volunteer! Awaiting verification.', 'success');
        setRegistered(true);
        if (setUser && user) {
          const updatedUser = { ...user, is_volunteer: 1 };
          localStorage.setItem('sahyta_user', JSON.stringify(updatedUser));
          setUser(updatedUser);
        }
      } else showToast(res.error || 'Registration failed.', 'error');
    } catch { showToast('Error registering.', 'error'); }
    setSubmittingReg(false);
  }

  async function handleAcceptTask(taskId) {
    const res = await api.acceptTask(taskId);
    if (res.success) { showToast('Task accepted!', 'success'); fetchTasks(); }
    else showToast(res.error || 'Failed to accept task.', 'error');
  }

  async function handleCompleteTask(taskId) {
    const hours = prompt('Hours logged on this task (e.g. 2.5):');
    if (hours === null) return;
    const res = await api.completeTask(taskId, { hours_logged: parseFloat(hours) || 0 });
    if (res.success) {
      const newBadges = res.data.badges?.filter(b => !contributions?.badges?.some(ob => ob.id === b.id));
      showToast(`Task completed! ${newBadges?.length ? '🏅 New badge: ' + newBadges[0].label : ''}`, 'success');
      fetchTasks();
      if (tab === 'contributions') fetchContributions();
    } else showToast(res.error || 'Failed to complete task.', 'error');
  }

  async function handleAutoAssign(taskId) {
    const res = await api.assignTask(taskId, {});
    if (res.success) { showToast('Auto-assigned to nearest available volunteer!', 'success'); fetchTasks(); }
    else showToast(res.error || 'Auto-assign failed: ' + res.error, 'error');
  }

  function toggleSkill(skill) {
    setNewSkills(prev => prev.includes(skill) ? prev.filter(s => s !== skill) : [...prev, skill]);
  }

  return (
    <div className="panel-stack">

      {/* Tabs */}
      <div className="auth-tabs" style={{ marginBottom: '4px' }}>
        {[
          { id: 'tasks', label: '📋 Tasks' },
          { id: 'contributions', label: '🏅 My Stats' },
          { id: 'register', label: '🙋 Register' },
          ...(user?.access_level <= 2 ? [
            { id: 'create', label: '➕ Create Task' },
            { id: 'manage', label: '👥 Volunteers' },
          ] : []),
        ].map(t => (
          <button key={t.id} type="button" className={`auth-tab ${tab === t.id ? 'active' : ''} panel-tab-compact`}
            onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── TASK BOARD ───────────────────────────────────── */}
      {tab === 'tasks' && (
        <div className="panel-stack" style={{ gap: '10px' }}>
          <div className="panel-row" style={{ gap: '8px' }}>
            <select className="form-input" style={{ fontSize: '0.75rem', padding: '6px 8px' }}
              value={taskFilter} onChange={e => setTaskFilter(e.target.value)}>
              <option value="OPEN">Open</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="DONE">Done</option>
              <option value="ALL">All</option>
            </select>
            <select className="form-input" style={{ fontSize: '0.75rem', padding: '6px 8px' }}
              value={taskSkill} onChange={e => setTaskSkill(e.target.value)}>
              <option value="">All Skills</option>
              {SKILL_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {tasksLoading && <p className="hint-text">Loading tasks…</p>}
          {!tasksLoading && tasks.length === 0 && (
            <p className="empty-state" style={{ padding: '20px' }}>
              No tasks found for the selected filters.
            </p>
          )}

          {tasks.map(t => (
            <div key={t.task_id} className="card-glass" style={{ padding: '12px', border: `1px solid ${PRIORITY_COLOR[t.priority]}33` }}>
              <div className="panel-row between" style={{ alignItems: 'flex-start', marginBottom: '6px' }}>
                <div className="panel-row" style={{ gap: '8px' }}>
                  <span style={{ fontSize: '1.2rem' }}>{TASK_TYPE_ICON[t.task_type] || '📋'}</span>
                  <div>
                    <p style={{ fontWeight: 700, fontSize: '0.82rem', margin: 0 }}>{t.title}</p>
                    <p className="hint-text" style={{ fontSize: '0.65rem', margin: '1px 0 0' }}>{t.task_type}</p>
                  </div>
                </div>
                <div className="panel-row" style={{ gap: '4px', flexShrink: 0 }}>
                  <span style={{ fontSize: '0.6rem', fontWeight: 700, padding: '2px 6px', borderRadius: 20, color: PRIORITY_COLOR[t.priority], background: PRIORITY_COLOR[t.priority] + '22' }}>
                    {PRIORITY_LABEL[t.priority]}
                  </span>
                  <span style={{ fontSize: '0.6rem', fontWeight: 700, padding: '2px 6px', borderRadius: 20, color: STATUS_COLOR[t.status], background: STATUS_COLOR[t.status] + '22' }}>
                    {t.status}
                  </span>
                </div>
              </div>

              {t.description && <p className="hint-text" style={{ fontSize: '0.72rem', marginBottom: '6px', lineHeight: 1.5 }}>{t.description}</p>}

              {t.location_name && (
                <p className="panel-row hint-text" style={{ fontSize: '0.68rem', gap: '4px', marginBottom: '6px' }}>
                  <MapPin size={11} /> {t.location_name}
                </p>
              )}

              {/* Required skills */}
              {(() => {
                try { const s = JSON.parse(t.required_skills||'[]'); return s.length > 0 ? (
                  <div className="panel-row wrap" style={{ gap: '4px', marginBottom: '6px' }}>
                    {s.map(skill => (
                      <span key={skill} style={{ fontSize: '0.6rem', padding: '1px 7px', borderRadius: 20, background: 'var(--color-primary-tint)', color: 'var(--color-primary)', border: '1px solid rgba(232, 73, 29, 0.3)' }}>{skill}</span>
                    ))}
                  </div>
                ) : null; } catch { return null; }
              })()}

              {t.due_at && (
                <p className="panel-row" style={{ fontSize: '0.65rem', color: 'var(--color-warning)', gap: '4px', marginBottom: '8px' }}>
                  <Clock size={11} /> Due: {new Date(t.due_at).toLocaleString()}
                </p>
              )}

              <div className="panel-row wrap" style={{ gap: '6px' }}>
                {t.status === 'ASSIGNED' && (
                  <button className="btn btn-sm" style={{ background: '#1d5fc222', color: '#1d5fc2', border: '1px solid #1d5fc244', fontSize: '0.68rem' }}
                    onClick={() => handleAcceptTask(t.task_id)}>
                    ✓ Accept Task
                  </button>
                )}
                {t.status === 'IN_PROGRESS' && (
                  <button className="btn btn-sm" style={{ background: '#1a7f3722', color: '#1a7f37', border: '1px solid #1a7f3744', fontSize: '0.68rem' }}
                    onClick={() => handleCompleteTask(t.task_id)}>
                    ✅ Mark Complete
                  </button>
                )}
                {user?.access_level <= 2 && t.status === 'OPEN' && (
                  <button className="btn btn-sm" style={{ background: 'var(--color-primary)22', color: 'var(--color-primary)', border: '1px solid var(--color-primary)44', fontSize: '0.68rem' }}
                    onClick={() => handleAutoAssign(t.task_id)}>
                    ⚡ Auto-Assign
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── MY CONTRIBUTIONS ─────────────────────────────── */}
      {tab === 'contributions' && (
        <div className="panel-stack">
          {contribLoading && <p className="hint-text">Loading…</p>}
          {!contribLoading && !contributions && (
            <div className="card" style={{ textAlign: 'center', padding: '16px' }}>
              <p className="hint-text">You are not registered as a volunteer yet.</p>
              <button className="btn btn-primary btn-sm" onClick={() => setTab('register')} style={{ marginTop: 8 }}>Register Now</button>
            </div>
          )}
          {contributions && (
            <>
              {/* Stats */}
              <div className="panel-grid-2" style={{ gap: '10px' }}>
                {[
                  { label: 'Tasks Completed', value: contributions.tasks_completed, color: 'var(--color-success)' },
                  { label: 'Hours Contributed', value: `${contributions.contribution_hours?.toFixed(1)}h`, color: 'var(--color-primary)' },
                ].map(s => (
                  <div key={s.label} className="stat-tile" style={{ padding: '12px 14px', textAlign: 'center' }}>
                    <p className="stat-value" style={{ color: s.color, fontSize: '1.8rem' }}>{s.value}</p>
                    <p className="stat-label">{s.label}</p>
                  </div>
                ))}
              </div>

              {/* Badges */}
              {contributions.badges?.length > 0 && (
                <div>
                  <p className="section-title" style={{ marginBottom: '6px' }}>Earned Badges</p>
                  <div className="panel-row wrap" style={{ gap: '8px' }}>
                    {contributions.badges.map(b => (
                      <span key={b.id} className="pill" style={{ fontSize: '0.82rem', padding: '6px 12px', background: 'var(--color-primary-tint)', color: 'var(--color-primary)', border: '1px solid rgba(232, 73, 29, 0.3)', fontWeight: 600 }}>
                        {b.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Next badge progress */}
              {contributions.next_badge && (
                <div className="card" style={{ padding: '12px' }}>
                  <p className="section-title" style={{ marginBottom: '6px' }}>Next Badge</p>
                  <p style={{ fontSize: '0.85rem', fontWeight: 700, margin: '0 0 6px' }}>{contributions.next_badge.label}</p>
                  {contributions.next_badge.tasks_needed != null && (
                    <>
                      <div className="progress-track" style={{ height: '8px' }}>
                        <div className="progress-fill" style={{ width: `${Math.min(100, ((contributions.tasks_completed % 10 || contributions.tasks_completed % 50 || contributions.tasks_completed) / (contributions.next_badge.tasks_needed + contributions.tasks_completed % contributions.next_badge.tasks_needed)) * 100)}%` }} />
                      </div>
                      <p className="hint-text" style={{ fontSize: '0.68rem', marginTop: '4px' }}>
                        {contributions.next_badge.tasks_needed} more tasks needed
                      </p>
                    </>
                  )}
                </div>
              )}

              {/* Recent tasks */}
              {contributions.completed_tasks?.length > 0 && (
                <div>
                  <p className="section-title" style={{ marginBottom: '6px' }}>Recent Completed Tasks</p>
                  {contributions.completed_tasks.slice(0, 5).map(t => (
                    <div key={t.assignment_id} className="panel-row between" style={{ padding: '7px 0', borderBottom: '1px solid var(--color-border)' }}>
                      <div>
                        <p style={{ fontSize: '0.78rem', fontWeight: 600, margin: 0 }}>{TASK_TYPE_ICON[t.task_type]} {t.title}</p>
                        <p className="hint-text" style={{ fontSize: '0.65rem', margin: '1px 0 0' }}>
                          {new Date(t.completed_at).toLocaleDateString()}
                        </p>
                      </div>
                      <span style={{ fontSize: '0.72rem', color: 'var(--color-primary)', fontWeight: 700 }}>
                        {t.hours_logged ? `${t.hours_logged}h` : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── REGISTER AS VOLUNTEER ─────────────────────────── */}
      {tab === 'register' && (
        registered ? (
          <div className="alert-banner-success" style={{ textAlign: 'center', padding: '20px' }}>
            <p style={{ fontSize: '1.5rem', margin: '0 0 8px' }}>✅</p>
            <p style={{ fontWeight: 700, margin: 0, color: 'inherit' }}>Registered Successfully!</p>
            <p className="hint-text" style={{ fontSize: '0.75rem', marginTop: '6px', color: 'inherit' }}>Awaiting verification by Org Head (Level 2). You will be notified when approved.</p>
          </div>
        ) : (
          <form onSubmit={handleRegisterVolunteer} className="auth-form">
            <span className="layer-group-title">Register as Volunteer</span>
            <div className="form-group">
              <label>Full Name *</label>
              <input className="form-input" value={regName} onChange={e => setRegName(e.target.value)} required placeholder="Your full name" />
            </div>
            <div className="form-group">
              <label>Contact Phone</label>
              <input type="tel" className="form-input" value={regPhone} onChange={e => setRegPhone(e.target.value)} placeholder="+91 XXXXX XXXXX" />
            </div>
            <div>
              <label className="section-title" style={{ display: 'block', marginBottom: '6px' }}>Your Skills</label>
              <div className="panel-row wrap" style={{ gap: '6px' }}>
                {SKILL_OPTIONS.map(s => (
                  <button key={s} type="button"
                    className={`skill-chip-toggle ${regSkills.includes(s) ? 'active' : ''}`}
                    onClick={() => toggleRegSkill(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingReg} style={{ marginTop: 8 }}>
              {submittingReg ? 'Registering…' : 'Register as Volunteer'}
            </button>
          </form>
        )
      )}

      {/* ── CREATE TASK (Level 2) ─────────────────────────── */}
      {tab === 'create' && user?.access_level <= 2 && (
        <form onSubmit={handleCreateTask} className="auth-form">
          <span className="layer-group-title">Create New Task</span>
          <div className="form-group">
            <label>Task Title *</label>
            <input className="form-input" value={newTitle} onChange={e => setNewTitle(e.target.value)} required placeholder="e.g. Clear debris from Sector 4 road" />
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea className="form-input" rows="2" value={newDesc} onChange={e => setNewDesc(e.target.value)} placeholder="Additional details…" />
          </div>
          <div className="panel-grid-2">
            <div className="form-group">
              <label>Task Type</label>
              <select className="form-input" value={newType} onChange={e => setNewType(e.target.value)}>
                {Object.keys(TASK_TYPE_ICON).map(t => <option key={t} value={t}>{TASK_TYPE_ICON[t]} {t}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label>Priority</label>
              <select className="form-input" value={newPriority} onChange={e => setNewPriority(e.target.value)}>
                <option value={1}>🔴 Critical</option>
                <option value={2}>🟠 Normal</option>
                <option value={3}>🟢 Low</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label>Location Name</label>
            <input className="form-input" value={newLocation} onChange={e => setNewLocation(e.target.value)} placeholder="e.g. Sector 4, Near Bridge" />
          </div>
          <div className="form-group">
            <label>Due Date/Time</label>
            <input type="datetime-local" className="form-input" value={newDueAt} onChange={e => setNewDueAt(e.target.value)} />
          </div>
          <div>
            <label className="section-title" style={{ display: 'block', marginBottom: '6px' }}>Required Skills</label>
            <div className="panel-row wrap" style={{ gap: '6px' }}>
              {SKILL_OPTIONS.map(s => (
                <button key={s} type="button"
                  className={`skill-chip-toggle ${newSkills.includes(s) ? 'active' : ''}`}
                  onClick={() => toggleSkill(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingTask} style={{ marginTop: 8 }}>
            {submittingTask ? 'Creating…' : 'Create Task'}
          </button>
        </form>
      )}

      {/* ── MANAGE VOLUNTEERS (Level 2) ───────────────────── */}
      {tab === 'manage' && user?.access_level <= 2 && (
        <div className="panel-stack" style={{ gap: '10px' }}>
          <button className="btn btn-sm btn-secondary" onClick={fetchVolunteers} style={{ alignSelf: 'flex-end' }}>
            🔄 Refresh
          </button>
          {volLoading && <p className="hint-text">Loading…</p>}
          {volunteers.map(v => (
            <div key={v.volunteer_id} className="card-glass" style={{ padding: '12px' }}>
              <div className="panel-row between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <p style={{ fontWeight: 700, fontSize: '0.82rem', margin: 0 }}>{v.full_name}</p>
                  <p className="hint-text" style={{ fontSize: '0.68rem', margin: '2px 0 4px' }}>
                    Tasks: {v.tasks_completed} · Hours: {v.contribution_hours?.toFixed(1)}h
                  </p>
                  <div className="panel-row wrap" style={{ gap: '4px' }}>
                    {(v.skills || []).map(s => (
                      <span key={s} style={{ fontSize: '0.6rem', padding: '1px 6px', borderRadius: 20, background: 'var(--color-primary-tint)', color: 'var(--color-primary)', border: '1px solid rgba(232, 73, 29, 0.3)' }}>{s}</span>
                    ))}
                  </div>
                </div>
                <div className="panel-stack" style={{ gap: '4px', alignItems: 'flex-end' }}>
                  <span style={{
                    fontSize: '0.6rem', fontWeight: 700, padding: '2px 7px', borderRadius: 20,
                    color: v.verification_status === 'VERIFIED' ? 'var(--color-success)' : v.verification_status === 'REJECTED' ? 'var(--color-danger)' : 'var(--color-warning)',
                    background: v.verification_status === 'VERIFIED' ? 'var(--color-success-tint)' : v.verification_status === 'REJECTED' ? 'var(--color-danger-tint)' : 'var(--color-warning-tint)',
                  }}>{v.verification_status}</span>
                  {v.verification_status === 'PENDING' && (
                    <div className="panel-row" style={{ gap: '4px' }}>
                      <button className="btn btn-sm" style={{ fontSize: '0.62rem', padding: '2px 8px', background: 'var(--color-success-tint)', color: 'var(--color-success)', border: '1px solid rgba(26, 127, 55, 0.25)' }}
                        onClick={async () => { await api.verifyVolunteer(v.volunteer_id, 'VERIFIED'); fetchVolunteers(); showToast('Volunteer verified!', 'success'); }}>
                        ✓ Verify
                      </button>
                      <button className="btn btn-sm" style={{ fontSize: '0.62rem', padding: '2px 8px', background: 'var(--color-danger-tint)', color: 'var(--color-danger)', border: '1px solid rgba(217, 45, 32, 0.25)' }}
                        onClick={async () => { await api.verifyVolunteer(v.volunteer_id, 'REJECTED'); fetchVolunteers(); showToast('Volunteer rejected.', 'info'); }}>
                        ✕ Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <div className="panel-row wrap" style={{ gap: '4px', marginTop: '6px' }}>
                {(v.badges || []).map(b => <span key={b.id} className="pill" style={{ fontSize: '0.65rem' }}>{b.label}</span>)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
