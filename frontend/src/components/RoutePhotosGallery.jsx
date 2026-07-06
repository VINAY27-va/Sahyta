import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { Calendar, Filter, Image, Check, ShieldCheck, MapPin, Eye, X } from 'lucide-react';

export default function RoutePhotosGallery({ mapBounds, user, showToast, refreshMap }) {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  
  // Filters
  const [filterStatus, setFilterStatus] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterByMapArea, setFilterByMapArea] = useState(true);

  useEffect(() => {
    fetchPhotos();
  }, [filterStatus, filterDateFrom, filterDateTo, filterByMapArea, mapBounds]);

  const fetchPhotos = async () => {
    setLoading(true);
    try {
      let queryParams = [];
      
      if (filterByMapArea && mapBounds) {
        queryParams.push(`bbox=${mapBounds.south},${mapBounds.west},${mapBounds.north},${mapBounds.east}`);
      }
      if (filterStatus) {
        queryParams.push(`status=${filterStatus}`);
      }
      if (filterDateFrom) {
        queryParams.push(`from=${new Date(filterDateFrom).toISOString()}`);
      }
      if (filterDateTo) {
        queryParams.push(`to=${new Date(filterDateTo).toISOString()}`);
      }

      const queryString = queryParams.length > 0 ? queryParams.join('&') : '';
      const result = await api.listRoutePhotos(queryString);
      
      if (result.success) {
        setPhotos(result.data);
      }
    } catch {
      showToast('Error fetching route gallery.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (photoId, e) => {
    e.stopPropagation();
    try {
      const result = await api.verifyRoutePhoto(photoId);
      if (result.success) {
        showToast('Photo and associated route report verified!', 'success');
        setPhotos(photos.map(p => p.photo_id === photoId ? { ...p, verified: 1 } : p));
        if (selectedPhoto && selectedPhoto.photo_id === photoId) {
          setSelectedPhoto({ ...selectedPhoto, verified: 1 });
        }
        refreshMap();
      } else {
        showToast(result.error || 'Failed to verify photo.', 'error');
      }
    } catch {
      showToast('Error verifying photo.', 'error');
    }
  };

  const getStatusEmoji = (status) => {
    const emojis = { SAFE: '✅', BLOCKED: '🚫', FLOODED: '🌊', DAMAGED: '⚠️' };
    return emojis[status] || '📷';
  };

  const getStatusClass = (status) => {
    if (!status) return 'badge-secondary';
    return `badge-${status.toLowerCase()}`;
  };

  return (
    <div className="gallery-panel panel-stack">
      {/* Filters Section */}
      <div className="panel-filters panel-stack" style={{ gap: '10px', marginBottom: '16px' }}>
        <div className="panel-row" style={{ gap: '8px' }}>
          <select 
            className="form-input" 
            style={{ flex: 1, padding: '8px 12px', fontSize: '0.8rem' }}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="SAFE">✅ Safe</option>
            <option value="BLOCKED">🚫 Blocked</option>
            <option value="FLOODED">🌊 Flooded</option>
            <option value="DAMAGED">⚠️ Damaged</option>
          </select>

          <label className="checkbox-container panel-row hint-text" style={{ gap: '6px', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={filterByMapArea}
              onChange={(e) => setFilterByMapArea(e.target.checked)}
            />
            <span>Visible Area Only</span>
          </label>
        </div>

        <div className="panel-row" style={{ gap: '8px' }}>
          <input
            type="date"
            className="form-input"
            style={{ flex: 1, padding: '6px 8px', fontSize: '0.75rem' }}
            value={filterDateFrom}
            onChange={(e) => setFilterDateFrom(e.target.value)}
            placeholder="From"
          />
          <span className="hint-text" style={{ fontSize: '0.7rem' }}>to</span>
          <input
            type="date"
            className="form-input"
            style={{ flex: 1, padding: '6px 8px', fontSize: '0.75rem' }}
            value={filterDateTo}
            onChange={(e) => setFilterDateTo(e.target.value)}
            placeholder="To"
          />
        </div>
      </div>

      {/* Grid List */}
      {loading ? (
        <div style={{ textAlign: 'center', margin: '40px 0' }}><span className="spinner"></span></div>
      ) : photos.length === 0 ? (
        <div className="empty-state" style={{ padding: '40px 16px' }}>
          <Image size={32} style={{ color: 'var(--color-text-secondary)', marginBottom: 8 }} />
          <p style={{ fontSize: '0.85rem' }}>No route photos found matching filters.</p>
        </div>
      ) : (
        <div className="gallery-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          {photos.map((photo) => (
            <div 
              key={photo.photo_id} 
              className="gallery-thumb-container"
              style={{
                position: 'relative',
                aspectRatio: '1',
                borderRadius: 'var(--radius-sm)',
                overflow: 'hidden',
                cursor: 'pointer',
                border: '1px solid var(--color-border)'
              }}
              onClick={() => setSelectedPhoto(photo)}
            >
              <img 
                src={photo.thumb_url || photo.photo_url} 
                alt={photo.caption || 'Route photo'}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <div 
                className="gallery-thumb-badge"
                style={{
                  position: 'absolute',
                  top: 4,
                  left: 4,
                  fontSize: '0.7rem',
                  padding: '2px 4px',
                  background: 'rgba(0,0,0,0.6)',
                  borderRadius: 4
                }}
              >
                {getStatusEmoji(photo.route_status)}
              </div>
              {photo.verified === 1 && (
                <div 
                  className="gallery-thumb-verified"
                  style={{
                    position: 'absolute',
                    bottom: 4,
                    right: 4,
                    color: 'var(--color-success)',
                    fontSize: '0.75rem'
                  }}
                >
                  <ShieldCheck size={14} fill="var(--color-bg)" />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Detail Popup Modal */}
      {selectedPhoto && (
        <div className="modal-backdrop" onClick={() => setSelectedPhoto(null)}>
          <div className="modal panel-stack" style={{ maxWidth: '450px' }} onClick={(e) => e.stopPropagation()}>
            <div className="panel-row between">
              <span className={`badge ${getStatusClass(selectedPhoto.route_status)}`}>
                {selectedPhoto.route_status || 'STANDALONE PHOTO'}
              </span>
              <button 
                style={{ background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}
                onClick={() => setSelectedPhoto(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ width: '100%', aspectRatio: '16/9', borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--color-border)' }}>
              <img 
                src={selectedPhoto.photo_url} 
                alt="Full preview"
                style={{ width: '100%', height: '100%', objectFit: 'contain', background: 'var(--color-bg-sunken)' }}
              />
            </div>

            <div style={{ fontSize: '0.85rem' }}>
              <p style={{ fontWeight: '500', color: 'var(--color-text-primary)', marginBottom: '4px' }}>
                {selectedPhoto.caption || 'No description provided.'}
              </p>
              <div className="panel-stack hint-text" style={{ gap: '4px', fontSize: '0.75rem', marginTop: '8px' }}>
                <div className="panel-row" style={{ gap: '6px' }}>
                  <MapPin size={12} />
                  <span>Lat: {selectedPhoto.lat.toFixed(5)}, Lng: {selectedPhoto.lng.toFixed(5)}</span>
                </div>
                <div className="panel-row" style={{ gap: '6px' }}>
                  <Calendar size={12} />
                  <span>Uploaded: {new Date(selectedPhoto.created_at).toLocaleString()}</span>
                </div>
                {selectedPhoto.verified === 1 ? (
                  <div className="panel-row" style={{ gap: '6px', color: 'var(--color-success)', fontWeight: 'bold' }}>
                    <ShieldCheck size={12} />
                    <span>Verified by Command</span>
                  </div>
                ) : (
                  <div className="panel-row" style={{ gap: '6px', color: 'var(--color-warning)' }}>
                    <ShieldCheck size={12} />
                    <span>Pending Verification</span>
                  </div>
                )}
              </div>
            </div>

            {/* Actions for commanders */}
            {user && user.access_level <= 2 && selectedPhoto.verified !== 1 && (
              <button 
                className="btn btn-primary btn-full btn-sm"
                onClick={(e) => handleVerify(selectedPhoto.photo_id, e)}
                style={{ marginTop: '8px' }}
              >
                <Check size={16} /> Verify Route & Photo
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
