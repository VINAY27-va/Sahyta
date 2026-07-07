import React, { useEffect, useRef } from 'react';
import { api } from '../utils/api';
import { hasPermission } from '../utils/permissions';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export default function MapComponent({
  layerVisibility,
  user,
  showToast,
  setMapCenter,
  setMapBounds,
  mapRefExposed,
  drawMode,
  setDrawMode,
  drawnPoints = [],
  setDrawnPoints,
  theme,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const userMarkerRef = useRef(null);
  const activeLayersRef = useRef({
    sos: L.layerGroup(),
    camps: L.layerGroup(),
    routes: L.layerGroup(),
    workers: L.layerGroup(),
    resources: L.layerGroup(),
    tracks: L.layerGroup(),
    water: L.layerGroup(),
    landCover: L.layerGroup(),
    floodRisk: L.layerGroup(),
    safeRoute: L.layerGroup(),
    draw: L.layerGroup(),
    predictions: L.layerGroup(),
  });

  // Track visibility ref to use inside event handlers without re-binding
  const visibilityRef = useRef(layerVisibility);
  useEffect(() => {
    visibilityRef.current = layerVisibility;
  }, [layerVisibility]);

  const drawModeRef = useRef(drawMode);
  useEffect(() => {
    drawModeRef.current = drawMode;
  }, [drawMode]);

  // Update polygon drawing layer overlay when coordinates state changes
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    activeLayersRef.current.draw.clearLayers();
    
    if (drawnPoints && drawnPoints.length > 0) {
      drawnPoints.forEach((pt, idx) => {
        L.circleMarker(pt, {
          radius: 5,
          color: '#e8491d',
          fillColor: '#fff',
          fillOpacity: 1,
          weight: 2
        }).addTo(activeLayersRef.current.draw).bindTooltip(`Vertex ${idx + 1}`);
      });

      if (drawnPoints.length > 2) {
        L.polygon(drawnPoints, { color: '#e8491d', fillOpacity: 0.25, weight: 2 }).addTo(activeLayersRef.current.draw);
      } else if (drawnPoints.length === 2) {
        L.polyline(drawnPoints, { color: '#e8491d', weight: 2 }).addTo(activeLayersRef.current.draw);
      }
    }
  }, [drawnPoints]);

  useEffect(() => {
    // 1. Initialize Leaflet Map
    const map = L.map(mapContainerRef.current, {
      center: [20.5937, 78.9629], // India Center
      zoom: 5,
      zoomControl: true,
      attributionControl: true,
    });

    mapInstanceRef.current = map;
    if (mapRefExposed) {
      mapRefExposed.current = map;
    }

    // --- Tile Layers (Online map enhancement) ---
    const osmStandard = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    });

    const satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: '&copy; Esri, Maxar, Earthstar Geographics',
      maxZoom: 18,
    });

    const terrain = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenTopoMap (CC-BY-SA)',
      maxZoom: 17,
    });

    const darkMatter = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; CartoDB',
      maxZoom: 19,
    });

    // Default based on theme
    const activeTheme = localStorage.getItem('sahyta_theme') || 'light-off';
    if (activeTheme === 'light-off') {
      darkMatter.addTo(map);
    } else {
      osmStandard.addTo(map);
    }

    // Save references to toggle them later
    map._osmStandard = osmStandard;
    map._darkMatter = darkMatter;

    // Layer control
    const baseLayers = {
      '🗺️ Standard': osmStandard,
      '🛰️ Satellite': satellite,
      '🏔️ Terrain': terrain,
      '🌑 Dark': darkMatter,
    };
    L.control.layers(baseLayers, null, { position: 'topright', collapsed: true }).addTo(map);

    // --- Online / Offline status indicator ---
    const StatusControl = L.Control.extend({
      options: { position: 'topleft' },
      onAdd: function () {
        const container = L.DomUtil.create('div', 'map-status-chip');
        const updateStatus = () => {
          if (navigator.onLine) {
            container.innerHTML = '<span class="status-dot online"></span> Online — HD Tiles';
            container.className = 'map-status-chip online';
          } else {
            container.innerHTML = '<span class="status-dot offline"></span> Offline — Cached';
            container.className = 'map-status-chip offline';
          }
        };
        updateStatus();
        window.addEventListener('online', updateStatus);
        window.addEventListener('offline', updateStatus);
        // Store cleanup ref
        container._cleanupFn = () => {
          window.removeEventListener('online', updateStatus);
          window.removeEventListener('offline', updateStatus);
        };
        return container;
      },
      onRemove: function (map) {
        const container = this.getContainer();
        if (container && container._cleanupFn) container._cleanupFn();
      },
    });
    new StatusControl().addTo(map);

    // Add all layer groups to map by default (we filter contents instead)
    Object.values(activeLayersRef.current).forEach((layerGroup) => {
      layerGroup.addTo(map);
    });

    // 2. Track map movements and center point
    const updateCenter = () => {
      const center = map.getCenter();
      setMapCenter({ lat: center.lat, lng: center.lng });
      if (setMapBounds) {
        const bounds = map.getBounds();
        setMapBounds({
          north: bounds.getNorth(),
          south: bounds.getSouth(),
          east: bounds.getEast(),
          west: bounds.getWest(),
        });
      }
    };

    updateCenter();
    map.on('moveend', () => {
      updateCenter();
      loadVisibleData();
    });

    // Drawing Click / Safe Routing trigger handler
    const routingPoints = [];
    map.on('click', (e) => {
      const { lat, lng } = e.latlng;

      if (drawModeRef.current === 'polygon') {
        if (setDrawnPoints) {
          setDrawnPoints((prev) => [...prev, [lat, lng]]);
        }
        return;
      }

      if (visibilityRef.current.safeRouteSuggestion) {
        if (routingPoints.length === 0) {
          routingPoints.push([lat, lng]);
          showToast('Start coordinate registered. Click end point on map.', 'info');
          L.circleMarker([lat, lng], { radius: 8, color: '#1a7f37', fillOpacity: 0.9 })
            .addTo(activeLayersRef.current.safeRoute)
            .bindPopup('Start Position')
            .openPopup();
        } else if (routingPoints.length === 1) {
          routingPoints.push([lat, lng]);
          L.circleMarker([lat, lng], { radius: 8, color: '#d92d20', fillOpacity: 0.9 })
            .addTo(activeLayersRef.current.safeRoute)
            .bindPopup('End Position')
            .openPopup();

          showToast('Calculating safe routing paths...', 'info');
          
          api.getSafeRoute(`from=${routingPoints[0][0]},${routingPoints[0][1]}&to=${routingPoints[1][0]},${routingPoints[1][1]}`)
            .then((res) => {
              if (res.success && res.data.options) {
                res.data.options.forEach((opt, idx) => {
                  const isSafe = opt.risk === 'LOW';
                  const color = isSafe ? '#1a7f37' : opt.risk === 'MEDIUM' ? '#b45309' : '#d92d20';
                  L.polyline(opt.points.map(p => [p.lat, p.lng]), {
                    color,
                    weight: 5 - idx * 2,
                    opacity: 0.8,
                    dashArray: isSafe ? null : '5, 10'
                  }).addTo(activeLayersRef.current.safeRoute).bindPopup(`
                    <div class="popup-content">
                      <h3>🛣️ ${opt.name}</h3>
                      <p>Distance: <strong>${opt.distance_km.toFixed(2)} km</strong></p>
                      <p>Safety: <strong style="color:${color}">${opt.risk}</strong></p>
                      <p class="popup-meta">${opt.reason}</p>
                    </div>
                  `);
                });
              } else {
                showToast('Failed to calculate safe route.', 'error');
              }
            });

          // Reset points
          routingPoints.length = 0;
        }
      }
    });

    // 3. Listen to popupopen to bind action handlers programmatically
    map.on('popupopen', (e) => {
      const popup = e.popup;
      const contentNode = popup.getElement();
      if (!contentNode) return;

      // Handle SOS Claims
      const claimBtn = contentNode.querySelector('.btn-claim-sos');
      if (claimBtn) {
        claimBtn.addEventListener('click', async () => {
          const id = claimBtn.getAttribute('data-id');
          claimBtn.disabled = true;
          const result = await api.claimSos(id);
          if (result.success) {
            showToast('SOS claimed successfully. Dispatching response.', 'success');
            map.closePopup();
            loadVisibleData();
          } else {
            showToast(result.error || 'Failed to claim SOS.', 'error');
            claimBtn.disabled = false;
          }
        });
      }

      // Handle SOS Resolves
      const resolveBtn = contentNode.querySelector('.btn-resolve-sos');
      if (resolveBtn) {
        resolveBtn.addEventListener('click', async () => {
          const id = resolveBtn.getAttribute('data-id');
          resolveBtn.disabled = true;
          const result = await api.resolveSos(id);
          if (result.success) {
            showToast('SOS resolved.', 'success');
            map.closePopup();
            loadVisibleData();
          } else {
            showToast(result.error || 'Failed to resolve SOS.', 'error');
            resolveBtn.disabled = false;
          }
        });
      }

      // Handle Camp Occupancy delta updates
      const deltaBtns = contentNode.querySelectorAll('.btn-camp-occupancy');
      deltaBtns.forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          const delta = parseInt(btn.getAttribute('data-delta'));
          btn.disabled = true;
          const result = await api.updateOccupancy(id, delta);
          if (result.success) {
            showToast('Camp occupancy updated!', 'success');
            map.closePopup();
            loadVisibleData();
          } else {
            showToast(result.error || 'Occupancy delta invalid.', 'error');
            btn.disabled = false;
          }
        });
      });

      // Handle Route verification
      const verifyBtn = contentNode.querySelector('.btn-verify-route');
      if (verifyBtn) {
        verifyBtn.addEventListener('click', async () => {
          const id = verifyBtn.getAttribute('data-id');
          verifyBtn.disabled = true;
          const result = await api.verifyRoute(id);
          if (result.success) {
            showToast('Route report verified!', 'success');
            map.closePopup();
            loadVisibleData();
          } else {
            showToast(result.error || 'Verification failed.', 'error');
            verifyBtn.disabled = false;
          }
        });
      }
    });

    // 4. Try to locate user
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          map.setView([latitude, longitude], 12);

          // Add blue circle marker for current user
          userMarkerRef.current = L.circleMarker([latitude, longitude], {
            radius: 8,
            fillColor: '#1d5fc2',
            fillOpacity: 0.9,
            color: '#fff',
            weight: 2,
          }).addTo(map).bindPopup('📍 Your current location');

          // Report location to backend
          api.updateLocation({ lat: latitude, lng: longitude, battery_level: null });
        },
        () => console.warn('Geolocation access denied'),
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }

    // 5. Initial load and start interval
    loadVisibleData();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadVisibleData();
      }
    }, 20000);

    return () => {
      clearInterval(interval);
      map.remove();
    };
  }, []);

  // Sync map base layer with active theme
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (map._osmStandard && map._darkMatter) {
      if (theme === 'light-off') {
        if (map.hasLayer(map._osmStandard)) {
          map.removeLayer(map._osmStandard);
        }
        map.addLayer(map._darkMatter);
      } else {
        if (map.hasLayer(map._darkMatter)) {
          map.removeLayer(map._darkMatter);
        }
        map.addLayer(map._osmStandard);
      }
    }
  }, [theme]);

  // Trigger reloading data when visibility changes
  useEffect(() => {
    loadVisibleData();
  }, [layerVisibility]);

  const loadVisibleData = async () => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;
    const bounds = map.getBounds();
    const bbox = `${bounds.getSouth()},${bounds.getWest()},${bounds.getNorth()},${bounds.getEast()}`;
    const params = `bbox=${bbox}`;

    const vis = visibilityRef.current;

    // Load SOS
    if (vis.sos) {
      api.listSos(`${params}&status=OPEN`).then((res) => {
        if (!res.success) return;
        activeLayersRef.current.sos.clearLayers();
        res.data.forEach((sos) => {
          const icon = L.divIcon({
            className: 'custom-marker marker-sos sos-marker-icon',
            html: '🆘',
            iconSize: [32, 32],
            iconAnchor: [16, 16],
          });
          const canClaim = hasPermission({ access_level: user?.access_level }, 'CHECKIN_CHECKOUT');
          const statusLabel = sos.status === 'OPEN' ? 'badge-open' : 'badge-claimed';

          const marker = L.marker([sos.lat, sos.lng], { icon }).bindPopup(`
            <div class="popup-content">
              <h3>🆘 ${sos.type} SOS Alert</h3>
              <p>${sos.message || 'Needs immediate rescue'}</p>
              <p><span class="badge ${statusLabel}">${sos.status}</span></p>
              <p class="popup-meta">${new Date(sos.created_at).toLocaleString()}</p>
              ${canClaim && sos.status === 'OPEN' ? `
                <div class="popup-actions">
                  <button class="btn btn-primary btn-sm btn-claim-sos" data-id="${sos.sos_id}">Claim SOS</button>
                </div>
              ` : ''}
              ${canClaim && sos.status === 'CLAIMED' ? `
                <div class="popup-actions">
                  <button class="btn btn-secondary btn-sm btn-resolve-sos" data-id="${sos.sos_id}">Resolve SOS</button>
                </div>
              ` : ''}
            </div>
          `);
          activeLayersRef.current.sos.addLayer(marker);
        });
      });
    } else {
      activeLayersRef.current.sos.clearLayers();
    }

    // Load camps
    if (vis.camps) {
      api.listCamps(params).then((res) => {
        if (!res.success) return;
        activeLayersRef.current.camps.clearLayers();
        res.data.forEach((camp) => {
          const icon = L.divIcon({
            className: 'custom-marker marker-camp',
            html: '⛺',
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          });

          const canManage = hasPermission({ access_level: user?.access_level }, 'CHECKIN_CHECKOUT');
          const occupancyPercent = camp.capacity > 0 ? Math.round((camp.current_occupancy / camp.capacity) * 100) : 0;
          const barColor = occupancyPercent >= 90 ? '#d92d20' : occupancyPercent >= 70 ? '#b45309' : '#1a7f37';

          const marker = L.marker([camp.lat, camp.lng], { icon }).bindPopup(`
            <div class="popup-content">
              <h3>⛺ ${camp.name}</h3>
              <p>Capacity: <strong>${camp.current_occupancy} / ${camp.capacity}</strong> occupants</p>
              <div class="popup-progress-track">
                <div class="popup-progress-fill" style="width:${occupancyPercent}%;background:${barColor}"></div>
              </div>
              <p>${camp.has_medical ? '🏥 Medical Services Available' : '❌ No Medical Station'}</p>
              ${camp.contact_phone ? `<p>📞 ${camp.contact_phone}</p>` : ''}
              ${canManage ? `
                <div class="popup-actions">
                  <button class="btn btn-secondary btn-sm btn-camp-occupancy" data-id="${camp.camp_id}" data-delta="-5">-5</button>
                  <button class="btn btn-secondary btn-sm btn-camp-occupancy" data-id="${camp.camp_id}" data-delta="-1">-1</button>
                  <button class="btn btn-primary btn-sm btn-camp-occupancy" data-id="${camp.camp_id}" data-delta="1">+1</button>
                  <button class="btn btn-primary btn-sm btn-camp-occupancy" data-id="${camp.camp_id}" data-delta="5">+5</button>
                </div>
              ` : ''}
            </div>
          `);
          activeLayersRef.current.camps.addLayer(marker);
        });
      });
    } else {
      activeLayersRef.current.camps.clearLayers();
    }

    // Load routes
    if (vis.routes) {
      api.listRoutes(params).then((res) => {
        if (!res.success) return;
        activeLayersRef.current.routes.clearLayers();
        res.data.forEach((route) => {
          const statusClass = `marker-route-${route.status.toLowerCase()}`;
          const emojis = { SAFE: '✅', BLOCKED: '🚫', FLOODED: '🌊', DAMAGED: '⚠️' };
          const icon = L.divIcon({
            className: `custom-marker ${statusClass}`,
            html: emojis[route.status] || '❓',
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          });

          const canVerify = hasPermission({ access_level: user?.access_level }, 'VERIFY_ROUTE') && !route.verified;

          const marker = L.marker([route.lat, route.lng], { icon }).bindPopup(`
            <div class="popup-content">
              <h3>Route Status: <span class="badge badge-${route.status.toLowerCase()}">${route.status}</span></h3>
              <p>${route.description || 'No description provided.'}</p>
              <p>Status: ${route.verified ? '✅ Verified Report' : '⏳ Pending Verification'}</p>
              ${route.photo_url ? `<p><a class="popup-link" href="${route.photo_url}" target="_blank">📷 View Uploaded Photo</a></p>` : ''}
              ${canVerify ? `
                <div class="popup-actions">
                  <button class="btn btn-primary btn-sm btn-verify-route" data-id="${route.report_id}">Verify Route</button>
                </div>
              ` : ''}
            </div>
          `);
          activeLayersRef.current.routes.addLayer(marker);
        });
      });
    } else {
      activeLayersRef.current.routes.clearLayers();
    }

    // Load workers
    if (vis.workers) {
      Promise.all([
        api.listLocations(params).catch(() => ({ success: false, data: [] })),
        api.listPersonnel(params).catch(() => ({ success: false, data: [] }))
      ]).then(([locsRes, personnelRes]) => {
        activeLayersRef.current.workers.clearLayers();

        // 1. Live locations
        if (locsRes.success) {
          locsRes.data.forEach((worker) => {
            if (user && worker.user_id === user.user_id) return;
            const isVol = worker.is_volunteer === 1;
            const markerColor = worker.is_sos_active ? '#d92d20' : isVol ? '#1a7f37' : '#1d5fc2';
            const markerEmoji = isVol ? '🙋' : '👷';
            const markerRole = isVol ? 'Volunteer' : 'Rescue Worker';

            const marker = L.circleMarker([worker.lat, worker.lng], {
              radius: 6,
              fillColor: markerColor,
              fillOpacity: 0.9,
              color: '#fff',
              weight: 1.5,
            }).bindPopup(`
              <div class="popup-content">
                <h3>${markerEmoji} ${worker.name || 'Rescue Worker'}</h3>
                <p>Role: <strong>${markerRole}</strong> (Level ${worker.access_level})</p>
                ${worker.battery_level ? `<p>🔋 Device Battery: ${worker.battery_level}%</p>` : ''}
                ${worker.is_sos_active ? '<p class="popup-sos-alert">🚨 USER TRIGGERED SOS</p>' : ''}
                <p class="popup-meta">Last update: ${new Date(worker.updated_at).toLocaleTimeString()}</p>
              </div>
            `);
            activeLayersRef.current.workers.addLayer(marker);
          });
        }

        // 2. Personnel checked-in pins
        if (personnelRes.success) {
          const ROLE_COLORS = { RESCUER: '#d92d20', MEDIC: '#1a7f37', LOGISTICS: '#b45309', VOLUNTEER: '#1d5fc2', COMMS: '#7c3aed' };
          const ROLE_LABELS = { RESCUER: '🚒 Rescuer', MEDIC: '🏥 Medic', LOGISTICS: '📦 Logistics', VOLUNTEER: '🤝 Volunteer', COMMS: '📡 Comms' };

          personnelRes.data.forEach((person) => {
            if (!person.lat || !person.lng) return;

            const initials = person.full_name
              .split(' ')
              .filter(Boolean)
              .slice(0, 2)
              .map(w => w[0].toUpperCase())
              .join('');

            let hash = 0;
            for (let i = 0; i < person.full_name.length; i++) {
              hash = person.full_name.charCodeAt(i) + ((hash << 5) - hash);
            }
            const bg = `hsl(${Math.abs(hash) % 360}, 55%, 40%)`;
            const borderColor = ROLE_COLORS[person.role] || '#e8491d';

            const avatarHtml = person.photo_thumb_url
              ? `<div class="map-avatar-container" style="border-color: ${borderColor}">
                   <img src="${person.photo_thumb_url}" class="map-avatar-img" onError="this.style.display='none';this.nextSibling.style.display='flex';" />
                   <div class="map-avatar-fallback" style="background: ${bg}">${initials}</div>
                 </div>`
              : `<div class="map-avatar-container text-only" style="border-color: ${borderColor}; background: ${bg}">
                   ${initials}
                 </div>`;

            const avatarIcon = L.divIcon({
              className: 'leaflet-avatar-icon',
              html: avatarHtml,
              iconSize: [28, 28],
              iconAnchor: [14, 14],
            });

            const marker = L.marker([person.lat, person.lng], { icon: avatarIcon }).bindPopup(`
              <div class="popup-content">
                <div class="popup-header-row">
                  <h3>👷 ${person.full_name}</h3>
                  ${person.verification_status === 'VERIFIED' ? '<span class="popup-verified" title="Verified">🛡️</span>' : ''}
                </div>
                <p>Role: <strong style="color:${borderColor}">${ROLE_LABELS[person.role] || person.role}</strong></p>
                ${person.designation ? `<p>Designation: ${person.designation}</p>` : ''}
                <p>Checked-in: <strong>${person.site_assignment}</strong></p>
                <p class="popup-meta">Since: ${new Date(person.checked_in_at).toLocaleString()}</p>
              </div>
            `);
            activeLayersRef.current.workers.addLayer(marker);
          });
        }
      });
    } else {
      activeLayersRef.current.workers.clearLayers();
    }

    // Load resources
    if (vis.resources) {
      api.listResources(params).then((res) => {
        if (!res.success) return;
        activeLayersRef.current.resources.clearLayers();
        res.data.forEach((resource) => {
          const icon = L.divIcon({
            className: 'custom-marker marker-resource',
            html: '📦',
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          });

          const marker = L.marker([resource.lat, resource.lng], { icon }).bindPopup(`
            <div class="popup-content">
              <h3>📦 Resource: ${resource.resource_type}</h3>
              <p>Available: <strong>${resource.quantity_available}</strong> units</p>
              <p>Needed: <strong>${resource.quantity_needed}</strong> units</p>
              <p>Urgency: ${'🔴'.repeat(resource.urgency)}</p>
              <p class="popup-meta">Reported: ${new Date(resource.created_at).toLocaleString()}</p>
            </div>
          `);
          activeLayersRef.current.resources.addLayer(marker);
        });
      });
    } else {
      activeLayersRef.current.resources.clearLayers();
    }

    // --- PHASE 3 OVERLAYS ---

    // Load water bodies
    if (vis.water) {
      api.getWaterBodies(params).then((res) => {
        if (!res.success) return;
        activeLayersRef.current.water.clearLayers();
        L.geoJSON(res.data, {
          style: { color: '#1d5fc2', weight: 3, fillOpacity: 0.35, fillColor: '#1d5fc2' }
        }).addTo(activeLayersRef.current.water);
      });
    } else {
      activeLayersRef.current.water.clearLayers();
    }

    // Load land cover
    if (vis.landCover) {
      api.getLandCover(params).then((res) => {
        if (!res.success) return;
        activeLayersRef.current.landCover.clearLayers();
        L.geoJSON(res.data, {
          style: (feature) => ({
            fillColor: feature.properties.color || '#15803d',
            color: 'transparent',
            fillOpacity: 0.2
          })
        }).addTo(activeLayersRef.current.landCover);
      });
    } else {
      activeLayersRef.current.landCover.clearLayers();
    }

    // Load flood risk assessment
    if (vis.floodRisk) {
      const center = map.getCenter();
      api.getFloodRisk(`lat=${center.lat}&lng=${center.lng}&radius=2.5`).then((res) => {
        if (!res.success) return;
        activeLayersRef.current.floodRisk.clearLayers();
        const color = res.data.flood_risk === 'HIGH' ? '#d92d20' : res.data.flood_risk === 'MEDIUM' ? '#b45309' : '#1a7f37';
        L.circle([res.data.lat, res.data.lng], {
          radius: res.data.radius_km * 1000,
          color: color,
          fillColor: color,
          fillOpacity: 0.15,
          weight: 2
        }).bindPopup(`
          <div class="popup-content">
            <h3>🌊 Flood Hazard Risk</h3>
            <p>Rating: <strong style="color:${color}">${res.data.flood_risk}</strong> (Score: ${res.data.score}/100)</p>
            <p class="popup-meta">${res.data.reason}</p>
          </div>
        `).addTo(activeLayersRef.current.floodRisk);
      });
    } else {
      activeLayersRef.current.floodRisk.clearLayers();
    }

    // Load elevation profiles
    if (vis.elevation) {
      const center = map.getCenter();
      api.getElevation(`lat=${center.lat}&lng=${center.lng}&radius=2`).then((res) => {
        if (!res.success) return;
        activeLayersRef.current.floodRisk.clearLayers(); // share group or clear
        L.circle([center.lat, center.lng], {
          radius: 2000,
          color: '#e8491d',
          fillColor: '#e8491d',
          fillOpacity: 0.1,
          weight: 1
        }).bindPopup(`
          <div class="popup-content">
            <h3>🏔️ Elevation Profile</h3>
            <p>Avg Elevation: <strong>${res.data.avg.toFixed(1)} m</strong></p>
            <p>Min / Max: <strong>${res.data.min.toFixed(1)}m - ${res.data.max.toFixed(1)}m</strong></p>
            <p>Max Slope: <strong>${res.data.slope.toFixed(2)}%</strong></p>
            <p class="popup-meta">Source: ${res.data.source}</p>
          </div>
        `).addTo(activeLayersRef.current.floodRisk);
      });
    }

    // Load active GPS tracks
    if (vis.workers && vis.tracks) {
      api.listTracks().then(async (res) => {
        if (!res.success) return;
        activeLayersRef.current.tracks.clearLayers();
        
        const detailsPromises = res.data.map(t => api.getTrackDetails(t.track_id).catch(() => null));
        const detailedTracks = await Promise.all(detailsPromises);
        
        const getWorkerColor = (id) => {
          let hash = 0;
          for (let i = 0; i < id.length; i++) {
            hash = id.charCodeAt(i) + ((hash << 5) - hash);
          }
          return `hsl(${Math.abs(hash) % 360}, 65%, 42%)`;
        };

        detailedTracks.forEach((trackRes) => {
          if (!trackRes || !trackRes.success) return;
          const track = trackRes.data;
          const pts = track.points || [];
          if (pts.length < 2) return;

          L.polyline(pts.map(p => [p.lat, p.lng]), {
            color: getWorkerColor(track.worker_id),
            weight: 4,
            opacity: 0.85
          }).bindPopup(`
            <div class="popup-content">
              <h3>👷 Worker Path Track</h3>
              <p>Worker: <strong>${track.worker_id}</strong></p>
              <p>Total Distance: <strong>${track.total_distance_km.toFixed(2)} km</strong></p>
              <p>Summary: <strong>${track.route_status_summary || 'ACTIVE'}</strong></p>
              <p class="popup-meta">Started: ${new Date(track.start_time).toLocaleTimeString()}</p>
            </div>
          `).addTo(activeLayersRef.current.tracks);
        });
      });
    } else {
      activeLayersRef.current.tracks.clearLayers();
    }

    // Clear safe route if overlay toggle goes false
    if (!vis.safeRouteSuggestion) {
      activeLayersRef.current.safeRoute.clearLayers();
    }

    // Load active predictions layer (Phase 6)
    if (vis.predictions) {
      api.get('/api/predictions').then((res) => {
        if (!res) return;
        activeLayersRef.current.predictions.clearLayers();
        res.forEach((pred) => {
          const color = pred.severity === 'EXTREME' ? '#d92d20' : pred.severity === 'WARNING' ? '#b45309' : pred.severity === 'ADVISORY' ? '#e8491d' : '#a16207';
          
          let mapLayer;
          // Render GeoJSON if present, otherwise circle overlay
          if (pred.affected_area) {
            mapLayer = L.geoJSON(pred.affected_area, {
              style: { color, weight: 2.5, fillOpacity: 0.15, fillColor: color }
            });
          } else {
            mapLayer = L.circle([pred.center_lat, pred.center_lng], {
              radius: pred.radius_km * 1000,
              color,
              fillColor: color,
              fillOpacity: 0.12,
              weight: 2
            });
          }

          mapLayer.bindPopup(`
            <div class="popup-content">
              <h3 style="color:${color}">🚨 Prediction: ${pred.event_type}</h3>
              <p>Severity: <strong>${pred.severity}</strong></p>
              <p>Source: <strong>${pred.source}</strong></p>
              <p>${pred.description || ''}</p>
              <p class="popup-meta">Check Side Panel for full prep checklist.</p>
            </div>
          `).addTo(activeLayersRef.current.predictions);
        });
      }).catch(err => console.error('Predictions map load err:', err));
    } else {
      activeLayersRef.current.predictions.clearLayers();
    }

  };

  return <div ref={mapContainerRef} className="map-container" />;
}
