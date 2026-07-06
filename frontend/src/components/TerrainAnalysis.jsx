import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { saveTileRegion, getAllTileRegions, removeTileRegion } from '../utils/idb';
import { ShieldAlert, Compass, Mountain, Droplets, Download, Trash, Check, Activity } from 'lucide-react';

const PRESETS = [
  { id: 'mumbai', name: 'Mumbai District', bounds: { south: 18.89, west: 72.77, north: 19.27, east: 73.01 } },
  { id: 'pune', name: 'Pune Metropolitans', bounds: { south: 18.31, west: 73.68, north: 18.72, east: 74.05 } },
  { id: 'bihar', name: 'Patna Basin', bounds: { south: 25.53, west: 84.95, north: 25.75, east: 85.25 } },
];

export default function TerrainAnalysis({ mapCenter, user, showToast }) {
  const [analysis, setAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  
  // Offline Downloads States
  const [downloads, setDownloads] = useState([]);
  const [downloadProgress, setDownloadProgress] = useState(null); // { id, done, total }

  useEffect(() => {
    loadDownloadedRegions();

    // Listen to Service Worker tile precaching progress updates
    const handleProgress = (event) => {
      if (event.data && event.data.type === 'TILE_PROGRESS') {
        const { regionId, done, total, complete } = event.data;
        setDownloadProgress({ id: regionId, done, total });
        if (complete) {
          showToast(`Offline tiles for district downloaded successfully!`, 'success');
          setDownloadProgress(null);
          // Register region in IDB
          const preset = PRESETS.find(p => p.id === regionId);
          if (preset) {
            saveTileRegion({
              region_id: regionId,
              name: preset.name,
              bounds: preset.bounds,
              downloaded_at: new Date().toISOString()
            }).then(loadDownloadedRegions);
          }
        }
      }
    };

    navigator.serviceWorker.addEventListener('message', handleProgress);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleProgress);
    };
  }, []);

  const loadDownloadedRegions = async () => {
    try {
      const list = await getAllTileRegions();
      setDownloads(list);
    } catch (e) {
      console.error(e);
    }
  };

  const handleAnalyze = async () => {
    setAnalyzing(true);
    try {
      const lat = mapCenter?.lat || 20.5937;
      const lng = mapCenter?.lng || 78.9629;
      
      const result = await api.getFloodRisk(`lat=${lat}&lng=${lng}&radius=2`);
      if (result.success) {
        setAnalysis(result.data);
        showToast('Terrain hazard analysis complete.', 'success');
      } else {
        showToast(result.error || 'Failed to analyze terrain.', 'error');
      }
    } catch {
      showToast('Error during terrain query.', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDownloadDistrict = (preset) => {
    if (downloadProgress) {
      showToast('Another download is in progress. Please wait.', 'warning');
      return;
    }

    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      setDownloadProgress({ id: preset.id, done: 0, total: 1 });
      showToast(`Caching district tiles for ${preset.name}...`, 'info');
      
      navigator.serviceWorker.controller.postMessage({
        type: 'PRECACHE_TILES',
        regionId: preset.id,
        bounds: preset.bounds,
        minZoom: 11,
        maxZoom: 14
      });
    } else {
      showToast('Service Worker not ready. Try again in a moment.', 'error');
    }
  };

  const handleDeleteDistrict = async (regionId) => {
    try {
      await removeTileRegion(regionId);
      loadDownloadedRegions();
      showToast('District offline cache removed.', 'info');
    } catch {
      showToast('Failed to delete cache.', 'error');
    }
  };

  const getRiskColor = (risk) => {
    if (risk === 'HIGH') return 'var(--color-danger)';
    if (risk === 'MEDIUM') return 'var(--color-warning)';
    return 'var(--color-success)';
  };

  return (
    <div className="terrain-panel panel-stack">
      
      {/* Analyze Button */}
      {user && user.access_level <= 2 && (
        <button 
          className="btn btn-primary btn-full btn-sm"
          onClick={handleAnalyze}
          disabled={analyzing}
        >
          <Compass size={16} /> {analyzing ? 'Analyzing Slope & Runoff...' : '🧭 Analyze Current Coordinates'}
        </button>
      )}

      {/* Terrain Report Card */}
      {analysis && (
        <div 
          className="terrain-card card-glass panel-stack" 
          style={{ padding: '14px', gap: '10px' }}
        >
          <div className="panel-row between">
            <span className="hint-text" style={{ fontSize: '0.75rem', fontWeight: 'bold', textTransform: 'uppercase' }}>
              Terrain Report Card
            </span>
            <span 
              style={{
                fontSize: '0.75rem',
                fontWeight: 'bold',
                padding: '2px 8px',
                background: getRiskColor(analysis.flood_risk),
                color: 'var(--color-text-inverse)',
                borderRadius: 'var(--radius-sm)'
              }}
            >
              ⚠️ RISK: {analysis.flood_risk}
            </span>
          </div>

          <div className="panel-grid-2" style={{ gap: '12px', marginTop: '4px' }}>
            <div className="panel-row" style={{ gap: '8px' }}>
              <Mountain size={18} style={{ color: 'var(--color-primary)' }} />
              <div>
                <div className="hint-text" style={{ fontSize: '0.65rem' }}>Avg Elevation</div>
                <div style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>{analysis.elevation_avg.toFixed(1)}m</div>
              </div>
            </div>
            <div className="panel-row" style={{ gap: '8px' }}>
              <Activity size={18} style={{ color: 'var(--color-primary)' }} />
              <div>
                <div className="hint-text" style={{ fontSize: '0.65rem' }}>Slope Profile</div>
                <div style={{ fontSize: '0.85rem', fontWeight: 'bold' }}>{analysis.slope_max.toFixed(2)}%</div>
              </div>
            </div>
          </div>

          <div className="panel-grid-2" style={{ gap: '12px' }}>
            <div>
              <div className="hint-text" style={{ fontSize: '0.65rem' }}>Min Elevation</div>
              <div style={{ fontSize: '0.8rem', fontWeight: '500' }}>{analysis.elevation_min.toFixed(1)}m</div>
            </div>
            <div>
              <div className="hint-text" style={{ fontSize: '0.65rem' }}>Max Elevation</div>
              <div style={{ fontSize: '0.8rem', fontWeight: '500' }}>{analysis.elevation_max.toFixed(1)}m</div>
            </div>
          </div>

          <div style={{ height: 1, background: 'var(--color-border)', margin: '4px 0' }} />

          <p style={{ fontSize: '0.75rem', color: 'var(--color-text-primary)', lineHeight: 1.4 }}>
            <strong>Assessment:</strong> {analysis.reason}
          </p>
        </div>
      )}
      {/* Offline Districts Downloads */}
      <div>
        <span className="layer-group-title" style={{ display: 'block', marginBottom: '8px' }}>
          💾 District Map Cache (Offline)
        </span>
        <div className="panel-stack" style={{ gap: '8px' }}>
          {PRESETS.map((preset) => {
            const isDownloaded = downloads.some(d => d.region_id === preset.id);
            const isDownloading = downloadProgress && downloadProgress.id === preset.id;
            const progressPct = isDownloading ? Math.round((downloadProgress.done / downloadProgress.total) * 100) : 0;

            return (
              <div 
                key={preset.id}
                className="card-glass panel-stack"
                style={{ padding: '12px', gap: '8px' }}
              >
                <div className="panel-row between">
                  <div style={{ fontSize: '0.8rem', fontWeight: '600', color: 'var(--color-text-primary)' }}>
                    {preset.name}
                  </div>
                  
                  {isDownloaded ? (
                    <button 
                      style={{ background: 'none', border: 'none', color: 'var(--color-danger)', cursor: 'pointer' }}
                      onClick={() => handleDeleteDistrict(preset.id)}
                    >
                      <Trash size={14} />
                    </button>
                  ) : isDownloading ? (
                    <span style={{ fontSize: '0.7rem', color: 'var(--color-primary)' }}>
                      📥 {progressPct}%
                    </span>
                  ) : (
                    <button 
                      style={{ background: 'none', border: 'none', color: 'var(--color-primary)', cursor: 'pointer' }}
                      onClick={() => handleDownloadDistrict(preset)}
                    >
                      <Download size={14} />
                    </button>
                  )}
                </div>

                {isDownloading && (
                  <div style={{ background: 'var(--color-bg-sunken)', height: 4, borderRadius: 2, overflow: 'hidden' }}>
                    <div style={{ width: `${progressPct}%`, height: '100%', background: 'var(--color-primary)' }}></div>
                  </div>
                )}
                
                {isDownloaded && (
                  <div className="panel-row" style={{ gap: '4px', fontSize: '0.65rem', color: 'var(--color-success)' }}>
                    <Check size={10} /> Saved Offline
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
