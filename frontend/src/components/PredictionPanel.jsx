import React, { useState, useEffect } from 'react';
import { useTranslation } from '../utils/i18n';
import { api } from '../utils/api';
import { ShieldAlert, AlertTriangle, Info, RefreshCw, Navigation, ClipboardList, CheckCircle } from 'lucide-react';

export default function PredictionPanel({ user, onSelectArea }) {
  const { t } = useTranslation();
  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fetchingFeeds, setFetchingFeeds] = useState(false);
  const [lastFetched, setLastFetched] = useState(null);

  const fetchPredictions = async () => {
    setLoading(true);
    try {
      const data = await api.get('/api/predictions');
      setPredictions(data || []);
      setLastFetched(new Date());
    } catch (err) {
      console.error('Failed to load predictions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPredictions();
  }, []);

  const handleManualIngest = async () => {
    setFetchingFeeds(true);
    try {
      await api.post('/api/predictions/fetch');
      await fetchPredictions();
    } catch (err) {
      alert('Ingestion failed. Showing local/cached predictions.');
    } finally {
      setFetchingFeeds(false);
    }
  };

  const getSeverityClass = (sev) => {
    switch (sev) {
      case 'EXTREME': return 'severity-high';
      case 'WARNING': return 'severity-medium';
      case 'ADVISORY': return 'severity-low';
      default: return 'severity-low';
    }
  };

  const getSeverityIcon = (sev) => {
    switch (sev) {
      case 'EXTREME':
        return <ShieldAlert size={18} style={{ color: 'var(--color-danger)' }} />;
      case 'WARNING':
        return <AlertTriangle size={18} style={{ color: 'var(--color-warning)' }} />;
      default:
        return <Info size={18} style={{ color: 'var(--color-primary)' }} />;
    }
  };

  const getSeverityLabel = (sev) => {
    switch (sev) {
      case 'EXTREME': return t('prediction_extreme');
      case 'WARNING': return t('prediction_warning');
      case 'ADVISORY': return t('prediction_advisory');
      default: return t('prediction_watch');
    }
  };

  const isL12 = user && (user.role === 'ADMIN' || user.role === 'ORG_HEAD' || user.role === 'WORKER');

  return (
    <div className="panel-stack" style={{ height: '100%' }}>
      {/* Header */}
      <div className="panel-row between">
        <div>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{t('predictions')}</h2>
          {lastFetched && (
            <p className="hint-text" style={{ marginTop: '2px' }}>
              Last updated: {lastFetched.toLocaleTimeString()}
            </p>
          )}
        </div>
        <div className="panel-row" style={{ gap: '6px' }}>
          {isL12 && (
            <button
              onClick={handleManualIngest}
              disabled={fetchingFeeds}
              className="btn btn-primary btn-sm"
              title="Manual Trigger Disaster Ingestion API (IMD/USGS/CWC)"
            >
              <RefreshCw size={14} className={fetchingFeeds ? 'spinner' : ''} />
              <span>Ingest Feeds</span>
            </button>
          )}
          <button
            onClick={fetchPredictions}
            className="btn btn-secondary btn-sm"
            style={{ padding: '6px' }}
          >
            <RefreshCw size={16} className={loading && !fetchingFeeds ? 'spinner' : ''} />
          </button>
        </div>
      </div>

      {/* Body List */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {loading && predictions.length === 0 ? (
          <div className="empty-state">
            <div className="spinner" style={{ width: '24px', height: '24px', margin: '0 auto 8px' }} />
            <span>Loading active disaster forecast feeds…</span>
          </div>
        ) : predictions.length === 0 ? (
          <div className="empty-state">
            <ClipboardList size={32} className="icon" />
            <span>No active prediction events for India region.</span>
          </div>
        ) : (
          <div className="prediction-list">
            {predictions.map((item) => (
              <div
                key={item.event_id}
                className={`prediction-card ${getSeverityClass(item.severity)}`}
              >
                <div className="panel-row between" style={{ marginBottom: '8px' }}>
                  <div className="panel-row" style={{ gap: '8px', alignItems: 'flex-start' }}>
                    {getSeverityIcon(item.severity)}
                    <div>
                      <span className="pill" style={{ marginRight: '6px' }}>
                        {item.source}
                      </span>
                      <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                        {item.event_type} {getSeverityLabel(item.severity)}
                      </span>
                    </div>
                  </div>

                  <button
                    onClick={() => onSelectArea && onSelectArea(item)}
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '5px' }}
                    title="Center on Map"
                  >
                    <Navigation size={14} />
                  </button>
                </div>

                <p className="hint-text" style={{ marginBottom: '10px' }}>
                  {item.description}
                </p>

                {/* Prep Checklist */}
                <div className="chat-notice">
                  <div className="panel-row" style={{ gap: '6px', marginBottom: '6px', paddingBottom: '4px', borderBottom: '1px solid var(--color-border)' }}>
                    <CheckCircle size={14} style={{ color: 'var(--color-success)' }} />
                    <span className="section-title">Pre-Disaster Checklist Actions</span>
                  </div>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                    {item.prep_checklist && item.prep_checklist.length > 0 ? (
                      item.prep_checklist.map((act, i) => (
                        <li key={i} style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'flex-start', gap: '6px', marginBottom: '3px' }}>
                          <span style={{ color: 'var(--color-primary)', marginTop: '1px' }}>•</span>
                          <span>{act}</span>
                        </li>
                      ))
                    ) : (
                      <li className="hint-text">No checklists recorded for this hazard.</li>
                    )}
                  </ul>
                </div>

                <div className="panel-row between" style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--color-border)' }}>
                  <span className="hint-text" style={{ fontSize: '0.68rem' }}>Valid: {new Date(item.valid_from).toLocaleString()}</span>
                  {item.source_url && (
                    <a
                      href={item.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="popup-link"
                      style={{ fontSize: '0.72rem' }}
                    >
                      Source Link
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
