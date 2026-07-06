/**
 * SAHYTA — Family Reconnect Panel (Phase 4)
 * Tabs: Report Missing | Found Persons Board | Track By ID | I Am Safe
 */

import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { Search, UserX, CheckCircle, Heart, MapPin, Clock, Link } from 'lucide-react';

const CONDITION_COLOR = { HEALTHY: '#1a7f37', INJURED: '#c2410c', CRITICAL: '#d92d20' };
const CONDITION_BG   = { HEALTHY: '#1a7f3715', INJURED: '#c2410c15', CRITICAL: '#d92d2015' };

export default function FamilyReconnect({ user, showToast, mapCenter }) {
  const [tab, setTab] = useState('board');

  // Found board
  const [foundList, setFoundList] = useState([]);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardFilter, setBoardFilter] = useState('');

  // Track by ID
  const [trackInput, setTrackInput] = useState('');
  const [trackResult, setTrackResult] = useState(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');

  // Report missing form
  const [misName, setMisName] = useState('');
  const [misAge, setMisAge] = useState('');
  const [misGender, setMisGender] = useState('UNKNOWN');
  const [misLocation, setMisLocation] = useState('');
  const [misDesc, setMisDesc] = useState('');
  const [misPhone, setMisPhone] = useState('');
  const [submittingMissing, setSubmittingMissing] = useState(false);
  const [missingSuccess, setMissingSuccess] = useState(null);

  // Report found (Level 3 workers)
  const [fndName, setFndName] = useState('');
  const [fndAge, setFndAge] = useState('');
  const [fndGender, setFndGender] = useState('UNKNOWN');
  const [fndDesc, setFndDesc] = useState('');
  const [fndCondition, setFndCondition] = useState('HEALTHY');
  const [fndDestType, setFndDestType] = useState('HOSPITAL');
  const [fndDestName, setFndDestName] = useState('');
  const [submittingFound, setSubmittingFound] = useState(false);
  const [foundSuccess, setFoundSuccess] = useState(null);

  // Safe status
  const [safeName, setSafeName] = useState(user?.name || '');
  const [safeMsg, setSafeMsg] = useState('');
  const [safePhone, setSafePhone] = useState('');
  const [submittingSafe, setSubmittingSafe] = useState(false);

  // Match confirmation (Level 4)
  const [matchCandidates, setMatchCandidates] = useState([]);
  const [selectedFoundForMatch, setSelectedFoundForMatch] = useState(null);

  const lat = mapCenter?.lat || 20.5937;
  const lng = mapCenter?.lng || 78.9629;

  useEffect(() => {
    if (tab === 'board') fetchBoard();
  }, [tab]);

  async function fetchBoard() {
    setBoardLoading(true);
    try {
      const res = await api.getBoardFound();
      if (res.success) setFoundList(res.data || []);
    } catch {}
    setBoardLoading(false);
  }

  async function trackById() {
    if (!trackInput.trim()) return;
    setTrackLoading(true);
    setTrackResult(null);
    setTrackError('');
    try {
      const res = await api.getFoundByTrackingId(trackInput.trim());
      if (res.success) setTrackResult(res.data);
      else setTrackError('No person found with this tracking ID.');
    } catch { setTrackError('Error looking up tracking ID.'); }
    setTrackLoading(false);
  }

  async function handleReportMissing(e) {
    e.preventDefault();
    setSubmittingMissing(true);
    try {
      const res = await api.reportMissing({
        name: misName, age_approx: misAge ? parseInt(misAge) : null,
        gender: misGender, last_seen_location: misLocation,
        last_seen_lat: lat, last_seen_lng: lng,
        description: misDesc, contact_phone: misPhone,
      });
      if (res.success) {
        setMissingSuccess(res.data.missing_id);
        showToast('Missing person report filed.', 'success');
        setMisName(''); setMisAge(''); setMisGender('UNKNOWN'); setMisLocation(''); setMisDesc(''); setMisPhone('');
      } else showToast(res.error || 'Failed to report.', 'error');
    } catch { showToast('Error filing report.', 'error'); }
    setSubmittingMissing(false);
  }

  async function handleReportFound(e) {
    e.preventDefault();
    setSubmittingFound(true);
    try {
      const res = await api.reportFound({
        name: fndName || null, age_approx: fndAge ? parseInt(fndAge) : null,
        gender: fndGender, description: fndDesc, condition: fndCondition,
        found_at_lat: lat, found_at_lng: lng,
        destination_type: fndDestType, destination_name: fndDestName || null,
      });
      if (res.success) {
        setFoundSuccess(res.data);
        showToast(`Found person reported. Tracking ID: ${res.data.tracking_id}`, 'success');
        setFndName(''); setFndAge(''); setFndGender('UNKNOWN'); setFndDesc(''); setFndDestName('');
        if (res.data.match_candidates?.length > 0) {
          setMatchCandidates(res.data.match_candidates);
          setSelectedFoundForMatch(res.data.found_id);
        }
      } else showToast(res.error || 'Failed to report.', 'error');
    } catch { showToast('Error reporting found person.', 'error'); }
    setSubmittingFound(false);
  }

  async function handleConfirmMatch(foundId, missingId) {
    try {
      const res = await api.confirmMatch(foundId, missingId);
      if (res.success) {
        showToast('Match confirmed! Family notification sent.', 'success');
        setMatchCandidates([]);
        setSelectedFoundForMatch(null);
      } else showToast(res.error || 'Failed to confirm match.', 'error');
    } catch { showToast('Error confirming match.', 'error'); }
  }

  async function handleMarkSafe(e) {
    e.preventDefault();
    setSubmittingSafe(true);
    try {
      const res = await api.markSafe({ name: safeName, phone: safePhone, message: safeMsg, lat, lng });
      if (res.success) showToast('Safe status broadcast recorded!', 'success');
      else showToast(res.error || 'Failed.', 'error');
    } catch { showToast('Error marking safe.', 'error'); }
    setSubmittingSafe(false);
  }

  const filtered = foundList.filter(p =>
    !boardFilter || (p.name || '').toLowerCase().includes(boardFilter.toLowerCase()) ||
    (p.tracking_id || '').toLowerCase().includes(boardFilter.toLowerCase()) ||
    (p.description || '').toLowerCase().includes(boardFilter.toLowerCase())
  );  return (
    <div className="panel-stack">

      {/* Tabs */}
      <div className="auth-tabs" style={{ marginBottom: '4px' }}>
        {[
          { id: 'board', label: '📋 Found Board' },
          { id: 'track', label: '🔍 Track ID' },
          { id: 'missing', label: '🔴 Report Missing' },
          ...(user?.access_level <= 3 ? [{ id: 'report_found', label: '📍 Report Found' }] : []),
          { id: 'safe', label: '✅ I\'m Safe' },
        ].map(t => (
          <button key={t.id} type="button" className={`auth-tab ${tab === t.id ? 'active' : ''} panel-tab-compact`}
            onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── FOUND PERSONS BOARD ─────────────────────────── */}
      {tab === 'board' && (
        <div className="panel-stack" style={{ gap: '10px' }}>
          <input className="form-input" placeholder="Search by name or tracking ID…" value={boardFilter}
            onChange={e => setBoardFilter(e.target.value)} style={{ fontSize: '0.8rem' }} />
          <button className="btn btn-sm btn-secondary" onClick={fetchBoard} style={{ alignSelf: 'flex-end' }}>
            🔄 Refresh Board
          </button>

          {boardLoading && <p className="hint-text">Loading…</p>}
          {!boardLoading && filtered.length === 0 && (
            <p className="empty-state" style={{ padding: '20px' }}>
              No found persons on the board yet.
            </p>
          )}

          <div className="panel-grid-2" style={{ gap: '8px' }}>
            {filtered.map(p => (
              <div key={p.found_id} className="card-glass" style={{ padding: '10px', border: `1px solid ${CONDITION_COLOR[p.condition] || '#444'}33` }}>
                <div style={{ width: '100%', aspectRatio: '1', background: 'var(--color-bg-sunken)', borderRadius: 8, marginBottom: '6px', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {p.photo_url
                    ? <img src={p.photo_url} alt="Found person" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <span style={{ fontSize: '2rem' }}>👤</span>}
                </div>
                <p style={{ fontWeight: 700, fontSize: '0.78rem', margin: 0 }}>{p.name || 'Unknown'}</p>
                <p className="hint-text" style={{ fontSize: '0.65rem', margin: '2px 0' }}>
                  {p.age_approx ? `~${p.age_approx}y` : ''} {p.gender !== 'UNKNOWN' ? `· ${p.gender}` : ''}
                </p>
                <span style={{
                  display: 'inline-block', fontSize: '0.6rem', fontWeight: 700,
                  padding: '1px 6px', borderRadius: 20, marginBottom: '4px',
                  color: CONDITION_COLOR[p.condition], background: CONDITION_BG[p.condition],
                }}>{p.condition}</span>
                <p className="hint-text" style={{ fontSize: '0.62rem', margin: 0 }}>
                  📍 {p.destination_name || p.destination_type || 'Location unknown'}
                </p>
                <p style={{ fontSize: '0.6rem', color: 'var(--color-primary)', margin: '4px 0 0', fontWeight: 700 }}>
                  ID: {p.tracking_id}
                </p>
                {p.status === 'REUNITED' && (
                  <span style={{ fontSize: '0.62rem', color: 'var(--color-success)', fontWeight: 700 }}>✅ Reunited</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── TRACK BY ID ──────────────────────────────────── */}
      {tab === 'track' && (
        <div className="panel-stack" style={{ gap: '10px' }}>
          <p className="hint-text" style={{ margin: 0 }}>
            Enter the tracking ID to see the current status of a found person.
          </p>
          <div className="panel-row" style={{ gap: '8px' }}>
            <input className="form-input" placeholder="SAHYTA-FOUND-2024-00001" value={trackInput}
              onChange={e => setTrackInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && trackById()}
              style={{ flex: 1, fontSize: '0.8rem' }} />
            <button className="btn btn-primary btn-sm" onClick={trackById} disabled={trackLoading}>
              {trackLoading ? '…' : <Search size={14} />}
            </button>
          </div>
          {trackError && <p style={{ color: 'var(--color-danger)', fontSize: '0.78rem' }}>{trackError}</p>}
          {trackResult && (
            <div className="card-glass" style={{ padding: '14px' }}>
              <div className="panel-row" style={{ gap: '12px', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ width: 60, height: 60, borderRadius: 10, background: 'var(--color-bg-sunken)', overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {trackResult.photo_url ? <img src={trackResult.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: '1.8rem' }}>👤</span>}
                </div>
                <div>
                  <p style={{ fontWeight: 800, fontSize: '0.9rem', margin: 0 }}>{trackResult.name || 'Unknown Person'}</p>
                  <p className="hint-text" style={{ fontSize: '0.7rem', margin: '2px 0 0' }}>
                    {trackResult.age_approx ? `~${trackResult.age_approx}y` : ''} {trackResult.gender !== 'UNKNOWN' ? `· ${trackResult.gender}` : ''}
                  </p>
                  <span style={{
                    fontSize: '0.65rem', fontWeight: 700, padding: '2px 8px', borderRadius: 20,
                    color: CONDITION_COLOR[trackResult.condition], background: CONDITION_BG[trackResult.condition],
                  }}>{trackResult.condition}</span>
                </div>
              </div>
              <div className="panel-stack" style={{ gap: '5px' }}>
                <p style={{ margin: 0, fontSize: '0.75rem' }}>
                  <strong>📍 Destination:</strong> {trackResult.destination_name || trackResult.destination_type || '—'}
                </p>
                <p style={{ margin: 0, fontSize: '0.75rem' }}>
                  <strong>🕒 Found at:</strong> {new Date(trackResult.found_at).toLocaleString()}
                </p>
                <p style={{ margin: 0, fontSize: '0.75rem' }}>
                  <strong>Status:</strong> <span style={{ color: trackResult.status === 'REUNITED' ? 'var(--color-success)' : 'var(--color-primary)' }}>{trackResult.status}</span>
                </p>
                {trackResult.description && <p className="hint-text" style={{ margin: 0, fontSize: '0.72rem' }}>{trackResult.description}</p>}
              </div>
              <p style={{ fontSize: '0.65rem', color: 'var(--color-primary)', fontWeight: 700, margin: '8px 0 0' }}>
                Tracking ID: {trackResult.tracking_id}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── REPORT MISSING ───────────────────────────────── */}
      {tab === 'missing' && (
        <form onSubmit={handleReportMissing} className="auth-form">
          <span className="layer-group-title">Report Missing Person</span>
          <p className="hint-text">
            This will be broadcast to SAHYTA responders and matched against found persons.
          </p>

          <div className="form-group">
            <label>Full Name *</label>
            <input className="form-input" value={misName} onChange={e => setMisName(e.target.value)} required placeholder="e.g. Ravi Kumar" />
          </div>
          <div className="panel-grid-2">
            <div className="form-group">
              <label>Approx. Age</label>
              <input type="number" className="form-input" value={misAge} onChange={e => setMisAge(e.target.value)} placeholder="35" />
            </div>
            <div className="form-group">
              <label>Gender</label>
              <select className="form-input" value={misGender} onChange={e => setMisGender(e.target.value)}>
                <option value="UNKNOWN">Unknown</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label>Last Seen Location</label>
            <input className="form-input" value={misLocation} onChange={e => setMisLocation(e.target.value)} placeholder="Near Shivaji Market, Pune" />
          </div>
          <div className="form-group">
            <label>Description (clothing, features)</label>
            <textarea className="form-input" rows="2" value={misDesc} onChange={e => setMisDesc(e.target.value)} placeholder="Wearing blue shirt, black trousers…" />
          </div>
          <div className="form-group">
            <label>Family Contact Phone</label>
            <input type="tel" className="form-input" value={misPhone} onChange={e => setMisPhone(e.target.value)} placeholder="+91 XXXXX XXXXX" />
          </div>
          <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingMissing}>
            {submittingMissing ? 'Filing Report…' : 'File Missing Person Report'}
          </button>
          {missingSuccess && (
            <div className="alert-banner-success" style={{ textAlign: 'center', padding: '10px' }}>
              <p style={{ margin: 0, fontWeight: 700, color: 'inherit', fontSize: '0.8rem' }}>✅ Report Filed</p>
              <p className="hint-text" style={{ marginTop: '4px', color: 'inherit' }}>Ref ID: {missingSuccess}</p>
            </div>
          )}
        </form>
      )}

      {/* ── REPORT FOUND PERSON (Level 3 Workers) ────────── */}
      {tab === 'report_found' && user?.access_level <= 3 && (
        <form onSubmit={handleReportFound} className="auth-form">
          <span className="layer-group-title">Report Found Person</span>

          <div className="form-group">
            <label>Name (if known)</label>
            <input className="form-input" value={fndName} onChange={e => setFndName(e.target.value)} placeholder="Unknown" />
          </div>
          <div className="panel-grid-2">
            <div className="form-group">
              <label>Approx. Age</label>
              <input type="number" className="form-input" value={fndAge} onChange={e => setFndAge(e.target.value)} placeholder="40" />
            </div>
            <div className="form-group">
              <label>Gender</label>
              <select className="form-input" value={fndGender} onChange={e => setFndGender(e.target.value)}>
                <option value="UNKNOWN">Unknown</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label>Physical Description</label>
            <textarea className="form-input" rows="2" value={fndDesc} onChange={e => setFndDesc(e.target.value)} placeholder="Wearing orange saree, approx 55-60 years…" />
          </div>
          <div className="panel-grid-2">
            <div className="form-group">
              <label>Condition</label>
              <select className="form-input" value={fndCondition} onChange={e => setFndCondition(e.target.value)}>
                <option value="HEALTHY">Healthy</option>
                <option value="INJURED">Injured</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
            <div className="form-group">
              <label>Taking To</label>
              <select className="form-input" value={fndDestType} onChange={e => setFndDestType(e.target.value)}>
                <option value="HOSPITAL">Hospital</option>
                <option value="CAMP">Relief Camp</option>
                <option value="SITE">Safe Site</option>
                <option value="AMBULANCE">Ambulance</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label>Destination Name</label>
            <input className="form-input" value={fndDestName} onChange={e => setFndDestName(e.target.value)} placeholder="e.g. City Civil Hospital, Camp B-7" />
          </div>
          <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingFound}>
            {submittingFound ? 'Reporting…' : 'Report Found Person'}
          </button>

          {foundSuccess && (
            <div className="alert-banner-success" style={{ textAlign: 'center', padding: '10px' }}>
              <p style={{ margin: 0, fontWeight: 700, color: 'inherit', fontSize: '0.8rem' }}>✅ Reported Successfully</p>
              <p className="hint-text" style={{ fontSize: '0.75rem', marginTop: '4px', color: 'inherit' }}>
                Tracking ID: {foundSuccess.tracking_id}
              </p>
            </div>
          )}

          {/* Match Candidates for Level 4 confirmation */}
          {matchCandidates.length > 0 && user?.access_level <= 4 && (
            <div className="panel-stack" style={{ marginTop: '8px', gap: '8px' }}>
              <p style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--color-primary)', marginBottom: '6px' }}>
                🔗 {matchCandidates.length} Possible Match(es) Found — Review &amp; Confirm
              </p>
              {matchCandidates.map(c => (
                <div key={c.missing_id} className="card-glass" style={{ padding: '10px' }}>
                  <div className="panel-row between">
                    <div>
                      <p style={{ fontWeight: 700, fontSize: '0.8rem', margin: 0 }}>{c.name}</p>
                      <p className="hint-text" style={{ fontSize: '0.68rem', margin: '2px 0 0' }}>
                        {c.age_approx ? `~${c.age_approx}y` : ''} · {c.gender} · Match: {c.match_score}%
                      </p>
                      {c.contact_phone && <p style={{ fontSize: '0.68rem', color: 'var(--color-primary)', margin: '2px 0 0' }}>📞 {c.contact_phone}</p>}
                    </div>
                    <button type="button" className="btn btn-sm btn-success" style={{ whiteSpace: 'nowrap' }}
                      onClick={() => handleConfirmMatch(selectedFoundForMatch, c.missing_id)}>
                      ✓ Confirm Match
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </form>
      )}

      {/* ── I AM SAFE ────────────────────────────────────── */}
      {tab === 'safe' && (
        <form onSubmit={handleMarkSafe} className="auth-form">
          <span className="layer-group-title">Broadcast: I Am Safe</span>
          <p className="hint-text">
            This will be recorded and visible to family members searching for you. Your current map location will be included.
          </p>
          <div className="form-group">
            <label>Your Name</label>
            <input className="form-input" value={safeName} onChange={e => setSafeName(e.target.value)} required placeholder="Your full name" />
          </div>
          <div className="form-group">
            <label>Your Phone (optional)</label>
            <input type="tel" className="form-input" value={safePhone} onChange={e => setSafePhone(e.target.value)} placeholder="+91 XXXXX XXXXX" />
          </div>
          <div className="form-group">
            <label>Message</label>
            <textarea className="form-input" rows="2" value={safeMsg} onChange={e => setSafeMsg(e.target.value)} placeholder="I am safe at the shelter near the school. Will call soon." />
          </div>
          <button type="submit" className="btn btn-primary btn-full btn-sm btn-success" disabled={submittingSafe}>
            {submittingSafe ? 'Broadcasting…' : '✅ Broadcast I Am Safe'}
          </button>
        </form>
      )}
    </div>
  );
}
