import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { useTranslation } from '../utils/i18n';
import {
  ACCESS_LEVEL_LABELS,
  ACCESS_LEVEL_COLORS,
  ACCESS_LEVEL_ICONS,
  ACCESS_LEVEL_DESCRIPTIONS,
  hasPermission,
} from '../utils/permissions';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Shield,
  ShieldCheck,
  UserCog,
  Users,
  X,
  Check,
  AlertTriangle,
} from 'lucide-react';

export default function UserManagement({ user, showToast }) {
  const { t } = useTranslation();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLevel, setFilterLevel] = useState('');
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });

  // Level change modal
  const [changingUser, setChangingUser] = useState(null);
  const [newLevel, setNewLevel] = useState(5);
  const [changingLevel, setChangingLevel] = useState(false);

  // Verify modal
  const [verifyingUserId, setVerifyingUserId] = useState(null);

  useEffect(() => {
    fetchUsers();
  }, [pagination.page, filterLevel]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      let query = `page=${pagination.page}&limit=20`;
      if (filterLevel) query += `&level=${filterLevel}`;
      if (searchQuery) query += `&search=${encodeURIComponent(searchQuery)}`;

      const result = await api.get(`/api/users?${query}`);
      if (result && result.users) {
        setUsers(result.users);
        setPagination((prev) => ({
          ...prev,
          total: result.pagination.total,
          totalPages: result.pagination.totalPages,
        }));
      }
    } catch {
      showToast('Failed to load users.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setPagination((prev) => ({ ...prev, page: 1 }));
    fetchUsers();
  };

  const handleChangeLevel = async () => {
    if (!changingUser) return;
    setChangingLevel(true);
    try {
      const result = await api.patch(`/api/users/${changingUser.user_id}/level`, {
        access_level: parseInt(newLevel),
      });
      if (result && result.user_id) {
        showToast(
          `${changingUser.name} promoted to ${ACCESS_LEVEL_LABELS[newLevel]} (Level ${newLevel}).`,
          'success'
        );
        setChangingUser(null);
        fetchUsers();
      } else {
        showToast(result?.error || 'Failed to change access level.', 'error');
      }
    } catch {
      showToast('Failed to change access level.', 'error');
    } finally {
      setChangingLevel(false);
    }
  };

  const handleVerifyUser = async (targetUserId, targetName) => {
    setVerifyingUserId(targetUserId);
    try {
      const result = await api.patch(`/api/users/${targetUserId}/verify`, {});
      if (result && result.user_id) {
        showToast(`${targetName} has been verified.`, 'success');
        fetchUsers();
      } else {
        showToast(result?.error || 'Failed to verify user.', 'error');
      }
    } catch {
      showToast('Failed to verify user.', 'error');
    } finally {
      setVerifyingUserId(null);
    }
  };

  // Guard: only Level 1 can access
  if (!hasPermission(user, 'MANAGE_USERS')) {
    return (
      <div className="admin-restricted">
        <Shield size={48} style={{ color: 'var(--color-danger)' }} />
        <h3>Access Denied</h3>
        <p>Only Master Admins (Level 1) can manage users.</p>
      </div>
    );
  }

  return (
    <div className="admin-panel">
      <div className="admin-header">
        <div className="admin-header-title">
          <UserCog size={20} />
          <h3>User Management</h3>
        </div>
        <span className="admin-count">{pagination.total} registered users</span>
      </div>

      {/* Tier Legend */}
      <div className="tier-legend">
        {[1, 2, 3, 4, 5].map((level) => (
          <div key={level} className="tier-legend-item">
            <span
              className="tier-dot"
              style={{ background: ACCESS_LEVEL_COLORS[level] }}
            />
            <span className="tier-legend-label">
              L{level} — {ACCESS_LEVEL_LABELS[level]}
            </span>
          </div>
        ))}
      </div>

      {/* Search & Filters */}
      <form className="admin-search-bar" onSubmit={handleSearch}>
        <div className="admin-search-input-wrap">
          <Search size={14} />
          <input
            type="text"
            placeholder="Search by name or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="form-input admin-search-input"
          />
        </div>
        <select
          className="form-input admin-filter-select"
          value={filterLevel}
          onChange={(e) => {
            setFilterLevel(e.target.value);
            setPagination((prev) => ({ ...prev, page: 1 }));
          }}
        >
          <option value="">All Levels</option>
          {[1, 2, 3, 4, 5].map((lv) => (
            <option key={lv} value={lv}>
              L{lv} — {ACCESS_LEVEL_LABELS[lv]}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-primary btn-sm">
          Search
        </button>
      </form>

      {/* User List */}
      <div className="admin-user-list">
        {loading ? (
          <div className="admin-loading">
            <span className="spinner" /> Loading users...
          </div>
        ) : users.length === 0 ? (
          <div className="admin-empty">
            <Users size={32} style={{ color: 'var(--color-text-secondary)' }} />
            <p>No users found.</p>
          </div>
        ) : (
          users.map((u) => (
            <div key={u.user_id} className="admin-user-card">
              <div className="admin-user-info">
                <div className="admin-user-avatar" style={{ background: ACCESS_LEVEL_COLORS[u.access_level] }}>
                  {ACCESS_LEVEL_ICONS[u.access_level]}
                </div>
                <div className="admin-user-details">
                  <div className="admin-user-name">
                    {u.name}
                    {u.is_verified === 1 && (
                      <ShieldCheck size={14} style={{ color: 'var(--color-success)' }} title="Verified" />
                    )}
                  </div>
                  <div className="admin-user-meta">
                    {u.phone && <span>📱 {u.phone}</span>}
                    {u.email && <span>✉️ {u.email}</span>}
                  </div>
                  <div className="admin-user-role-row">
                    <span
                      className="role-badge-pill"
                      style={{
                        background: `${ACCESS_LEVEL_COLORS[u.access_level]}20`,
                        color: ACCESS_LEVEL_COLORS[u.access_level],
                        borderColor: `${ACCESS_LEVEL_COLORS[u.access_level]}40`,
                      }}
                    >
                      L{u.access_level} — {ACCESS_LEVEL_LABELS[u.access_level]}
                    </span>
                    {u.organization_id && (
                      <span className="admin-org-badge">🏢 {u.organization_id}</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="admin-user-actions">
                {u.is_verified !== 1 && (
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleVerifyUser(u.user_id, u.name)}
                    disabled={verifyingUserId === u.user_id}
                    title="Verify this user"
                  >
                    {verifyingUserId === u.user_id ? (
                      <span className="spinner" />
                    ) : (
                      <>
                        <Check size={12} /> Verify
                      </>
                    )}
                  </button>
                )}
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setChangingUser(u);
                    setNewLevel(u.access_level);
                  }}
                  title="Change access level"
                >
                  <Shield size={12} /> Change Role
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="admin-pagination">
          <button
            className="btn btn-secondary btn-sm"
            disabled={pagination.page <= 1}
            onClick={() => setPagination((prev) => ({ ...prev, page: prev.page - 1 }))}
          >
            <ChevronLeft size={14} /> Prev
          </button>
          <span className="admin-page-indicator">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            className="btn btn-secondary btn-sm"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => setPagination((prev) => ({ ...prev, page: prev.page + 1 }))}
          >
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}

      {/* Change Level Modal */}
      {changingUser && (
        <div className="admin-modal-overlay" onClick={() => setChangingUser(null)}>
          <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h4>
                <Shield size={18} /> Change Access Level
              </h4>
              <button className="admin-modal-close" onClick={() => setChangingUser(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="admin-modal-body">
              <p className="admin-modal-target">
                Changing role for <strong>{changingUser.name}</strong>
              </p>
              <p className="admin-modal-current">
                Current:{' '}
                <span style={{ color: ACCESS_LEVEL_COLORS[changingUser.access_level] }}>
                  L{changingUser.access_level} — {ACCESS_LEVEL_LABELS[changingUser.access_level]}
                </span>
              </p>

              <div className="admin-level-selector">
                {[1, 2, 3, 4, 5].map((lv) => (
                  <button
                    key={lv}
                    className={`admin-level-option ${newLevel === lv ? 'selected' : ''}`}
                    style={{
                      borderColor: newLevel === lv ? ACCESS_LEVEL_COLORS[lv] : 'transparent',
                      background: newLevel === lv ? `${ACCESS_LEVEL_COLORS[lv]}15` : 'transparent',
                    }}
                    onClick={() => setNewLevel(lv)}
                  >
                    <span className="admin-level-icon">{ACCESS_LEVEL_ICONS[lv]}</span>
                    <span className="admin-level-name" style={{ color: ACCESS_LEVEL_COLORS[lv] }}>
                      L{lv} — {ACCESS_LEVEL_LABELS[lv]}
                    </span>
                    <span className="admin-level-desc">{ACCESS_LEVEL_DESCRIPTIONS[lv]}</span>
                  </button>
                ))}
              </div>

              {newLevel < changingUser.access_level && (
                <div className="admin-warning">
                  <AlertTriangle size={14} />
                  <span>
                    Promoting this user will grant additional platform privileges. This action is
                    audited.
                  </span>
                </div>
              )}
            </div>
            <div className="admin-modal-footer">
              <button className="btn btn-secondary" onClick={() => setChangingUser(null)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={handleChangeLevel}
                disabled={changingLevel || newLevel === changingUser.access_level}
              >
                {changingLevel ? (
                  <>
                    <span className="spinner" /> Updating...
                  </>
                ) : (
                  <>
                    <Check size={14} /> Confirm Change
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
