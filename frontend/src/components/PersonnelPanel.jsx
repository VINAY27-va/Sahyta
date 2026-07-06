import React, { useState, useEffect, useRef } from 'react';
import { api } from '../utils/api';
import { cachePersonnel, getPersonnelCache, cacheRoster, getRosterCache } from '../utils/idb';
import {
  X, Search, Filter, UserPlus, UserCheck, LogIn, LogOut,
  Shield, ShieldCheck, Camera, ChevronDown, RefreshCw
} from 'lucide-react';

const ROLE_COLORS = {
  RESCUER:   '#d92d20',
  MEDIC:     '#1a7f37',
  LOGISTICS: '#b45309',
  VOLUNTEER: '#1d5fc2',
  COMMS:     '#7c3aed',
};

const ROLE_LABELS = {
  RESCUER:   '🚒 Rescuer',
  MEDIC:     '🏥 Medic',
  LOGISTICS: '📦 Logistics',
  VOLUNTEER: '🤝 Volunteer',
  COMMS:     '📡 Comms',
};

/** Deterministic color from string hash */
function stringToColor(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 55%, 40%)`;
}

/** Initials avatar when no photo */
function AvatarCircle({ name, photoUrl, size = 48, verified }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('');
  const bg = stringToColor(name);

  return (
    <div className="avatar-wrapper" style={{ width: size, height: size }}>
      {photoUrl ? (
        <img
          src={photoUrl}
          alt={name}
          className="avatar-img"
          style={{ width: size, height: size }}
          onError={(e) => { e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex'; }}
        />
      ) : null}
      <div
        className="avatar-initials"
        style={{
          width: size,
          height: size,
          background: bg,
          display: photoUrl ? 'none' : 'flex',
        }}
      >
        {initials}
      </div>
      {verified && (
        <div className="avatar-verified-badge" title="Verified">
          <ShieldCheck size={12} />
        </div>
      )}
    </div>
  );
}

/** Add/Edit Person Form */
function PersonnelForm({ onClose, onSaved, showToast, user, editingPerson }) {
  const [form, setForm] = useState({
    full_name: editingPerson?.full_name || '',
    role: editingPerson?.role || 'VOLUNTEER',
    designation: editingPerson?.designation || '',
    site_assignment: editingPerson?.site_assignment || '',
    skills: (editingPerson?.skills || []).join(', '),
    certifications: (editingPerson?.certifications || []).join(', '),
  });
  const [photo, setPhoto] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('full_name', form.full_name.trim());
      formData.append('role', form.role);
      formData.append('designation', form.designation.trim());
      formData.append('site_assignment', form.site_assignment.trim());
      formData.append('skills', JSON.stringify(
        form.skills.split(',').map(s => s.trim()).filter(Boolean)
      ));
      formData.append('certifications', JSON.stringify(
        form.certifications.split(',').map(s => s.trim()).filter(Boolean)
      ));
      if (photo) formData.append('photo', photo);

      let result;
      if (editingPerson) {
        result = await api.updatePersonnel(editingPerson.person_id, formData);
      } else {
        result = await api.createPersonnel(formData);
      }

      if (result.success) {
        showToast(editingPerson ? 'Personnel record updated!' : 'Personnel record created!', 'success');
        onSaved();
        onClose();
      } else {
        showToast(result.error || 'Failed to save record.', 'error');
      }
    } catch {
      showToast('Error saving personnel record.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="personnel-form-overlay" onClick={onClose}>
      <div className="personnel-form-modal" onClick={e => e.stopPropagation()}>
        <div className="personnel-form-header">
          <h3>{editingPerson ? 'Edit Personnel' : 'Add Personnel'}</h3>
          <button className="panel-close" onClick={onClose}><X size={16} /></button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {/* Photo picker */}
          <div className="photo-picker" onClick={() => fileRef.current?.click()}>
            {photo ? (
              <img src={URL.createObjectURL(photo)} alt="Preview" className="photo-preview" />
            ) : (
              <div className="photo-picker-placeholder">
                <Camera size={24} />
                <span>Upload Photo</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>JPEG/PNG max 5MB</span>
              </div>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            style={{ display: 'none' }}
            onChange={e => setPhoto(e.target.files[0])}
          />

          <div className="form-group">
            <label>Full Name *</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Ramesh Kumar"
              value={form.full_name}
              onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))}
              required
            />
          </div>

          <div className="form-group">
            <label>Role *</label>
            <select
              className="form-input"
              value={form.role}
              onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
            >
              <option value="RESCUER">🚒 Rescuer</option>
              <option value="MEDIC">🏥 Medic</option>
              <option value="LOGISTICS">📦 Logistics</option>
              <option value="VOLUNTEER">🤝 Volunteer</option>
              <option value="COMMS">📡 Communications</option>
            </select>
          </div>

          <div className="form-group">
            <label>Designation</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Team Leader, Field Medic"
              value={form.designation}
              onChange={e => setForm(f => ({ ...f, designation: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>Site Assignment</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Zone A, Mumbai North"
              value={form.site_assignment}
              onChange={e => setForm(f => ({ ...f, site_assignment: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>Skills (comma-separated)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. First Aid, Boat Rescue, Radio"
              value={form.skills}
              onChange={e => setForm(f => ({ ...f, skills: e.target.value }))}
            />
          </div>

          <div className="form-group">
            <label>Certifications (comma-separated)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. NDRF-L1, PADI Rescue Diver"
              value={form.certifications}
              onChange={e => setForm(f => ({ ...f, certifications: e.target.value }))}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submitting}>
            {submitting ? 'Saving…' : editingPerson ? 'Update Record' : 'Create Record'}
          </button>
        </form>
      </div>
    </div>
  );
}

/** Check-in modal */
function CheckinModal({ person, onClose, onDone, showToast }) {
  const [siteName, setSiteName] = useState(person.site_assignment || '');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCheckin = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await api.checkinPersonnel(person.person_id, {
        site_name: siteName.trim(),
        notes: notes.trim() || undefined,
      });
      if (result.success) {
        const msg = result.data.already_checked_in
          ? 'Already checked in at this site.'
          : 'Checked in successfully!';
        showToast(msg, result.data.already_checked_in ? 'warning' : 'success');
        onDone();
        onClose();
      } else {
        showToast(result.error || 'Check-in failed.', 'error');
      }
    } catch {
      showToast('Error during check-in.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="personnel-form-overlay" onClick={onClose}>
      <div className="personnel-form-modal small" onClick={e => e.stopPropagation()}>
        <div className="personnel-form-header">
          <h3>Check In — {person.full_name}</h3>
          <button className="panel-close" onClick={onClose}><X size={16} /></button>
        </div>
        <form onSubmit={handleCheckin} className="auth-form">
          <div className="form-group">
            <label>Site Name *</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Zone A Medical Post"
              value={siteName}
              onChange={e => setSiteName(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label>Notes (optional)</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Night shift cover"
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submitting}>
            {submitting ? 'Checking in…' : 'Confirm Check-In'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────
// MAIN PANEL
// ─────────────────────────────────────────────────────────
export default function PersonnelPanel({ user, showToast, onClose }) {
  const [personnel, setPersonnel] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [filterSite, setFilterSite] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingPerson, setEditingPerson] = useState(null);
  const [checkinTarget, setCheckinTarget] = useState(null);
  const canManage = user?.access_level <= 2;
  const canCheckin = user?.access_level <= 3;

  useEffect(() => {
    loadPersonnel();
  }, [filterRole, filterSite]);

  const loadPersonnel = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterRole) params.set('role', filterRole);
      if (filterSite) params.set('site', filterSite);

      const result = await api.listPersonnel(params.toString());
      if (result.success) {
        setPersonnel(result.data);
        await cachePersonnel('all', result.data);
      } else {
        // Fallback to cache
        const cached = await getPersonnelCache('all');
        if (cached) {
          setPersonnel(cached);
          showToast('Showing cached personnel data.', 'warning');
        }
      }
    } catch {
      const cached = await getPersonnelCache('all');
      if (cached) setPersonnel(cached);
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (personId, action) => {
    try {
      const result = await api.verifyPersonnel(personId, action);
      if (result.success) {
        showToast(`Personnel ${action === 'REJECT' ? 'rejected' : 'verified'}!`, 'success');
        loadPersonnel();
      } else {
        showToast(result.error || 'Verification failed.', 'error');
      }
    } catch {
      showToast('Error during verification.', 'error');
    }
  };

  const handleCheckout = async (personId) => {
    try {
      const result = await api.checkoutPersonnel(personId);
      if (result.success) {
        showToast('Checked out successfully!', 'success');
        loadPersonnel();
      } else {
        showToast(result.error || 'Check-out failed.', 'error');
      }
    } catch {
      showToast('Error during check-out.', 'error');
    }
  };

  const filtered = personnel.filter(p => {
    if (search && !p.full_name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="personnel-panel">
      {/* Header */}
      <div className="personnel-panel-header">
        <h2>Personnel Roster</h2>
        <div className="personnel-header-actions">
          <button
            className="btn btn-icon"
            onClick={loadPersonnel}
            title="Refresh"
          >
            <RefreshCw size={16} />
          </button>
          {canManage && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => { setEditingPerson(null); setShowForm(true); }}
            >
              <UserPlus size={14} />
              Add Person
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="personnel-filters">
        <div className="search-input-wrapper">
          <Search size={14} />
          <input
            type="text"
            placeholder="Search by name..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="personnel-search"
          />
        </div>
        <select
          className="form-input personnel-filter-select"
          value={filterRole}
          onChange={e => setFilterRole(e.target.value)}
        >
          <option value="">All Roles</option>
          <option value="RESCUER">🚒 Rescuer</option>
          <option value="MEDIC">🏥 Medic</option>
          <option value="LOGISTICS">📦 Logistics</option>
          <option value="VOLUNTEER">🤝 Volunteer</option>
          <option value="COMMS">📡 Comms</option>
        </select>
      </div>

      {/* Stats bar */}
      <div className="personnel-stats">
        {Object.entries(ROLE_COLORS).map(([role, color]) => {
          const count = personnel.filter(p => p.role === role).length;
          if (count === 0) return null;
          return (
            <span key={role} className="personnel-stat-chip" style={{ borderColor: color }}>
              <span style={{ color }}>{count}</span> {role}
            </span>
          );
        })}
      </div>

      {/* List */}
      <div className="personnel-list">
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <div className="spinner" />
            <p style={{ color: 'var(--color-text-secondary)', marginTop: 12, fontSize: '0.85rem' }}>
              Loading roster...
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state" style={{ padding: '40px 20px' }}>
            <UserCheck size={36} />
            <p>No personnel records found.</p>
            {canManage && (
              <button
                className="btn btn-primary btn-sm"
                style={{ marginTop: 12 }}
                onClick={() => { setEditingPerson(null); setShowForm(true); }}
              >
                Add First Person
              </button>
            )}
          </div>
        ) : (
          filtered.map((person) => (
            <div key={person.person_id} className="personnel-card">
              <div className="personnel-card-left">
                <AvatarCircle
                  name={person.full_name}
                  photoUrl={person.photo_thumb_url}
                  size={52}
                  verified={person.verification_status === 'VERIFIED'}
                />
              </div>

              <div className="personnel-card-body">
                <div className="personnel-card-name">
                  {person.full_name}
                  {person.verification_status === 'VERIFIED' && (
                    <span className="verification-badge verified" title="Verified Personnel">
                      <ShieldCheck size={12} />
                    </span>
                  )}
                  {person.verification_status === 'PENDING' && (
                    <span className="verification-badge pending" title="Pending Verification">
                      <Shield size={12} />
                    </span>
                  )}
                </div>

                <div className="personnel-card-role" style={{ color: ROLE_COLORS[person.role] }}>
                  {ROLE_LABELS[person.role]}
                  {person.designation && <span className="designation-chip"> · {person.designation}</span>}
                </div>

                {person.site_assignment && (
                  <div className="personnel-card-site">
                    📍 {person.site_assignment}
                  </div>
                )}

                {/* Skills chips */}
                {person.skills && person.skills.length > 0 && (
                  <div className="skill-chips">
                    {person.skills.slice(0, 3).map((s, i) => (
                      <span key={i} className="skill-chip">{s}</span>
                    ))}
                    {person.skills.length > 3 && (
                      <span className="skill-chip muted">+{person.skills.length - 3}</span>
                    )}
                  </div>
                )}

                {/* Action buttons */}
                <div className="personnel-card-actions">
                  {canCheckin && !person.current_checkin && (
                    <button
                      className="btn btn-sm btn-secondary"
                      onClick={() => setCheckinTarget(person)}
                    >
                      <LogIn size={12} /> Check In
                    </button>
                  )}
                  {canCheckin && person.current_checkin && (
                    <button
                      className="btn btn-sm btn-danger-outline"
                      onClick={() => handleCheckout(person.person_id)}
                    >
                      <LogOut size={12} /> Check Out
                    </button>
                  )}
                  {canManage && person.verification_status === 'PENDING' && (
                    <>
                      <button
                        className="btn btn-sm btn-success"
                        onClick={() => handleVerify(person.person_id, 'VERIFY')}
                      >
                        <ShieldCheck size={12} /> Verify
                      </button>
                      <button
                        className="btn btn-sm btn-danger-outline"
                        onClick={() => handleVerify(person.person_id, 'REJECT')}
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {canManage && (
                    <button
                      className="btn btn-sm btn-ghost"
                      onClick={() => { setEditingPerson(person); setShowForm(true); }}
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modals */}
      {showForm && (
        <PersonnelForm
          onClose={() => { setShowForm(false); setEditingPerson(null); }}
          onSaved={loadPersonnel}
          showToast={showToast}
          user={user}
          editingPerson={editingPerson}
        />
      )}

      {checkinTarget && (
        <CheckinModal
          person={checkinTarget}
          onClose={() => setCheckinTarget(null)}
          onDone={loadPersonnel}
          showToast={showToast}
        />
      )}
    </div>
  );
}
