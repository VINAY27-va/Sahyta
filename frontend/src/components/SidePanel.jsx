import React, { useState, useEffect } from 'react';
import { m } from 'framer-motion';
import { api } from '../utils/api';
import { hasPermission } from '../utils/permissions';
import { X, Check, Eye, EyeOff, Radio, Plus, ShieldAlert, Navigation, PlusSquare, Users, Map, Image, Compass, Landmark, Camera, Mountain, AlertCircle, Lock } from 'lucide-react';
import PersonnelPanel from './PersonnelPanel';
import OfflineMapDownload from './OfflineMapDownload';
import RoutePhotosGallery from './RoutePhotosGallery';
import CampSiteDiscovery from './CampSiteDiscovery';
import TerrainAnalysis from './TerrainAnalysis';
import HospitalPanel from './HospitalPanel';
import FamilyReconnect from './FamilyReconnect';
import VolunteerHub from './VolunteerHub';
import OrgHeadChat from './OrgHeadChat';
import NgoIntegration from './NgoIntegration';
import AnalyticsDashboard from './AnalyticsDashboard';
import PushSubscriber from './PushSubscriber';
import PredictionPanel from './PredictionPanel';
import AiChatPanel from './AiChatPanel';
import LanguageSelector from './LanguageSelector';
import UserManagement from './UserManagement';


