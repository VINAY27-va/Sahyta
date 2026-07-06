/**
 * SAHYTA — NGO Portal & Task Deduplication Dashboard (Phase 5)
 */

import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { Shield, Sparkles, Check, X, AlertTriangle, Package, MapPin, Heart } from 'lucide-react';

const SKILLS = ['MEDICAL_SUPPORT', 'RESCUE_BOAT', 'RATION_DISTRIBUTION', 'ROOFING_SHELTER', 'AMBULANCE'];

export default function NgoIntegration({ user, showToast, mapCenter }) {
  const [tab, setTab] = useState('browse');

  // Browse list
  const [ngos, setNgos] = useState([]);
  const [loading, setLoading] = useState(false);

  // NGO Registration
  const [name, setName] = useState('');
  const [regNum, setRegNum] = useState('');
  const [capabilities, setCapabilities] = useState([]);
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [registeredId, setRegisteredId] = useState(null);
  const [submittingReg, setSubmittingReg] = useState(false);

  // NGO resources
  const [selectedNgo, setSelectedNgo] = useState(null);
  const [resources, setResources] = useState([]);
  const [resType, setResType] = useState('MEDICINE');
  const [resQty, setResQty] = useState('');
  const [resLoc, setResLoc] = useState('');
  const [submittingResource, setSubmittingResource] = useState(false);

  // Overlap duplicates board
  const [overlaps, setOverlaps] = useState([]);
  const [overlapLoading, setOverlapLoading] = useState(false);

  const lat = mapCenter?.lat || 20.5937;
  const lng = mapCenter?.lng || 78.9629;

  useEffect(() => {
    if (tab === 'browse') fetchNgos();
    if (tab === 'overlaps') fetchOverlaps();
  }, [tab]);

  async function fetchNgos() {
    setLoading(true);
    try {
      const res = await api.listNgos();
      if (res.success) setNgos(res.data || []);
    } catch {}
    setLoading(false);
  }

  async function fetchOverlaps() {
    setOverlapLoading(true);
    try {
      const res = await api.getTaskOverlaps();
      if (res.success) setOverlaps(res.data.overlaps || []);
    } catch {}
    setOverlapLoading(false);
  }

  async function handleRegisterNgo(e) {
    e.preventDefault();
    setSubmittingReg(true);
    try {
      const res = await api.registerNgo({
        name,
        registration_number: regNum,
        capabilities,
        coverage_area: { type: 'Point', coordinates: [lng, lat] },
        contact_name: contactName,
        contact_phone: phone,
        contact_email: email
      });
      if (res.success) {
        showToast('NGO registered. Pending Master Admin verification.', 'success');
        setRegisteredId(res.data.ngo_id);
      } else {
        showToast(res.error || 'Failed to register NGO.', 'error');
      }
    } catch {
      showToast('Error registering NGO.', 'error');
    }
    setSubmittingReg(false);
  }

  async function handleVerify(id, status) {
    try {
      const res = await api.verifyNgo(id, status);
      if (res.success) {
        showToast(`NGO ${status} successfully.`, 'success');
        fetchNgos();
      } else {
        showToast(res.error || 'Verification failed.', 'error');
      }
    } catch {
      showToast('Error verifying NGO.', 'error');
    }
  }

  async function selectNgo(ngo) {
    setSelectedNgo(ngo);
    setResources([]);
    try {
      const res = await api.getNgoResources(ngo.ngo_id);
      if (res.success) setResources(res.data || []);
      else if (res.status === 403) showToast('Access Denied. NGO verification is pending.', 'error');
    } catch {
      showToast('Ngo is pending verification.', 'error');
    }
  }

  async function handleAddResource(e) {
    e.preventDefault();
    if (!resQty) return;
    setSubmittingResource(true);
    try {
      const res = await api.addNgoResource(selectedNgo.ngo_id, {
        resource_type: resType,
        quantity: parseInt(resQty),
        location: resLoc || 'Relief HQ',
        lat,
        lng
      });
      if (res.success) {
        showToast('Resource added successfully.', 'success');
        setResQty(''); setResLoc('');
        selectNgo(selectedNgo);
      } else {
        showToast(res.error || 'Failed to add resource.', 'error');
      }
    } catch {
      showToast('Error saving resource.', 'error');
    }
    setSubmittingResource(false);
  }

  function toggleCapability(cap) {
    setCapabilities(prev =>
      prev.includes(cap) ? prev.filter(c => c !== cap) : [...prev, cap]
    );
  }

  return (
    <div className="panel-stack">
      {/* Tab select */}
      <div className="auth-tabs" style={{ marginBottom: '4px' }}>
        {[
          { id: 'browse', label: '👥 NGOs list' },
          { id: 'register', label: '➕ Register NGO' },
          { id: 'overlaps', label: '⚠ Overlap Warnings' }
        ].map(t => (
          <button key={t.id} type="button" className={`auth-tab ${tab === t.id ? 'active' : ''} panel-tab-compact`}
            onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── BROWSE LIST & VERIFICATION ──────────────────── */}
      {tab === 'browse' && (
        <div className="panel-stack" style={{ gap: '10px' }}>
          {loading && <p className="hint-text">Loading NGOs…</p>}
          {!loading && ngos.length === 0 && <p className="hint-text" style={{ textAlign: 'center' }}>No NGOs registered.</p>}

          {!selectedNgo ? (
            ngos.map(n => (
              <div key={n.ngo_id} className="card-glass" style={{ padding: '12px' }}>
                <div className="panel-row between" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>{n.name}</span>
                    <p className="hint-text" style={{ fontSize: '0.65rem', margin: '2px 0 0' }}>Reg: {n.registration_number || 'None'}</p>
                  </div>
                  <span style={{
                    fontSize: '0.62rem', fontWeight: 700, padding: '2px 6px', borderRadius: 20,
                    color: n.verification_status === 'VERIFIED' ? 'var(--color-success)' : n.verification_status === 'REJECTED' ? 'var(--color-danger)' : 'var(--color-warning)',
                    background: (n.verification_status === 'VERIFIED' ? 'var(--color-success-tint)' : n.verification_status === 'REJECTED' ? 'var(--color-danger-tint)' : 'var(--color-warning-tint)')
                  }}>{n.verification_status}</span>
                </div>

                <div className="panel-row wrap" style={{ gap: '4px', margin: '6px 0' }}>
                  {(n.capabilities || []).map(c => (
                    <span key={c} style={{ fontSize: '0.58rem', background: 'var(--color-bg-sunken)', padding: '1px 6px', borderRadius: 10, color: 'var(--color-text-secondary)' }}>{c}</span>
                  ))}
                </div>

                <div className="panel-row" style={{ gap: '6px', marginTop: '8px' }}>
                  <button className="btn btn-sm" style={{ fontSize: '0.65rem' }} onClick={() => selectNgo(n)}>
                    View Resources
                  </button>
                  {user?.access_level === 1 && n.verification_status === 'PENDING' && (
                    <>
                      <button className="btn btn-sm btn-success" style={{ padding: '4px 10px', fontSize: '0.65rem' }}
                        onClick={() => handleVerify(n.ngo_id, 'VERIFIED')}>
                        Verify
                      </button>
                      <button className="btn btn-sm btn-danger" style={{ padding: '4px 10px', fontSize: '0.65rem' }}
                        onClick={() => handleVerify(n.ngo_id, 'REJECTED')}>
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="card-glass" style={{ padding: '14px' }}>
              <div className="panel-row between" style={{ marginBottom: '10px' }}>
                <span style={{ fontWeight: 800, fontSize: '0.9rem' }}>{selectedNgo.name}</span>
                <button className="btn btn-sm btn-secondary" style={{ padding: '2px 8px' }} onClick={() => setSelectedNgo(null)}>Close</button>
              </div>

              {selectedNgo.verification_status !== 'VERIFIED' ? (
                <div style={{ background: 'rgba(249, 115, 22, 0.08)', border: '1px solid rgba(249, 115, 22, 0.25)', borderRadius: '8px', padding: '12px', textAlign: 'center' }}>
                  <Shield size={20} style={{ color: 'var(--color-warning)', margin: '0 auto 6px' }} />
                  <p style={{ margin: 0, fontWeight: 700, fontSize: '0.8rem', color: 'var(--color-warning)' }}>Verification Pending</p>
                  <p className="hint-text" style={{ marginTop: '4px' }}>
                    NGO capabilities and resources are locked until verified by Master Admin.
                  </p>
                </div>
              ) : (
                <>
                  <span className="layer-group-title">Resources Stock</span>
                  <div className="panel-stack" style={{ gap: '6px', marginBottom: '12px' }}>
                    {resources.map(r => (
                      <div key={r.ngo_resource_id} className="panel-row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--color-border)' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{r.resource_type}</span>
                        <span style={{ fontSize: '0.75rem', color: 'var(--color-primary)', fontWeight: 700 }}>{r.quantity} qty</span>
                      </div>
                    ))}
                    {resources.length === 0 && <p className="hint-text">No resources declared.</p>}
                  </div>

                  {/* Add resource form */}
                  {user?.organization_id === selectedNgo.ngo_id && (
                    <form onSubmit={handleAddResource} className="auth-form" style={{ borderTop: '1px solid var(--color-border)', paddingTop: '10px' }}>
                      <span className="layer-group-title">Add Stock Resource</span>
                      <div className="panel-grid-2" style={{ gap: '8px' }}>
                        <div className="form-group">
                          <label>Type</label>
                          <select className="form-input" value={resType} onChange={e => setResType(e.target.value)}>
                            <option value="MEDICINE">Medicine</option>
                            <option value="FOOD_RATIONS">Food Rations</option>
                            <option value="BLANKETS">Blankets</option>
                            <option value="BOAT">Rescue Boat</option>
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Quantity</label>
                          <input type="number" className="form-input" value={resQty} onChange={e => setResQty(e.target.value)} placeholder="50" min="1" required />
                        </div>
                      </div>
                      <div className="form-group">
                        <label>Storage / Location Name</label>
                        <input className="form-input" value={resLoc} onChange={e => setResLoc(e.target.value)} placeholder="Relief Camp A Warehouse" />
                      </div>
                      <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingResource}>
                        Save Resource
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── REGISTER NGO ─────────────────────────────────── */}
      {tab === 'register' && (
        registeredId ? (
          <div className="alert-banner-success" style={{ textAlign: 'center', padding: '20px' }}>
            <p style={{ fontSize: '1.5rem', margin: '0 0 6px' }}>✅</p>
            <p style={{ fontWeight: 700, margin: 0, color: 'inherit' }}>NGO Registered Successfully</p>
            <p className="hint-text" style={{ fontSize: '0.72rem', marginTop: '4px', color: 'inherit' }}>Ref ID: {registeredId}</p>
            <p className="hint-text" style={{ fontSize: '0.68rem', color: 'inherit' }}>Awaiting Master Admin verification status update.</p>
          </div>
        ) : (
          <form onSubmit={handleRegisterNgo} className="auth-form">
            <span className="layer-group-title">Register NGO Entity</span>

            <div className="form-group">
              <label>NGO Name *</label>
              <input className="form-input" value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. Seva Bharat Relief Foundation" />
            </div>

            <div className="form-group">
              <label>Registration Number</label>
              <input className="form-input" value={regNum} onChange={e => setRegNum(e.target.value)} placeholder="NGO-MH-2024-XXXX" />
            </div>

            <div className="form-group">
              <label>Contact Person Name</label>
              <input className="form-input" value={contactName} onChange={e => setContactName(e.target.value)} placeholder="Name of rep" />
            </div>

            <div className="panel-grid-2">
              <div className="form-group">
                <label>Phone</label>
                <input type="tel" className="form-input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 XXXXX XXXXX" />
              </div>
              <div className="form-group">
                <label>Email</label>
                <input type="email" className="form-input" value={email} onChange={e => setEmail(e.target.value)} placeholder="contact@ngo.org" />
              </div>
            </div>

            <div>
              <label className="section-title" style={{ display: 'block', marginBottom: '6px' }}>NGO Capability Focus</label>
              <div className="panel-row wrap" style={{ gap: '6px' }}>
                {SKILLS.map(cap => (
                  <button key={cap} type="button"
                    className={`skill-chip-toggle ${capabilities.includes(cap) ? 'active' : ''}`}
                    style={{ fontSize: '0.68rem' }}
                    onClick={() => toggleCapability(cap)}>
                    {cap.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingReg} style={{ marginTop: 8 }}>
              {submittingReg ? 'Registering…' : 'Register NGO'}
            </button>
          </form>
        )
      )}

      {/* ── OVERLAPS / DEDUPLICATION ─────────────────────── */}
      {tab === 'overlaps' && (
        <div className="panel-stack" style={{ gap: '10px' }}>
          <div style={{ background: 'rgba(249, 115, 22, 0.08)', border: '1px solid rgba(249, 115, 22, 0.25)', borderRadius: '8px', padding: '10px' }}>
            <p style={{ margin: 0, fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-warning)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <AlertTriangle size={14} /> Deduplication Service (Proximity Alert)
            </p>
            <p className="hint-text" style={{ marginTop: '4px' }}>
              Identifies active tasks of the same type within 500 meters of each other to optimize responder coverage.
            </p>
          </div>

          <button className="btn btn-sm btn-secondary" onClick={fetchOverlaps} style={{ alignSelf: 'flex-end' }}>
            Check Overlaps
          </button>

          {overlapLoading && <p className="hint-text">Analyzing tasks…</p>}
          {!overlapLoading && overlaps.length === 0 && (
            <p className="empty-state" style={{ padding: '20px' }}>
              ✅ No overlapping duplicate tasks detected.
            </p>
          )}

          {overlaps.map((o, idx) => (
            <div key={idx} className="card-glass panel-stack" style={{ padding: '12px', border: '1px solid rgba(249, 115, 22, 0.25)', gap: '8px' }}>
              <div className="panel-row between" style={{ marginBottom: '4px' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--color-warning)' }}>{o.task_type} DUPLICATE WARNING</span>
                <span className="hint-text" style={{ fontSize: '0.65rem' }}>{o.distance_meters}m apart</span>
              </div>
              <div className="panel-grid-2 hint-text" style={{ gap: '10px', fontSize: '0.72rem' }}>
                <div style={{ background: 'var(--color-bg-sunken)', padding: '6px', borderRadius: '6px' }}>
                  <p style={{ margin: 0, fontWeight: 700, color: 'var(--color-text-primary)' }}>Task A</p>
                  <p style={{ margin: '2px 0 0' }}>{o.task_a.title}</p>
                </div>
                <div style={{ background: 'var(--color-bg-sunken)', padding: '6px', borderRadius: '6px' }}>
                  <p style={{ margin: 0, fontWeight: 700, color: 'var(--color-text-primary)' }}>Task B</p>
                  <p style={{ margin: '2px 0 0' }}>{o.task_b.title}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
