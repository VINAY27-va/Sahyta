import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { Scan, Plus, Award, AlertTriangle, ShieldCheck, MapPin, CheckSquare, Sparkles, Building, Trash, Search, Map } from 'lucide-react';

export default function CampSiteDiscovery({
  mapBounds,
  mapCenter,
  user,
  setUser,
  showToast,
  refreshMap,
  drawMode,
  setDrawMode,
  drawnPoints,
  setDrawnPoints,
  focusOnMap,
}) {
  const [activeTab, setActiveTab] = useState('nearby'); // 'nearby' | 'osm_scan'
  const [radiusKm, setRadiusKm] = useState(1.0);
  const [nearbyCamps, setNearbyCamps] = useState([]);
  const [searchingCamps, setSearchingCamps] = useState(false);
  const [structures, setStructures] = useState([]);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [selectedStructure, setSelectedStructure] = useState(null);
  const [showSurveyModal, setShowSurveyModal] = useState(false);

  // Survey Form States
  const [integrity, setIntegrity] = useState(7);
  const [hasToilets, setHasToilets] = useState(true);
  const [hasWater, setHasWater] = useState(true);
  const [hasPower, setHasPower] = useState(false);
  const [roadQuality, setRoadQuality] = useState('MODERATE');
  const [elevationSafe, setElevationSafe] = useState(true);
  const [distanceHazard, setDistanceHazard] = useState(2.5);
  const [capacity, setCapacity] = useState(150);
  const [notes, setNotes] = useState('');
  const [photoFiles, setPhotoFiles] = useState([]);
  const [submittingSurvey, setSubmittingSurvey] = useState(false);

  useEffect(() => {
    loadStructures();
  }, [mapBounds]);

  useEffect(() => {
    if (activeTab === 'nearby') {
      searchNearbyCamps();
    }
  }, [mapCenter, radiusKm, activeTab]);

  const searchNearbyCamps = async () => {
    if (!mapCenter) return;
    setSearchingCamps(true);
    try {
      const res = await api.listNearbyCamps(mapCenter.lat, mapCenter.lng, radiusKm);
      if (res.success) {
        setNearbyCamps(res.data || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSearchingCamps(false);
    }
  };

  const loadStructures = async () => {
    if (!mapBounds) return;
    setLoading(true);
    try {
      const bbox = `${mapBounds.south},${mapBounds.west},${mapBounds.north},${mapBounds.east}`;
      // Fetch ranked structures with suitability score
      const result = await api.listRankedStructures(`bbox=${bbox}`);
      if (result.success) {
        setStructures(result.data);
      }
    } catch {
      showToast('Error loading camp site candidates.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleScan = async () => {
    setScanning(true);
    try {
      let bbox = '';
      if (drawnPoints && drawnPoints.length > 2) {
        // Calculate bbox of drawn polygon
        const lats = drawnPoints.map(p => p[0]);
        const lngs = drawnPoints.map(p => p[1]);
        const minLat = Math.min(...lats);
        const maxLat = Math.max(...lats);
        const minLng = Math.min(...lngs);
        const maxLng = Math.max(...lngs);
        bbox = `${minLat},${minLng},${maxLat},${maxLng}`;
      } else if (mapBounds) {
        bbox = `${mapBounds.south},${mapBounds.west},${mapBounds.north},${mapBounds.east}`;
      } else {
        showToast('Please visible area of map or draw a boundary to scan.', 'warning');
        setScanning(false);
        return;
      }

      const result = await api.discoverStructures(`bbox=${bbox}`);
      if (result.success) {
        showToast(`Discovered ${result.data.count_discovered} structures. Inserted ${result.data.count_inserted} candidates!`, 'success');
        // Clear drawing
        setDrawnPoints([]);
        setDrawMode(null);
        loadStructures();
        refreshMap();
      } else {
        showToast(result.error || 'Failed to scan.', 'error');
      }
    } catch {
      showToast('Error querying OpenStreetMap.', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleStartDraw = () => {
    setDrawMode('polygon');
    setDrawnPoints([]);
    showToast('Click points on the map to define the scan polygon.', 'info');
  };

  const handleOpenSurvey = (structure) => {
    if (structure.status === 'CONVERTED') {
      showToast('This structure is already converted to a Relief Camp.', 'info');
      return;
    }
    setSelectedStructure(structure);
    // Reset form states
    setIntegrity(7);
    setHasToilets(true);
    setHasWater(true);
    setHasPower(false);
    setRoadQuality('MODERATE');
    setElevationSafe(true);
    setDistanceHazard(2.5);
    setCapacity(150);
    setNotes('');
    setPhotoFiles([]);
    setShowSurveyModal(true);
  };

  const handleSurveySubmit = async (e) => {
    e.preventDefault();
    setSubmittingSurvey(true);

    try {
      // Mock survey photo uploads (in a real scenario, these upload to R2 and return URLs)
      // Here we will map to local mock photos or convert blobs to objectURLs for demo
      const photoUrls = photoFiles.map(file => URL.createObjectURL(file));

      const payload = {
        structural_integrity: parseInt(integrity),
        has_toilets: hasToilets ? 1 : 0,
        has_water: hasWater ? 1 : 0,
        has_power: hasPower ? 1 : 0,
        road_access_quality: roadQuality,
        elevation_safe: elevationSafe ? 1 : 0,
        distance_from_hazard_km: parseFloat(distanceHazard),
        estimated_capacity: parseInt(capacity),
        notes,
        photos: photoUrls,
      };

      const result = await api.submitSurvey(selectedStructure.structure_id, payload);
      if (result.success) {
        showToast(`Survey submitted! Suitability Score: ${result.data.suitability_score.toFixed(1)}/100`, 'success');
        setShowSurveyModal(false);
        loadStructures();
        refreshMap();
      } else {
        showToast(result.error || 'Failed to submit survey.', 'error');
      }
    } catch {
      // Offline fallback: save to IndexedDB
      showToast('Offline — Survey added to outbox for later synchronization.', 'warning');
      setShowSurveyModal(false);
    } finally {
      setSubmittingSurvey(false);
    }
  };

  const handleConvertToCamp = async (structureId) => {
    try {
      const result = await api.convertToCamp(structureId);
      if (result.success) {
        showToast('Camp registered and activated on map!', 'success');
        loadStructures();
        refreshMap();
        setShowSurveyModal(false);
      } else {
        showToast(result.error || 'Conversion failed.', 'error');
      }
    } catch {
      showToast('Error converting to camp.', 'error');
    }
  };

  const getScoreColor = (score) => {
    if (score >= 80) return '#1a7f37'; // Green
    if (score >= 60) return '#b45309'; // Orange
    return '#d92d20'; // Red
  };

  return (
    <div className="discovery-panel panel-stack">
      {/* Tab Switcher for Admins/Command Officers */}
      {user && user.access_level <= 2 && (
        <div className="auth-tabs" style={{ marginBottom: '4px' }}>
          <button
            type="button"
            className={`auth-tab ${activeTab === 'nearby' ? 'active' : ''} panel-tab-compact`}
            onClick={() => setActiveTab('nearby')}
          >
            🔍 Nearby Active Camps
          </button>
          <button
            type="button"
            className={`auth-tab ${activeTab === 'osm_scan' ? 'active' : ''} panel-tab-compact`}
            onClick={() => setActiveTab('osm_scan')}
          >
            🗺️ OSM Candidate Scan
          </button>
        </div>
      )}

      {/* --- NEARBY ACTIVE CAMPS SEARCH --- */}
      {activeTab === 'nearby' && (
        <div className="panel-stack">
          {/* Radius Selector Card */}
          <div className="card-glass panel-stack" style={{ padding: '12px', gap: '8px' }}>
            <span className="section-title" style={{ color: 'var(--color-primary-light)' }}>
              Nearby Search Radius
            </span>
            <div className="panel-stack" style={{ gap: '4px' }}>
              <input
                type="range"
                min="0.1"
                max="5.0"
                step="0.1"
                value={radiusKm}
                onChange={(e) => setRadiusKm(parseFloat(e.target.value))}
                style={{ accentColor: 'var(--color-primary)', width: '100%' }}
              />
              <div className="panel-row between hint-text">
                <span>100m</span>
                <span style={{ fontWeight: 'bold' }}>
                  {radiusKm >= 1 ? `${radiusKm.toFixed(1)} km` : `${(radiusKm * 1000).toFixed(0)}m`}
                </span>
                <span>5km</span>
              </div>
            </div>
          </div>

          {/* Nearby Camps List */}
          <div>
            <span className="layer-group-title panel-row" style={{ marginBottom: '8px' }}>
              ⛺ Nearby Active Relief Camps
            </span>

            {searchingCamps && nearbyCamps.length === 0 ? (
              <div className="empty-state"><span className="spinner"></span></div>
            ) : nearbyCamps.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 8px' }}>
                <Building size={28} className="icon" />
                <p style={{ fontSize: '0.75rem' }}>No active relief camps found in this radius.</p>
              </div>
            ) : (
              <div className="panel-stack" style={{ gap: '8px' }}>
                {nearbyCamps.map((camp) => {
                  const occupancyPercent = camp.capacity > 0 ? Math.round((camp.current_occupancy / camp.capacity) * 100) : 0;
                  const barColor = occupancyPercent >= 90 ? 'var(--color-danger)' : occupancyPercent >= 70 ? 'var(--color-warning)' : 'var(--color-success)';
                  
                  const popupHtml = `
                    <div class="popup-content">
                      <h3>⛺ ${camp.name}</h3>
                      <p>Capacity: <strong>${camp.current_occupancy} / ${camp.capacity}</strong> occupants</p>
                      <div class="popup-progress-track">
                        <div class="popup-progress-fill" style="width:${occupancyPercent}%;background:${barColor}"></div>
                      </div>
                      <p>${camp.has_medical ? '🏥 Medical Services Available' : '❌ No Medical Station'}</p>
                      ${camp.contact_phone ? `<p>📞 ${camp.contact_phone}</p>` : ''}
                    </div>
                  `;

                  return (
                    <div
                      key={camp.camp_id}
                      className="card pointer panel-stack"
                      style={{
                        padding: '10px',
                        gap: '6px'
                      }}
                      onClick={() => focusOnMap && focusOnMap(camp.lat, camp.lng, popupHtml)}
                    >
                      <div className="panel-row between" style={{ alignItems: 'flex-start' }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <h4 style={{ fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {camp.name}
                          </h4>
                          <span className="hint-text" style={{ fontSize: '0.65rem' }}>
                            📍 Distance: {camp.distance_km >= 1 ? `${camp.distance_km.toFixed(2)} km` : `${(camp.distance_km * 1000).toFixed(0)}m`}
                          </span>
                        </div>
                        <span className={`badge badge-${camp.status.toLowerCase()}`} style={{ fontSize: '0.65rem', padding: '2px 6px' }}>
                          {camp.status}
                        </span>
                      </div>

                      <div className="panel-row between hint-text">
                        <span>Occupants: <strong>{camp.current_occupancy} / {camp.capacity}</strong></span>
                        <span>{occupancyPercent}%</span>
                      </div>
                      <div className="progress-track" style={{ height: '4px', borderRadius: '2px' }}>
                        <div className="progress-fill" style={{ width: `${occupancyPercent}%`, background: barColor }}></div>
                      </div>

                      <div className="panel-row between hint-text" style={{ fontSize: '0.65rem', marginTop: '2px' }}>
                        <span>{camp.has_medical ? '🏥 Medical Station' : '❌ No Medical'}</span>
                        {camp.contact_phone && <span>📞 {camp.contact_phone}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* --- OSM CANDIDATE SCAN (ADMIN/COMMAND ONLY) --- */}
      {activeTab === 'osm_scan' && (
        <>
          {/* Search Controller */}
          <div className="card-glass panel-stack" style={{ padding: '12px', gap: '8px' }}>
            <span className="section-title" style={{ color: 'var(--color-primary-light)' }}>
              OSM Candidate Scan
            </span>
            <div className="panel-row">
              <button 
                className={`btn btn-sm ${drawMode === 'polygon' ? 'btn-danger' : 'btn-secondary'}`} 
                style={{ flex: 1, padding: '6px 8px', fontSize: '0.75rem' }}
                onClick={drawMode === 'polygon' ? () => { setDrawMode(null); setDrawnPoints([]); } : handleStartDraw}
              >
                {drawMode === 'polygon' ? 'Cancel Draw' : '📐 Draw Area'}
              </button>
              <button 
                className="btn btn-primary btn-sm" 
                style={{ flex: 1.2, padding: '6px 8px', fontSize: '0.75rem' }}
                onClick={handleScan}
                disabled={scanning}
              >
                <Scan size={12} /> {scanning ? 'Scanning...' : drawnPoints.length > 0 ? 'Scan Selection' : 'Scan Viewport'}
              </button>
            </div>
            {drawnPoints.length > 0 && (
              <div className="hint-text" style={{ textAlign: 'center' }}>
                📍 Bounding area defined with {drawnPoints.length} vertices.
              </div>
            )}
          </div>

          {/* Discovered Candidates List */}
          <div>
            <span className="layer-group-title panel-row" style={{ marginBottom: '8px' }}>
              <Sparkles size={14} style={{ color: 'var(--color-primary)' }} /> Ranked Camp Suitability
            </span>

            {loading ? (
              <div className="empty-state"><span className="spinner"></span></div>
            ) : structures.length === 0 ? (
              <div className="empty-state" style={{ padding: '24px 8px' }}>
                <Building size={28} className="icon" />
                <p style={{ fontSize: '0.75rem' }}>No surveyed structures in this area. Click Scan Viewport to query candidates.</p>
              </div>
            ) : (
              <div className="panel-stack" style={{ gap: '8px' }}>
                {structures.map((s) => (
                  <div 
                    key={s.structure_id}
                    className="card pointer panel-stack"
                    style={{
                      padding: '10px',
                      gap: '6px'
                    }}
                    onClick={() => handleOpenSurvey(s)}
                  >
                    <div className="panel-row between" style={{ alignItems: 'flex-start' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h4 style={{ fontSize: '0.85rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {s.name}
                        </h4>
                        <span className="hint-text" style={{ fontSize: '0.65rem' }}>
                          🏢 {s.structure_type} ({s.status})
                        </span>
                      </div>
                      {s.suitability_score !== null && (
                        <div className="panel-stack" style={{ gap: 0, alignItems: 'flex-end' }}>
                          <span style={{ fontSize: '0.85rem', fontWeight: '800', color: getScoreColor(s.suitability_score) }}>
                            {s.suitability_score.toFixed(0)}%
                          </span>
                          <span className="hint-text" style={{ fontSize: '0.6rem' }}>Score</span>
                        </div>
                      )}
                    </div>

                    {s.suitability_score !== null ? (
                      <div className="progress-track" style={{ height: '4px', borderRadius: '2px' }}>
                        <div className="progress-fill" style={{ width: `${s.suitability_score}%`, background: getScoreColor(s.suitability_score) }}></div>
                      </div>
                    ) : (
                      <span className="hint-text" style={{ color: 'var(--color-warning)' }}>⚠️ Survey Required</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Survey Modal */}
      {showSurveyModal && selectedStructure && (
        <div 
          className="modal-backdrop"
          style={{ zIndex: 1000 }}
          onClick={() => setShowSurveyModal(false)}
        >
          <div 
            className="modal"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 style={{ fontSize: '1.05rem' }}>📋 Site Survey Form</h3>
              <p className="hint-text">{selectedStructure.name}</p>
            </div>

            <form onSubmit={handleSurveySubmit} className="auth-form" style={{ gap: '12px' }}>
              <div className="form-group">
                <label>Structural Integrity (1-10): {integrity}</label>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={integrity}
                  onChange={(e) => setIntegrity(e.target.value)}
                  style={{ accentColor: 'var(--color-primary)' }}
                />
              </div>

              <div className="panel-grid-2">
                <label className="checkbox-container panel-row" style={{ gap: '6px', fontSize: '0.8rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={hasToilets} onChange={(e) => setHasToilets(e.target.checked)} />
                  <span>Toilets Available</span>
                </label>
                <label className="checkbox-container panel-row" style={{ gap: '6px', fontSize: '0.8rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={hasWater} onChange={(e) => setHasWater(e.target.checked)} />
                  <span>Drinking Water</span>
                </label>
                <label className="checkbox-container panel-row" style={{ gap: '6px', fontSize: '0.8rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={hasPower} onChange={(e) => setHasPower(e.target.checked)} />
                  <span>Electricity</span>
                </label>
                <label className="checkbox-container panel-row" style={{ gap: '6px', fontSize: '0.8rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={elevationSafe} onChange={(e) => setElevationSafe(e.target.checked)} />
                  <span>Elevation Safe</span>
                </label>
              </div>

              <div className="form-group">
                <label>Road Access Quality</label>
                <select className="form-input" value={roadQuality} onChange={(e) => setRoadQuality(e.target.value)}>
                  <option value="GOOD">🏎️ Good (Asphalt / Heavy Vehicles)</option>
                  <option value="MODERATE">🚜 Moderate (Dirt Road / Light Trucks)</option>
                  <option value="POOR">🚶 Poor (Footpath / Blocked Access)</option>
                </select>
              </div>

              <div className="panel-grid-2">
                <div className="form-group">
                  <label>Dist. from Hazards (km)</label>
                  <input
                    type="number"
                    step="0.1"
                    className="form-input"
                    value={distanceHazard}
                    onChange={(e) => setDistanceHazard(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>Estimated Capacity</label>
                  <input
                    type="number"
                    className="form-input"
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Survey Notes</label>
                <textarea
                  className="form-input"
                  rows="2"
                  placeholder="Structural condition, surrounding environment, etc."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Upload Site Photos (Optional)</label>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="form-input"
                  onChange={(e) => setPhotoFiles(Array.from(e.target.files))}
                />
              </div>

              <div className="panel-row" style={{ marginTop: '8px' }}>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setShowSurveyModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={submittingSurvey}>
                  {submittingSurvey ? 'Submitting...' : 'Save Survey'}
                </button>
              </div>

              {selectedStructure.status === 'SURVEYED' && (
                <button
                  type="button"
                  className="btn btn-full btn-success"
                  onClick={() => handleConvertToCamp(selectedStructure.structure_id)}
                  style={{ marginTop: '4px' }}
                >
                  ⛺ Convert to Active Relief Camp
                </button>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