export default function SidePanel({
  activePanel,
  setActivePanel,
  layerVisibility,
  toggleLayer,
  user,
  setUser,
  showToast,
  refreshMap,
  mapCenter,
  mapBounds,
  drawMode,
  setDrawMode,
  drawnPoints,
  setDrawnPoints,
  simpleMode,
  setSimpleMode,
  theme,
  setTheme,
  focusOnMap,
}) {
  const [alerts, setAlerts] = useState([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);

  // Form states
  const [reportingType, setReportingType] = useState('route'); // 'route', 'camp', 'resource', 'alert'

  // Route report form
  const [routeStatus, setRouteStatus] = useState('BLOCKED');
  const [routeDesc, setRouteDesc] = useState('');
  const [routePhoto, setRoutePhoto] = useState(null);
  const [submittingRoute, setSubmittingRoute] = useState(false);

  // Camp form
  const [campName, setCampName] = useState('');
  const [campCapacity, setCampCapacity] = useState(100);
  const [campPhone, setCampPhone] = useState('');
  const [campMedical, setCampMedical] = useState(false);
  const [submittingCamp, setSubmittingCamp] = useState(false);

  // Resource form
  const [resType, setResType] = useState('Rations');
  const [resAvail, setResAvail] = useState(0);
  const [resNeed, setResNeed] = useState(0);
  const [resUrgency, setResUrgency] = useState(1);
  const [submittingRes, setSubmittingRes] = useState(false);

  // Broadcast Alert form
  const [alertMsg, setAlertMsg] = useState('');
  const [alertRadius, setAlertRadius] = useState(25);
  const [alertTargetLevel, setAlertTargetLevel] = useState(5);
  const [submittingAlert, setSubmittingAlert] = useState(false);

  // Broadcast Photo Request form
  const [photoReqDesc, setPhotoReqDesc] = useState('');
  const [photoReqRadius, setPhotoReqRadius] = useState(5);
  const [photoReqPriority, setPhotoReqPriority] = useState(2);
  const [photoReqExpiryHours, setPhotoReqExpiryHours] = useState(24);
  const [submittingPhotoReq, setSubmittingPhotoReq] = useState(false);

  useEffect(() => {
    if (activePanel === 'alerts') {
      fetchAlerts();
    }
  }, [activePanel]);

  const fetchAlerts = async () => {
    setLoadingAlerts(true);
    try {
      // Pass coordinates of center of map to fetch alerts relevant to that area
      const lat = mapCenter?.lat || 20.5937;
      const lng = mapCenter?.lng || 78.9629;
      const result = await api.myAlerts(`lat=${lat}&lng=${lng}`);
      if (result.success) {
        setAlerts(result.data);
      }
    } catch {
      showToast('Error loading alerts.', 'error');
    } finally {
      setLoadingAlerts(false);
    }
  };

  const markAlertAsRead = async (alertId) => {
    try {
      const result = await api.markAlertRead(alertId);
      if (result.success) {
        setAlerts(alerts.map(a => a.alert_id === alertId ? { ...a, is_read: 1 } : a));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRouteSubmit = async (e) => {
    e.preventDefault();
    setSubmittingRoute(true);

    const lat = mapCenter?.lat || 20.5937;
    const lng = mapCenter?.lng || 78.9629;

    try {
      if (routePhoto) {
        const formData = new FormData();
        formData.append('lat', lat);
        formData.append('lng', lng);
        formData.append('status', routeStatus);
        formData.append('description', routeDesc);
        formData.append('photo', routePhoto);
        formData.append('client_request_id', `route_${Date.now()}`);

        const result = await api.createRouteWithPhoto(formData);
        if (result.success) {
          showToast('Route status report submitted!', 'success');
          setRouteDesc('');
          setRoutePhoto(null);
          refreshMap();
          setActivePanel(null);
        } else {
          showToast(result.error || 'Failed to submit report.', 'error');
        }
      } else {
        const result = await api.createRoute({
          lat,
          lng,
          status: routeStatus,
          description: routeDesc,
          client_request_id: `route_${Date.now()}`,
        });
        if (result.success) {
          showToast('Route report submitted!', 'success');
          setRouteDesc('');
          refreshMap();
          setActivePanel(null);
        } else {
          showToast(result.error || 'Failed to submit report.', 'error');
        }
      }
    } catch {
      showToast('Error sending route report.', 'error');
    } finally {
      setSubmittingRoute(false);
    }
  };

  const handleCampSubmit = async (e) => {
    e.preventDefault();
    setSubmittingCamp(true);

    const lat = mapCenter?.lat || 20.5937;
    const lng = mapCenter?.lng || 78.9629;

    try {
      const result = await api.createCamp({
        name: campName.trim(),
        lat,
        lng,
        capacity: parseInt(campCapacity),
        contact_phone: campPhone.trim() || undefined,
        has_medical: campMedical ? 1 : 0,
      });

      if (result.success) {
        showToast('Relief camp created successfully!', 'success');
        setCampName('');
        setCampPhone('');
        setCampMedical(false);
        refreshMap();
        setActivePanel(null);
      } else {
        showToast(result.error || 'Failed to create camp.', 'error');
      }
    } catch {
      showToast('Error creating relief camp.', 'error');
    } finally {
      setSubmittingCamp(false);
    }
  };

  const handleResourceSubmit = async (e) => {
    e.preventDefault();
    setSubmittingRes(true);

    const lat = mapCenter?.lat || 20.5937;
    const lng = mapCenter?.lng || 78.9629;

    try {
      const result = await api.createResource({
        lat,
        lng,
        resource_type: resType,
        quantity_available: parseInt(resAvail),
        quantity_needed: parseInt(resNeed),
        urgency: parseInt(resUrgency),
      });

      if (result.success) {
        showToast('Resource status updated!', 'success');
        setResAvail(0);
        setResNeed(0);
        refreshMap();
        setActivePanel(null);
      } else {
        showToast(result.error || 'Failed to report resources.', 'error');
      }
    } catch {
      showToast('Error updating resources.', 'error');
    } finally {
      setSubmittingRes(false);
    }
  };

  const handleAlertSubmit = async (e) => {
    e.preventDefault();
    setSubmittingAlert(true);

    const lat = mapCenter?.lat || 20.5937;
    const lng = mapCenter?.lng || 78.9629;

    try {
      const result = await api.createAlert({
        message: alertMsg.trim(),
        target_lat: lat,
        target_lng: lng,
        radius_km: parseFloat(alertRadius),
        target_level: parseInt(alertTargetLevel),
      });

      if (result.success) {
        showToast('Emergency alert broadcasted!', 'success');
        setAlertMsg('');
        setActivePanel(null);
      } else {
        showToast(result.error || 'Failed to broadcast alert.', 'error');
      }
    } catch {
      showToast('Error broadcasting alert.', 'error');
    } finally {
      setSubmittingAlert(false);
    }
  };

  const handlePhotoReqSubmit = async (e) => {
    e.preventDefault();
    setSubmittingPhotoReq(true);

    const lat = mapCenter?.lat || 20.5937;
    const lng = mapCenter?.lng || 78.9629;

    let polygon = null;
    if (drawnPoints && drawnPoints.length > 2) {
      polygon = {
        type: 'Polygon',
        coordinates: [[...drawnPoints.map(p => [p[1], p[0]]), [drawnPoints[0][1], drawnPoints[0][0]]]]
      };
    }

    try {
      const expiresAt = new Date(Date.now() + parseFloat(photoReqExpiryHours) * 60 * 60 * 1000).toISOString();
      const result = await api.createPhotoRequest({
        area_polygon: polygon,
        center_lat: lat,
        center_lng: lng,
        radius_km: parseFloat(photoReqRadius),
        description: photoReqDesc.trim(),
        priority: parseInt(photoReqPriority),
        expires_at: expiresAt
      });

      if (result.success) {
        showToast('Targeted photo request broadcasted!', 'success');
        setPhotoReqDesc('');
        setDrawnPoints([]);
        setDrawMode(null);
        setActivePanel(null);
      } else {
        showToast(result.error || 'Failed to request photo.', 'error');
      }
    } catch {
      showToast('Error broadcasting photo request.', 'error');
    } finally {
      setSubmittingPhotoReq(false);
    }
  };

  if (!activePanel) return null;

  return (
    <m.aside
      className="side-panel"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'spring', stiffness: 320, damping: 34 }}
    >
      <div className="panel-header">
        <span className="panel-title">
          {activePanel === 'layers' && 'Map Overlays'}
          {activePanel === 'alerts' && 'Broadcast Alerts'}
          {activePanel === 'resources' && 'Local Resource Status'}
          {activePanel === 'report' && 'Submit Field Report'}
          {activePanel === 'personnel' && 'Personnel Roster'}
          {activePanel === 'offlinemaps' && 'Offline Map Download'}
          {activePanel === 'gallery' && 'Route Photo Gallery'}
          {activePanel === 'discover_camps' && 'Find Camp Sites'}
          {activePanel === 'terrain' && 'Terrain Assessment'}
          {activePanel === 'hospitals' && '🏥 Hospital & Medical'}
          {activePanel === 'family' && '👥 Family Reconnect'}
          {activePanel === 'volunteers' && '🙋 Volunteer Hub'}
          {activePanel === 'org_chat' && '💬 Org Head Chat'}
          {activePanel === 'ngos' && '👥 NGO Portal'}
          {activePanel === 'analytics' && '📊 Analytics Dashboard'}
          {activePanel === 'push' && '🔔 Notification Alerts'}
          {activePanel === 'admin' && '🛡️ User Management'}
        </span>
        <button className="panel-close" onClick={() => setActivePanel(null)}>
          <X size={16} />
        </button>
      </div>

      <div className="panel-content">
        {/* --- LAYERS PANEL --- */}
        {activePanel === 'layers' && (
          <div className="layer-group" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <span className="layer-group-title">Toggle Map Markers</span>
              {[
                { id: 'sos', label: 'Active SOS Alerts', color: 'sos' },
                { id: 'camps', label: 'Relief Camps', color: 'camps' },
                { id: 'routes', label: 'Route Blockages', color: 'routes' },
                { id: 'workers', label: 'Response Teams', color: 'workers' },
                { id: 'resources', label: 'Resource Requests', color: 'resources' },
              ].map(layer => (
                <div
                  key={layer.id}
                  className="layer-toggle"
                  onClick={() => toggleLayer(layer.id)}
                >
                  <div className="layer-toggle-label">
                    <span className={`layer-dot ${layer.color}`}></span>
                    <span>{layer.label}</span>
                  </div>
                  <div className={`toggle-switch ${layerVisibility[layer.id] ? 'on' : ''}`}></div>
                </div>
              ))}
            </div>

            <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 10 }}>
              <span className="layer-group-title">Terrain & Tracks Overlay</span>
              {[
                { id: 'tracks', label: 'Worker Path Tracks', color: 'workers' },
                { id: 'elevation', label: 'Elevation Shading', color: 'routes' },
                { id: 'water', label: 'Water Bodies Overlay', color: 'camps' },
                { id: 'landCover', label: 'Land Cover Shades', color: 'resources' },
                { id: 'floodRisk', label: 'Flood Risk Heat', color: 'sos' },
                { id: 'safeRouteSuggestion', label: 'Safe Route Suggestion', color: 'routes' },
              ].map(layer => (
                <div
                  key={layer.id}
                  className="layer-toggle"
                  onClick={() => toggleLayer(layer.id)}
                >
                  <div className="layer-toggle-label">
                    <span className={`layer-dot ${layer.color}`}></span>
                    <span>{layer.label}</span>
                  </div>
                  <div className={`toggle-switch ${layerVisibility[layer.id] ? 'on' : ''}`}></div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* --- ALERTS PANEL --- */}
        {activePanel === 'alerts' && (
          <div>
            {hasPermission(user, 'BROADCAST_ALERT') && (
              <div className="layer-group" style={{ marginBottom: 24 }}>
                <span className="layer-group-title">Broadcast Emergency Alert</span>
                <form onSubmit={handleAlertSubmit} className="auth-form" style={{ marginTop: 8 }}>
                  <div className="form-group">
                    <label>Message</label>
                    <textarea
                      className="form-input"
                      rows="3"
                      placeholder="Enter emergency broadcast details..."
                      value={alertMsg}
                      onChange={(e) => setAlertMsg(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Broadcast Radius (km)</label>
                    <input
                      type="number"
                      className="form-input"
                      value={alertRadius}
                      onChange={(e) => setAlertRadius(e.target.value)}
                      min="1"
                      max="200"
                    />
                  </div>
                  <button type="submit" className="btn btn-danger btn-full btn-sm" disabled={submittingAlert}>
                    {submittingAlert ? 'Broadcasting...' : 'Send Broadcast'}
                  </button>
                </form>
              </div>
            )}

            <span className="layer-group-title">Recent Area Broadcasts</span>
            {loadingAlerts ? (
              <div style={{ textAlign: 'center', marginTop: 20 }}><span className="spinner"></span></div>
            ) : alerts.length === 0 ? (
              <div className="empty-state">
                <Radio className="icon" />
                <p>No active warning broadcasts in this region.</p>
              </div>
            ) : (
              alerts.map((alert) => (
                <div
                  key={alert.alert_id}
                  className={`alert-card ${!alert.is_read ? 'unread' : ''}`}
                  onClick={() => !alert.is_read && markAlertAsRead(alert.alert_id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <span style={{ fontWeight: '600', fontSize: '0.85rem' }}>📢 Emergency Advisory</span>
                    {!alert.is_read && <span style={{ color: 'var(--color-primary)', fontSize: '0.7rem', fontWeight: 'bold' }}>NEW</span>}
                  </div>
                  <p style={{ fontSize: '0.8rem', marginTop: 6, color: 'var(--color-text)' }}>{alert.message}</p>
                  <div className="alert-time">
                    {new Date(alert.created_at).toLocaleString()}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* --- RESOURCES PANEL --- */}
        {activePanel === 'resources' && (
          <div>
            <form onSubmit={handleResourceSubmit} className="auth-form">
              <span className="layer-group-title">Report Local Resources</span>
              <div className="form-group" style={{ marginTop: 8 }}>
                <label>Resource Type</label>
                <select className="form-input" value={resType} onChange={(e) => setResType(e.target.value)}>
                  <option value="Rations">Food Rations</option>
                  <option value="Drinking Water">Drinking Water</option>
                  <option value="Medical Kits">Medical Kits</option>
                  <option value="Blankets/Tents">Blankets/Tents</option>
                  <option value="Rescue Boats">Rescue Boats</option>
                </select>
              </div>
              <div className="form-group">
                <label>Quantity Available</label>
                <input
                  type="number"
                  className="form-input"
                  value={resAvail}
                  onChange={(e) => setResAvail(e.target.value)}
                  min="0"
                />
              </div>
              <div className="form-group">
                <label>Quantity Needed</label>
                <input
                  type="number"
                  className="form-input"
                  value={resNeed}
                  onChange={(e) => setResNeed(e.target.value)}
                  min="0"
                />
              </div>
              <div className="form-group">
                <label>Urgency</label>
                <select className="form-input" value={resUrgency} onChange={(e) => setResUrgency(e.target.value)}>
                  <option value="1">Low</option>
                  <option value="2">Medium</option>
                  <option value="3">Critical</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingRes}>
                {submittingRes ? 'Updating...' : 'Update Resource Level'}
              </button>
            </form>
          </div>
        )}

        {/* --- REPORT DIALOG PANEL --- */}
        {activePanel === 'report' && (
          <div>
            <div className="auth-tabs" style={{ marginBottom: 16 }}>
              <button
                type="button"
                className={`auth-tab ${reportingType === 'route' ? 'active' : ''}`}
                style={{ padding: '6px', fontSize: '0.75rem' }}
                onClick={() => setReportingType('route')}
              >
                Route
              </button>
              {hasPermission(user, 'CREATE_CAMP') && (
                <button
                  type="button"
                  className={`auth-tab ${reportingType === 'camp' ? 'active' : ''}`}
                  style={{ padding: '6px', fontSize: '0.75rem' }}
                  onClick={() => setReportingType('camp')}
                >
                  Camp
                </button>
              )}
              {hasPermission(user, 'VERIFY_PERSONNEL') && (
                <button
                  type="button"
                  className={`auth-tab ${reportingType === 'photo_req' ? 'active' : ''}`}
                  style={{ padding: '6px', fontSize: '0.75rem' }}
                  onClick={() => setReportingType('photo_req')}
                >
                  Photo Req
                </button>
              )}
            </div>

            {reportingType === 'route' && (
              <form onSubmit={handleRouteSubmit} className="auth-form">
                <span className="layer-group-title">Report Blocked / Damaged Route</span>
                <p style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                  This submits a route condition report at the current map center.
                </p>

                <div className="form-group" style={{ marginTop: 8 }}>
                  <label>Route Status</label>
                  <select className="form-input" value={routeStatus} onChange={(e) => setRouteStatus(e.target.value)}>
                    <option value="BLOCKED">🚫 Blocked / Non-navigable</option>
                    <option value="FLOODED">🌊 Flooded / Waterlogged</option>
                    <option value="DAMAGED">⚠️ Damaged / Cracked</option>
                    <option value="SAFE">✅ Cleared / Safe</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Description</label>
                  <textarea
                    className="form-input"
                    rows="3"
                    placeholder="Details about obstruction, depth of water, etc..."
                    value={routeDesc}
                    onChange={(e) => setRouteDesc(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Upload Photo (Optional)</label>
                  <input
                    type="file"
                    accept="image/*"
                    className="form-input"
                    onChange={(e) => setRoutePhoto(e.target.files[0])}
                  />
                </div>

                <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingRoute}>
                  {submittingRoute ? 'Submitting...' : 'Submit Route Status'}
                </button>
              </form>
            )}

            {reportingType === 'camp' && hasPermission(user, 'CREATE_CAMP') && (
              <form onSubmit={handleCampSubmit} className="auth-form">
                <span className="layer-group-title">Register Relief Camp</span>
                <p style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                  Register a relief base camp at the current map center.
                </p>

                <div className="form-group" style={{ marginTop: 8 }}>
                  <label>Camp Name</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. Stadium Relief Camp A"
                    value={campName}
                    onChange={(e) => setCampName(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Capacity</label>
                  <input
                    type="number"
                    className="form-input"
                    value={campCapacity}
                    onChange={(e) => setCampCapacity(e.target.value)}
                    min="10"
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Contact Phone</label>
                  <input
                    type="tel"
                    className="form-input"
                    placeholder="e.g. 011-23456789"
                    value={campPhone}
                    onChange={(e) => setCampPhone(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <input
                    type="checkbox"
                    id="camp-med"
                    checked={campMedical}
                    onChange={(e) => setCampMedical(e.target.checked)}
                  />
                  <label htmlFor="camp-med" style={{ cursor: 'pointer' }}>Includes Medical Facility</label>
                </div>

                <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingCamp}>
                  {submittingCamp ? 'Registering...' : 'Register Relief Camp'}
                </button>
              </form>
            )}

            {reportingType === 'photo_req' && hasPermission(user, 'VERIFY_PERSONNEL') && (
              <form onSubmit={handlePhotoReqSubmit} className="auth-form">
                <span className="layer-group-title">Request Area Photography</span>
                <p style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
                  Ask workers or public users in this area to upload recent photos.
                </p>

                <div className="form-group" style={{ marginTop: 8 }}>
                  <label>Instruction / Description</label>
                  <textarea
                    className="form-input"
                    rows="3"
                    placeholder="e.g. Need photos of the bridge elevation and river water level..."
                    value={photoReqDesc}
                    onChange={(e) => setPhotoReqDesc(e.target.value)}
                    required
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="form-group">
                    <label>Radius (km)</label>
                    <input
                      type="number"
                      className="form-input"
                      value={photoReqRadius}
                      onChange={(e) => setPhotoReqRadius(e.target.value)}
                      min="1"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Priority</label>
                    <select className="form-input" value={photoReqPriority} onChange={(e) => setPhotoReqPriority(e.target.value)}>
                      <option value="1">Low Priority</option>
                      <option value="2">Medium Priority</option>
                      <option value="3">Critical Urgency</option>
                    </select>
                  </div>
                </div>

                <div className="form-group">
                  <label>Expires In (Hours)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={photoReqExpiryHours}
                    onChange={(e) => setPhotoReqExpiryHours(e.target.value)}
                    min="1"
                    required
                  />
                </div>

                <button 
                  type="button" 
                  className={`btn btn-sm ${drawMode === 'polygon' ? 'btn-danger' : 'btn-secondary'}`}
                  onClick={drawMode === 'polygon' ? () => { setDrawMode(null); setDrawnPoints([]); } : () => setDrawMode('polygon')}
                >
                  {drawMode === 'polygon' ? 'Cancel Custom Polygon' : '📐 Draw Targeted Area Polygon'}
                </button>

                {drawnPoints && drawnPoints.length > 0 && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--color-success)', textAlign: 'center' }}>
                    ✅ Targeted boundary defined with {drawnPoints.length} vertices.
                  </span>
                )}

                <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={submittingPhotoReq}>
                  {submittingPhotoReq ? 'Broadcasting Request...' : 'Broadcast Photo Request'}
                </button>
              </form>
            )}
          </div>
        )}
        {/* --- PERSONNEL PANEL --- */}
        {activePanel === 'personnel' && (
          <PersonnelPanel
            user={user}
            showToast={showToast}
            onClose={() => setActivePanel(null)}
          />
        )}

        {/* --- OFFLINE MAP DOWNLOAD PANEL --- */}
        {activePanel === 'offlinemaps' && (
          <OfflineMapDownload
            mapCenter={mapCenter}
            mapBounds={mapBounds}
            showToast={showToast}
          />
        )}

        {/* --- ROUTE PHOTOS GALLERY --- */}
        {activePanel === 'gallery' && (
          <RoutePhotosGallery
            mapBounds={mapBounds}
            user={user}
            showToast={showToast}
            refreshMap={refreshMap}
          />
        )}

        {/* --- CAMP SITES DISCOVERY --- */}
        {activePanel === 'discover_camps' && (
          <CampSiteDiscovery
            mapBounds={mapBounds}
            mapCenter={mapCenter}
            user={user}
            setUser={setUser}
            showToast={showToast}
            refreshMap={refreshMap}
            drawMode={drawMode}
            setDrawMode={setDrawMode}
            drawnPoints={drawnPoints}
            setDrawnPoints={setDrawnPoints}
            focusOnMap={focusOnMap}
          />
        )}

        {/* --- TERRAIN REPORT & ANALYSIS --- */}
        {activePanel === 'terrain' && (
          <TerrainAnalysis
            mapCenter={mapCenter}
            user={user}
            showToast={showToast}
          />
        )}

        {/* --- HOSPITAL & MEDICAL PANEL (Phase 4) --- */}
        {activePanel === 'hospitals' && (
          <HospitalPanel
            mapCenter={mapCenter}
            user={user}
            showToast={showToast}
            refreshMap={refreshMap}
          />
        )}

        {/* --- FAMILY RECONNECT (Phase 4) --- */}
        {activePanel === 'family' && (
          <FamilyReconnect
            mapCenter={mapCenter}
            user={user}
            showToast={showToast}
          />
        )}

        {/* --- VOLUNTEER HUB (Phase 4) --- */}
        {activePanel === 'volunteers' && (
          <VolunteerHub
            mapCenter={mapCenter}
            user={user}
            setUser={setUser}
            showToast={showToast}
          />
        )}

        {/* --- ORG HEAD CHAT (Phase 5) --- */}
        {activePanel === 'org_chat' && (
          <OrgHeadChat
            user={user}
            showToast={showToast}
          />
        )}

        {/* --- NGO INTEGRATION (Phase 5) --- */}
        {activePanel === 'ngos' && (
          <NgoIntegration
            user={user}
            showToast={showToast}
            mapCenter={mapCenter}
          />
        )}

        {/* --- ANALYTICS DASHBOARD (Phase 5) --- */}
        {activePanel === 'analytics' && (
          <AnalyticsDashboard
            user={user}
            showToast={showToast}
          />
        )}

        {/* --- PUSH SUBSCRIBER & SIREN (Phase 5) --- */}
        {activePanel === 'push' && (
          <PushSubscriber
            user={user}
            showToast={showToast}
            mapCenter={mapCenter}
          />
        )}

        {/* --- PREDICTIONS PANEL (Phase 6) --- */}
        {activePanel === 'predictions' && (
          <PredictionPanel
            user={user}
            onSelectArea={(pred) => {
              if (mapCenter && pred.center_lat) {
                // Focus map is handled by triggering a map center updates context if available
              }
            }}
          />
        )}

        {/* --- AI ASSISTANT PANEL (Phase 6) --- */}
        {activePanel === 'ai_assistant' && (
          <AiChatPanel />
        )}

        {/* --- ADMIN: USER MANAGEMENT (Level 1 Only) --- */}
        {activePanel === 'admin' && (
          <UserManagement user={user} showToast={showToast} />
        )}

        {/* --- SETTINGS / LANGUAGE PANEL (Phase 6) --- */}
        {activePanel === 'settings' && (
          <div className="panel-stack">
            <span className="section-title">Application Settings</span>
            <LanguageSelector />
            <div className="card">
              <span className="section-title" style={{ display: 'block', marginBottom: 10 }}>
                Interface Preferences
              </span>
              <label className="layer-toggle" style={{ marginBottom: 0 }}>
                <span className="layer-toggle-label">Simple Mode (Large Icons & Simplified Text)</span>
                <input
                  type="checkbox"
                  checked={simpleMode}
                  onChange={(e) => setSimpleMode(e.target.checked)}
                />
              </label>

              <div style={{ marginTop: '16px', borderTop: '1px solid var(--color-border)', paddingTop: '16px' }}>
                <span className="layer-toggle-label" style={{ display: 'block', marginBottom: '8px', fontSize: '0.85rem', fontWeight: 600 }}>
                  Theme Mode
                </span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button 
                    className={`btn ${theme === 'cream' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                    onClick={() => setTheme('cream')}
                  >
                    🥛 Cream
                  </button>
                  <button 
                    className={`btn ${theme === 'light-off' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                    style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                    onClick={() => setTheme('light-off')}
                  >
                    🔌 Light-off
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </m.aside>
  );
}
