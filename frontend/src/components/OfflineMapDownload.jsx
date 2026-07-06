import React, { useState, useEffect, useRef } from 'react';
import { Download, MapPin, Check, Trash2, HardDrive, Layers, X } from 'lucide-react';
import { saveTileRegion, getAllTileRegions, removeTileRegion } from '../utils/idb';

/**
 * OfflineMapDownload
 * Lets users pre-cache OSM tiles for a selected area and zoom range.
 * Uses the current map bounds (passed as prop) or lets user enter district name.
 *
 * Communicates with SW via postMessage:
 *   Send: { type: 'PRECACHE_TILES', regionId, bounds, minZoom, maxZoom }
 *   Receive: { type: 'TILE_PROGRESS', regionId, done, total, failed, complete }
 */

// Estimate tile count for bounds + zoom levels
function estimateTileCount(bounds, minZoom, maxZoom) {
  let count = 0;
  for (let z = minZoom; z <= maxZoom; z++) {
    const minX = lonToTileX(bounds.west, z);
    const maxX = lonToTileX(bounds.east, z);
    const minY = latToTileY(bounds.north, z);
    const maxY = latToTileY(bounds.south, z);
    count += (maxX - minX + 1) * (maxY - minY + 1);
  }
  return count;
}

function lonToTileX(lon, zoom) {
  return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
}

function latToTileY(lat, zoom) {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * Math.pow(2, zoom));
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Average OSM tile is ~8-20KB; we use 15KB as estimate
const AVG_TILE_BYTES = 15 * 1024;

