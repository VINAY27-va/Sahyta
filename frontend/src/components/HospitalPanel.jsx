/**
 * SAHYTA — Hospital Panel (Phase 4)
 * Tabs: Nearby Hospitals | Bed Dashboard | Register Patient | Assessment Queue
 *
 * CRITICAL: Injury severity score is ALWAYS human-set.
 * AI hint is shown in a clearly-labeled non-binding accordion only.
 */

import React, { useState, useEffect, useRef } from 'react';
import { api } from '../utils/api';
import {
  Hospital, BedDouble, Droplet, Ambulance, UserPlus,
  ClipboardList, AlertTriangle, CheckCircle, ChevronDown,
  ChevronUp, Phone, MapPin, Clock, Shield
} from 'lucide-react';

const STATUS_COLOR = { OPERATIONAL: '#1a7f37', OVERWHELMED: '#c2410c', CLOSED: '#d92d20' };
const CONDITION_COLOR = { STABLE: '#1a7f37', CRITICAL: '#d92d20', DISCHARGED: '#8a847c', DECEASED: '#57534e' };
const BED_TYPES = ['GENERAL', 'ICU', 'VENTILATOR', 'OXYGEN'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

export default function HospitalPanel({ mapCenter, user, showToast, refreshMap }) {
  const [tab, setTab] = useState('nearby');
  const [hospitals, setHospitals] = useState([]);
  const [selectedHospital, setSelectedHospital] = useState(null);
  const [hospitalDetail, setHospitalDetail] = useState(null);
  const [pendingAssessments, setPendingAssessments] = useState([]);
  const [loading, setLoading] = useState(false);

  // Patient registration form
  const [patName, setPatName] = useState('');
  const [patAge, setPatAge] = useState('');
  const [patGender, setPatGender] = useState('UNKNOWN');
  const [patLocType, setPatLocType] = useState('SITE');
  const [patHospital, setPatHospital] = useState('');
  const [patLat, setPatLat] = useState('');
  const [patLng, setPatLng] = useState('');
  const [patObservations, setPatObservations] = useState('');
  const [submittingPat, setSubmittingPat] = useState(false);
  const [lastPatientId, setLastPatientId] = useState(null);

  // Scoring form
  const [scoringId, setScoringId] = useState(null);
  const [humanScore, setHumanScore] = useState(5);
  const [scoreEta, setScoreEta] = useState('');
  const [scoreHospital, setScoreHospital] = useState('');
  const [submittingScore, setSubmittingScore] = useState(false);
  const [aiHintOpen, setAiHintOpen] = useState({});

  const lat = mapCenter?.lat || 20.5937;
  const lng = mapCenter?.lng || 78.9629;

  useEffect(() => {
    fetchNearby();
    if (tab === 'queue') fetchPending();
  }, [tab]);

  async function fetchNearby() {
    setLoading(true);
    try {
      const res = await api.getNearbyHospitals(lat, lng, 100);
      if (res.success) setHospitals(res.data || []);
    } catch { /* offline */ }
    setLoading(false);
  }

  async function fetchDetail(id) {
    try {
      const res = await api.getHospital(id);
      if (res.success) { setHospitalDetail(res.data); setSelectedHospital(id); }
    } catch {}
  }

  async function fetchPending() {
    try {
      const res = await api.getPendingAssessments();
      if (res.success) setPendingAssessments(res.data || []);
    } catch {}
  }

  async function handleRegisterPatient(e) {
    e.preventDefault();
    setSubmittingPat(true);
    try {
      // Step 1: register patient
      const patRes = await api.registerPatient({
        name: patName || null,
        age_approx: patAge ? parseInt(patAge) : null,
        gender: patGender,
        current_location_type: patLocType,
        hospital_id: patHospital || null,
        found_at_lat: patLat ? parseFloat(patLat) : lat,
        found_at_lng: patLng ? parseFloat(patLng) : lng,
      });
      if (!patRes.success) { showToast(patRes.error || 'Failed to register patient.', 'error'); return; }
      const { patient_id, anonymous_id } = patRes.data;
      setLastPatientId({ patient_id, anonymous_id });

      // Step 2: submit assessment (score will be null — awaiting human medic)
      if (patObservations) {
        await api.submitAssessment({ patient_id, observations: patObservations });
        showToast(`Patient ${anonymous_id} registered. Assessment queued for medical review.`, 'success');
      } else {
        showToast(`Patient ${anonymous_id} registered successfully.`, 'success');
      }
      setPatName(''); setPatAge(''); setPatGender('UNKNOWN'); setPatObservations(''); setPatHospital('');
      if (refreshMap) refreshMap();
    } catch { showToast('Error registering patient.', 'error'); }
    setSubmittingPat(false);
  }

  async function handleScoreSubmit(assessment_id) {
    if (!humanScore) { showToast('Please enter a severity score.', 'error'); return; }
    setSubmittingScore(true);
    try {
      const res = await api.scoreAssessment(assessment_id, {
        severity_score: parseInt(humanScore),
        eta_minutes: scoreEta ? parseInt(scoreEta) : null,
        target_hospital_id: scoreHospital || null,
      });
      if (res.success) {
        showToast(`Score ${humanScore}/10 saved. ${res.data.alarm_created ? '🚨 Hospital alarm created!' : ''}`, 'success');
        setScoringId(null);
        fetchPending();
      } else {
        showToast(res.error || 'Failed to save score.', 'error');
      }
    } catch { showToast('Error saving score.', 'error'); }
    setSubmittingScore(false);
  }

  const scoreColor = (s) => s >= 8 ? '#d92d20' : s >= 6 ? '#c2410c' : s >= 4 ? '#a16207' : '#1a7f37';

  return (
    <div className="panel-stack">

      {/* Tab bar */}
      <div className="auth-tabs" style={{ marginBottom: '4px' }}>
        {[
          { id: 'nearby', label: '🏥 Nearby', icon: null },
          { id: 'beds', label: '🛏 Beds', icon: null },
          { id: 'register', label: '➕ Patient', icon: null },
          ...(user?.access_level <= 3 ? [{ id: 'queue', label: '📋 Queue', icon: null }] : []),
        ].map(t => (
          <button key={t.id} type="button" className={`auth-tab ${tab === t.id ? 'active' : ''} panel-tab-compact`}
            onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── NEARBY HOSPITALS ────────────────────────────── */}
      {tab === 'nearby' && (
        <div className="panel-stack">
          {loading && <p className="hint-text">Loading nearby hospitals…</p>}
          {!loading && hospitals.length === 0 && (
            <p className="hint-text">No hospitals found within 100 km.</p>
          )}
          {hospitals.map(h => (
            <div key={h.hospital_id} className="card-glass pointer"
              style={{ padding: '12px', border: `1px solid ${STATUS_COLOR[h.status] || '#444'}33` }}
              onClick={() => fetchDetail(h.hospital_id)}>
              <div className="panel-row between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <p style={{ fontWeight: 700, fontSize: '0.85rem', margin: 0 }}>{h.name}</p>
                  <p className="hint-text" style={{ margin: '2px 0 0' }}>
                    {h.type} · {h.distance_km} km away
                  </p>
                </div>
                <span style={{ fontSize: '0.65rem', fontWeight: 700, color: STATUS_COLOR[h.status], background: STATUS_COLOR[h.status] + '22', padding: '2px 6px', borderRadius: 20 }}>
                  {h.status}
                </span>
              </div>
              {h.emergency_phone && (
                <a href={`tel:${h.emergency_phone}`} className="panel-row" style={{ marginTop: '6px', fontSize: '0.72rem', color: 'var(--color-primary)', textDecoration: 'none', gap: '4px' }}>
                  <Phone size={11} /> {h.emergency_phone}
                </a>
              )}
            </div>
          ))}

          {/* Hospital detail modal */}
          {hospitalDetail && (
            <div className="card" style={{ marginTop: '6px' }}>
              <div className="panel-row between" style={{ marginBottom: '8px' }}>
                <p style={{ fontWeight: 700, margin: 0 }}>{hospitalDetail.name}</p>
                <button style={{ background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: '0.8rem' }} onClick={() => setHospitalDetail(null)}>✕ Close</button>
              </div>

              <div className="panel-grid-2" style={{ marginBottom: '10px' }}>
                {BED_TYPES.map(type => {
                  const bed = (hospitalDetail.beds || []).find(b => b.bed_type === type);
                  const avail = bed?.available ?? '—';
                  const total = bed?.total ?? '—';
                  const pct = bed ? Math.round((bed.available / Math.max(bed.total, 1)) * 100) : 0;
                  const pctColor = pct > 30 ? 'var(--color-success)' : pct > 0 ? 'var(--color-warning)' : 'var(--color-danger)';
                  return (
                    <div key={type} style={{ background: 'var(--color-bg-sunken)', borderRadius: 'var(--radius-sm)', padding: '8px 10px' }}>
                      <p className="hint-text" style={{ fontSize: '0.65rem', margin: 0 }}>{type}</p>
                      <p style={{ fontSize: '1rem', fontWeight: 800, margin: '2px 0', color: pctColor }}>
                        {avail}<span className="hint-text" style={{ fontWeight: 400 }}>/{total}</span>
                      </p>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${pct}%`, background: pctColor }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="section-title" style={{ marginBottom: '6px' }}>Blood Bank</p>
              <div className="panel-row wrap" style={{ gap: '4px', marginBottom: '10px' }}>
                {(hospitalDetail.blood || []).map(b => (
                  <span key={b.blood_id} style={{
                    padding: '2px 7px', borderRadius: 20, fontSize: '0.65rem', fontWeight: 700,
                    background: b.units_available > 0 ? 'var(--color-success-tint)' : 'var(--color-danger-tint)',
                    color: b.units_available > 0 ? 'var(--color-success)' : 'var(--color-danger)',
                    border: `1px solid ${b.units_available > 0 ? 'var(--color-success)' : 'var(--color-danger)'}44`,
                  }}>
                    {b.blood_group}: {b.units_available}u
                  </span>
                ))}
                {(hospitalDetail.blood || []).length === 0 && <span className="hint-text">No blood bank data.</span>}
              </div>

              {(hospitalDetail.active_alarms || []).length > 0 && (
                <div className="alert-banner-danger">
                  <p style={{ fontWeight: 700, margin: '0 0 4px', color: 'inherit' }}>🚨 {hospitalDetail.active_alarms.length} Unacknowledged Patient Alarm(s)</p>
                  {hospitalDetail.active_alarms.map(a => (
                    <div key={a.alarm_id} className="panel-row between" style={{ marginTop: '4px' }}>
                      <span className="hint-text">
                        Score {a.severity_score}/10 · {a.bed_type_needed} · ETA {a.eta_minutes ?? '?'} min
                      </span>
                      {user?.access_level <= 3 && (
                        <button className="btn btn-sm btn-success" style={{ padding: '2px 8px', fontSize: '0.65rem' }}
                          onClick={async () => { await api.acknowledgeAlarm(a.alarm_id); fetchDetail(hospitalDetail.hospital_id); showToast('Alarm acknowledged.', 'success'); }}>
                          ✓ ACK
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── BED DASHBOARD ────────────────────────────────── */}
      {tab === 'beds' && (
        <div className="panel-stack">
          <p className="hint-text" style={{ margin: 0 }}>
            Select a hospital to view or update bed counts.
          </p>
          {hospitals.map(h => (
            <div key={h.hospital_id} className="card-glass" style={{ padding: '10px' }}>
              <div className="panel-row between" style={{ marginBottom: '6px' }}>
                <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>{h.name}</span>
                <span style={{ fontSize: '0.65rem', color: STATUS_COLOR[h.status] }}>{h.status}</span>
              </div>
              {BED_TYPES.map(type => (
                <BedRow key={type} hospitalId={h.hospital_id} bedType={type} user={user} showToast={showToast} />
              ))}
            </div>
          ))}
          {hospitals.length === 0 && <p className="hint-text">No hospitals nearby.</p>}
        </div>
      )}

      {/* ── REGISTER PATIENT ─────────────────────────────── */}
      {tab === 'register' && (
        <form onSubmit={handleRegisterPatient} className="auth-form">
          <span className="layer-group-title">Register Found / Injured Person</span>

          <div className="form-group">
            <label>Name (if known)</label>
            <input className="form-input" value={patName} onChange={e => setPatName(e.target.value)} placeholder="Unknown / John Doe" />
          </div>

          <div className="panel-grid-2">
            <div className="form-group">
              <label>Approx. Age</label>
              <input type="number" className="form-input" value={patAge} onChange={e => setPatAge(e.target.value)} placeholder="35" min="0" max="120" />
            </div>
            <div className="form-group">
              <label>Gender</label>
              <select className="form-input" value={patGender} onChange={e => setPatGender(e.target.value)}>
                <option value="UNKNOWN">Unknown</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>Current Location Type</label>
            <select className="form-input" value={patLocType} onChange={e => setPatLocType(e.target.value)}>
              <option value="SITE">Disaster Site</option>
              <option value="AMBULANCE">In Ambulance</option>
              <option value="HOSPITAL">Hospital</option>
              <option value="CAMP">Relief Camp</option>
            </select>
          </div>

          {patLocType === 'HOSPITAL' && (
            <div className="form-group">
              <label>Hospital</label>
              <select className="form-input" value={patHospital} onChange={e => setPatHospital(e.target.value)}>
                <option value="">— Select Hospital —</option>
                {hospitals.map(h => <option key={h.hospital_id} value={h.hospital_id}>{h.name}</option>)}
              </select>
            </div>
          )}

          <div className="form-group">
            <label>Worker Observations (bleeding / consciousness / breathing / trapped)</label>
            <textarea className="form-input" rows="3" value={patObservations} onChange={e => setPatObservations(e.target.value)}
              placeholder="Patient is conscious but has severe bleeding on left arm. Breathing shallow…" />
            <p className="hint-text" style={{ fontSize: '0.65rem', marginTop: '4px' }}>
              A non-binding AI checklist will be generated from this text to assist the medical professional.
            </p>
          </div>

          <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingPat}>
            {submittingPat ? 'Registering…' : 'Register Patient & Queue Assessment'}
          </button>

          {lastPatientId && (
            <div className="alert-banner-success" style={{ textAlign: 'center' }}>
              <p style={{ margin: 0, fontWeight: 700, color: 'inherit', fontSize: '0.8rem' }}>✅ Patient Registered</p>
              <p className="hint-text" style={{ marginTop: '4px' }}>
                Tracking ID: <strong style={{ color: 'var(--color-primary)' }}>{lastPatientId.anonymous_id}</strong>
              </p>
            </div>
          )}
        </form>
      )}

      {/* ── ASSESSMENT QUEUE (Human-scored triage) ───────── */}
      {tab === 'queue' && user?.access_level <= 3 && (
        <div className="panel-stack">
          <div className="alert-banner-danger">
            <p style={{ margin: 0, fontSize: '0.75rem', fontWeight: 700, color: 'inherit' }}>
              ⚕️ Medical Professional Assessment Queue
            </p>
            <p className="hint-text" style={{ marginTop: '4px', color: 'inherit' }}>
              The severity score (1–10) below MUST be assigned by a qualified medical professional. AI hints are NON-BINDING.
            </p>
          </div>

          <button className="btn btn-sm btn-secondary" onClick={fetchPending} style={{ alignSelf: 'flex-end' }}>
            🔄 Refresh Queue
          </button>

          {pendingAssessments.length === 0 && (
            <p className="empty-state" style={{ padding: '20px 0' }}>
              ✅ No pending assessments. Queue is clear.
            </p>
          )}

          {pendingAssessments.map(a => {
            const isEscalated = a.needs_escalation;
            const aiHint = a.ai_hint ? (() => { try { return JSON.parse(a.ai_hint); } catch { return null; } })() : null;
            const isScoring = scoringId === a.assessment_id;

            return (
              <div key={a.assessment_id} className="card-glass"
                style={{ padding: '12px', border: `1px solid ${isEscalated ? 'var(--color-danger)' : 'var(--color-border)'}` }}>
                <div className="panel-row between" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <p style={{ fontWeight: 700, fontSize: '0.82rem', margin: 0 }}>
                      {a.patient_name || a.anonymous_id || 'Unknown Patient'}
                    </p>
                    <p className="hint-text" style={{ fontSize: '0.68rem', margin: '2px 0 0' }}>
                      {a.age_approx ? `~${a.age_approx}y` : 'Age unknown'} · {a.gender} · by {a.worker_name}
                    </p>
                  </div>
                  {isEscalated && (
                    <span className="badge badge-open">
                      ⏰ &gt;30 MIN — ESCALATE
                    </span>
                  )}
                </div>

                {a.observations && (
                  <p className="hint-text" style={{ marginTop: '8px', lineHeight: 1.5 }}>
                    <strong>Observations:</strong> {a.observations}
                  </p>
                )}

                {/* AI Hint — NON-BINDING, collapsible */}
                {aiHint && (
                  <div style={{ marginTop: '8px' }}>
                    <button type="button"
                      className="panel-row"
                      style={{ display: 'flex', gap: '6px', background: 'rgba(249, 115, 22, 0.08)', border: '1px solid rgba(249, 115, 22, 0.25)', borderRadius: '8px', padding: '5px 10px', cursor: 'pointer', width: '100%', color: 'var(--color-warning)', fontSize: '0.7rem', fontWeight: 600 }}
                      onClick={() => setAiHintOpen(prev => ({ ...prev, [a.assessment_id]: !prev[a.assessment_id] }))}>
                      <AlertTriangle size={12} />
                      ⚠ Non-binding AI First-Aid Checklist (do NOT replace professional judgment)
                      {aiHintOpen[a.assessment_id] ? <ChevronUp size={12} style={{ marginLeft: 'auto' }} /> : <ChevronDown size={12} style={{ marginLeft: 'auto' }} />}
                    </button>
                    {aiHintOpen[a.assessment_id] && (
                      <div style={{ background: 'rgba(249, 115, 22, 0.05)', border: '1px solid rgba(249, 115, 22, 0.2)', borderRadius: '0 0 8px 8px', padding: '8px 12px' }}>
                        <p style={{ fontSize: '0.65rem', color: 'var(--color-warning)', fontWeight: 700, margin: '0 0 6px' }}>
                          {aiHint.warning}
                        </p>
                        <ul style={{ margin: 0, paddingLeft: '16px' }}>
                          {(aiHint.checklist || []).map((item, i) => (
                            <li key={i} className="hint-text" style={{ fontSize: '0.7rem', marginBottom: '4px' }}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Scoring form */}
                {isScoring ? (
                  <div className="card-sunken" style={{ marginTop: '10px', background: 'var(--color-bg-sunken)', borderRadius: '8px', padding: '10px' }}>
                    <p style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '6px' }}>
                      🩺 Assign Severity Score — Medical Professional Only
                    </p>

                    <div style={{ marginBottom: '10px' }}>
                      <div className="panel-row between" style={{ marginBottom: '4px' }}>
                        <label className="hint-text" style={{ fontSize: '0.7rem' }}>Severity Score</label>
                        <span style={{ fontSize: '1.4rem', fontWeight: 900, color: scoreColor(humanScore) }}>{humanScore}<span className="hint-text" style={{ fontWeight: 400 }}>/10</span></span>
                      </div>
                      <input type="range" min="1" max="10" value={humanScore} onChange={e => setHumanScore(parseInt(e.target.value))}
                        style={{ width: '100%', accentColor: scoreColor(humanScore) }} />
                      <div className="panel-row between hint-text" style={{ fontSize: '0.6rem' }}>
                        <span>1 — Minor</span><span>5 — Moderate</span><span>10 — Critical</span>
                      </div>
                    </div>

                    <div className="panel-grid-2" style={{ marginBottom: '8px' }}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label style={{ fontSize: '0.68rem' }}>ETA to Hospital (min)</label>
                        <input type="number" className="form-input" value={scoreEta} onChange={e => setScoreEta(e.target.value)} placeholder="e.g. 15" style={{ fontSize: '0.8rem', padding: '6px 8px' }} />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label style={{ fontSize: '0.68rem' }}>Target Hospital</label>
                        <select className="form-input" value={scoreHospital} onChange={e => setScoreHospital(e.target.value)} style={{ fontSize: '0.75rem', padding: '6px 8px' }}>
                          <option value="">Auto-select nearest</option>
                          {hospitals.map(h => <option key={h.hospital_id} value={h.hospital_id}>{h.name}</option>)}
                        </select>
                      </div>
                    </div>

                    <div className="panel-row" style={{ gap: '8px' }}>
                      <button type="button" className="btn btn-sm btn-danger" style={{ flex: 1 }}
                        disabled={submittingScore}
                        onClick={() => handleScoreSubmit(a.assessment_id)}>
                        {submittingScore ? 'Saving…' : `Submit Score: ${humanScore}/10`}
                      </button>
                      <button type="button" className="btn btn-sm btn-secondary"
                        onClick={() => setScoringId(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="btn btn-sm btn-primary" style={{ marginTop: '10px', width: '100%' }}
                    onClick={() => { setScoringId(a.assessment_id); setHumanScore(5); setScoreEta(''); setScoreHospital(''); }}>
                    🩺 Score This Patient
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Inline bed row component for the Beds tab
function BedRow({ hospitalId, bedType, user, showToast }) {
  const [bed, setBed] = useState(null);
  const [editing, setEditing] = useState(false);
  const [total, setTotal] = useState('');
  const [available, setAvailable] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.getHospitalBeds(hospitalId).then(res => {
      if (res.success) {
        const found = (res.data || []).find(b => b.bed_type === bedType);
        if (found) { setBed(found); setTotal(found.total); setAvailable(found.available); }
      }
    });
  }, [hospitalId, bedType]);

  async function save() {
    setSaving(true);
    const res = await api.updateBeds(hospitalId, { bed_type: bedType, total: parseInt(total), available: parseInt(available) });
    if (res.success) { showToast(`${bedType} beds updated.`, 'success'); setEditing(false); }
    else showToast(res.error || 'Failed to update.', 'error');
    setSaving(false);
  }

  const pct = bed ? Math.round((bed.available / Math.max(bed.total, 1)) * 100) : 0;
  const col = pct > 30 ? 'var(--color-success)' : pct > 0 ? 'var(--color-warning)' : 'var(--color-danger)';

  return (
    <div className="panel-row" style={{ gap: '8px', marginBottom: '6px' }}>
      <span className="hint-text" style={{ fontSize: '0.68rem', width: '80px' }}>{bedType}</span>
      <div className="progress-track" style={{ flex: 1, height: '5px' }}>
        <div className="progress-fill" style={{ width: `${pct}%`, background: col }} />
      </div>
      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: col, width: '40px', textAlign: 'right' }}>
        {bed ? `${bed.available}/${bed.total}` : '—'}
      </span>
      {user?.access_level <= 3 && (
        editing ? (
          <div className="panel-row" style={{ gap: '4px' }}>
            <input type="number" value={available} onChange={e => setAvailable(e.target.value)} style={{ width: '40px', fontSize: '0.7rem', padding: '2px 4px', background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 4, color: 'var(--color-text-primary)' }} />
            <span className="hint-text" style={{ fontSize: '0.7rem' }}>/</span>
            <input type="number" value={total} onChange={e => setTotal(e.target.value)} style={{ width: '40px', fontSize: '0.7rem', padding: '2px 4px', background: 'var(--color-bg)', border: '1px solid var(--color-border)', borderRadius: 4, color: 'var(--color-text-primary)' }} />
            <button onClick={save} disabled={saving} style={{ fontSize: '0.65rem', padding: '2px 6px', background: '#1a7f3722', color: '#1a7f37', border: '1px solid #1a7f3744', borderRadius: 4, cursor: 'pointer' }}>✓</button>
            <button onClick={() => setEditing(false)} style={{ fontSize: '0.65rem', padding: '2px 6px', background: 'transparent', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer' }}>✕</button>
          </div>
        ) : (
          <button onClick={() => setEditing(true)} style={{ fontSize: '0.65rem', padding: '2px 6px', background: 'transparent', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)', borderRadius: 4, cursor: 'pointer' }}>Edit</button>
        )
      )}
    </div>
  );
}