export default function OfflineMapDownload({ mapCenter, mapBounds, showToast }) {
  const [regions, setRegions] = useState([]);
  const [downloading, setDownloading] = useState(false);
  const [currentProgress, setCurrentProgress] = useState(null); // { regionId, done, total, failed }
  const [minZoom, setMinZoom] = useState(10);
  const [maxZoom, setMaxZoom] = useState(14);
  const [regionName, setRegionName] = useState('');
  const swRef = useRef(null);

  // Current bounds (from map or manual entry)
  const bounds = mapBounds || {
    north: (mapCenter?.lat || 20.59) + 0.5,
    south: (mapCenter?.lat || 20.59) - 0.5,
    east:  (mapCenter?.lng || 78.96) + 0.5,
    west:  (mapCenter?.lng || 78.96) - 0.5,
  };

  const tileCount = estimateTileCount(bounds, minZoom, maxZoom);
  const estimatedSize = tileCount * AVG_TILE_BYTES;

  useEffect(() => {
    loadRegions();

    // Listen for SW progress messages
    const handleMessage = (event) => {
      const data = event.data;
      if (!data || data.type !== 'TILE_PROGRESS') return;

      setCurrentProgress({ ...data });

      if (data.complete) {
        setDownloading(false);
        saveTileRegion({
          region_id: data.regionId,
          name: regionName || `Region ${data.regionId.slice(0, 6)}`,
          bounds,
          zoom_levels: [minZoom, maxZoom],
          tile_count: data.done,
          downloaded_at: new Date().toISOString(),
          size_bytes: data.done * AVG_TILE_BYTES,
        }).then(loadRegions);

        if (data.failed > 0) {
          showToast(`Downloaded ${data.done - data.failed} tiles. ${data.failed} failed (will retry from network).`, 'warning');
        } else {
          showToast(`✅ ${data.done} tiles cached! Area works offline.`, 'success');
        }
        setCurrentProgress(null);
      }
    };

    navigator.serviceWorker?.addEventListener('message', handleMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', handleMessage);
  }, [regionName, minZoom, maxZoom]);

  async function loadRegions() {
    const r = await getAllTileRegions();
    setRegions(r.sort((a, b) => new Date(b.downloaded_at) - new Date(a.downloaded_at)));
  }

  async function startDownload() {
    if (downloading) return;
    if (tileCount > 15000) {
      showToast(`Too many tiles (${tileCount.toLocaleString()}). Reduce zoom range or area size.`, 'error');
      return;
    }
    if (!navigator.serviceWorker?.controller) {
      showToast('Service worker not active. Please reload the app.', 'error');
      return;
    }

    const regionId = `region_${Date.now()}`;
    setDownloading(true);
    setCurrentProgress({ regionId, done: 0, total: tileCount, failed: 0, complete: false });

    navigator.serviceWorker.controller.postMessage({
      type: 'PRECACHE_TILES',
      regionId,
      bounds,
      minZoom,
      maxZoom,
    });
  }

  async function deleteRegion(regionId) {
    await removeTileRegion(regionId);
    showToast('Region metadata removed. Cached tiles will expire naturally.', 'info');
    loadRegions();
  }

  const progressPct = currentProgress && currentProgress.total > 0
    ? Math.round((currentProgress.done / currentProgress.total) * 100)
    : 0;

  return (
    <div className="offline-map-download">
      <div className="offline-download-section">
        <span className="layer-group-title">Download Area for Offline Use</span>
        <p className="offline-download-hint">
          Tiles will be cached for the current map view area. Zoom in for a smaller download.
        </p>

        <div className="zoom-range-row">
          <div className="form-group" style={{ flex: 1 }}>
            <label>Min Zoom</label>
            <select
              className="form-input"
              value={minZoom}
              onChange={e => setMinZoom(Number(e.target.value))}
              disabled={downloading}
            >
              {[8, 9, 10, 11, 12].map(z => <option key={z} value={z}>{z} (District)</option>)}
            </select>
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>Max Zoom</label>
            <select
              className="form-input"
              value={maxZoom}
              onChange={e => setMaxZoom(Number(e.target.value))}
              disabled={downloading}
            >
              {[12, 13, 14, 15, 16].map(z => <option key={z} value={z}>{z} (Street)</option>)}
            </select>
          </div>
        </div>

        <div className="form-group">
          <label>Region Name (optional)</label>
          <input
            type="text"
            className="form-input"
            placeholder="e.g. Nashik District, Mumbai Zone A"
            value={regionName}
            onChange={e => setRegionName(e.target.value)}
            disabled={downloading}
          />
        </div>

        {/* Estimate */}
        <div className="download-estimate">
          <div className="estimate-row">
            <Layers size={14} />
            <span>{tileCount.toLocaleString()} tiles estimated</span>
          </div>
          <div className="estimate-row">
            <HardDrive size={14} />
            <span>~{formatBytes(estimatedSize)} download</span>
          </div>
          {tileCount > 15000 && (
            <div className="estimate-warning">⚠️ Area too large. Reduce zoom range or zoom in on map.</div>
          )}
        </div>

        {/* Progress bar */}
        {downloading && currentProgress && (
          <div className="download-progress-section">
            <div className="progress-label">
              <span>Downloading tiles...</span>
              <span>{progressPct}% ({currentProgress.done.toLocaleString()} / {currentProgress.total.toLocaleString()})</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            {currentProgress.failed > 0 && (
              <div style={{ fontSize: '0.72rem', color: 'var(--color-warning)', marginTop: 4 }}>
                {currentProgress.failed} tiles failed (network issue)
              </div>
            )}
          </div>
        )}

        <button
          className="btn btn-primary btn-full btn-sm"
          onClick={startDownload}
          disabled={downloading || tileCount > 15000 || tileCount === 0}
          style={{ marginTop: 8 }}
        >
          {downloading ? (
            <>Downloading {progressPct}%…</>
          ) : (
            <><Download size={14} /> Download {tileCount > 0 ? `${tileCount.toLocaleString()} Tiles` : 'Area'}</>
          )}
        </button>
      </div>

      {/* Existing regions */}
      {regions.length > 0 && (
        <div className="offline-download-section" style={{ marginTop: 16 }}>
          <span className="layer-group-title">Downloaded Regions</span>
          <div className="regions-list">
            {regions.map(region => (
              <div key={region.region_id} className="region-card">
                <div className="region-card-left">
                  <Check size={14} className="region-check" />
                  <div>
                    <div className="region-name">{region.name}</div>
                    <div className="region-meta">
                      {region.tile_count?.toLocaleString()} tiles
                      · {formatBytes(region.size_bytes || 0)}
                      · Zoom {region.zoom_levels?.[0]}–{region.zoom_levels?.[1]}
                    </div>
                    <div className="region-date">
                      {new Date(region.downloaded_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>
                <button
                  className="btn btn-icon btn-ghost"
                  onClick={() => deleteRegion(region.region_id)}
                  title="Remove region"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
