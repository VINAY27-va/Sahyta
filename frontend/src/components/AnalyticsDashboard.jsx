/**
 * SAHYTA — Analytics Dashboard Component (Phase 5)
 * Utilizes lightweight, reactive SVG charting (zero npm conflicts with React 19).
 */

import React, { useState, useEffect } from 'react';
import { api } from '../utils/api';
import { Download, RefreshCw, BarChart2, TrendingUp, Users, HeartPulse, Landmark } from 'lucide-react';

export default function AnalyticsDashboard({ user, showToast }) {
  const [disasterId, setDisasterId] = useState('');
  const [overview, setOverview] = useState(null);
  const [resources, setResources] = useState(null);
  const [hospitals, setHospitals] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [volunteers, setVolunteers] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchAllAnalytics();

    // Auto-refresh every 60 seconds
    const interval = setInterval(fetchAllAnalytics, 60000);
    return () => clearInterval(interval);
  }, [disasterId]);

  async function fetchAllAnalytics() {
    setLoading(true);
    try {
      const [overRes, resRes, hospRes, timeRes, volRes] = await Promise.all([
        api.getOverviewAnalytics(disasterId),
        api.getResourceAnalytics(disasterId),
        api.getHospitalAnalytics(disasterId),
        api.getTimelineAnalytics(disasterId),
        api.getVolunteerAnalytics(disasterId)
      ]);

      if (overRes.success) setOverview(overRes.data);
      if (resRes.success) setResources(resRes.data);
      if (hospRes.success) setHospitals(hospRes.data);
      if (timeRes.success) setTimeline(timeRes.data || []);
      if (volRes.success) setVolunteers(volRes.data);
    } catch (e) {
      console.error('Analytics loading error', e);
    }
    setLoading(false);
  }

  function handleExportCSV() {
    if (!overview) return;
    const rows = [
      ['Metric', 'Value'],
      ['Active SOS', overview.active_sos],
      ['Resolved SOS', overview.resolved_sos],
      ['People Helped (Est)', overview.people_helped],
      ['Open Relief Camps', overview.camps_open],
      ['Total Camp Capacity', overview.total_capacity],
      ['Current Camp Occupancy', overview.total_occupancy],
      ['Active Ground Workers', overview.workers_active],
      ['Active Volunteers', overview.volunteers_active]
    ];

    const csvContent = "data:text/csv;charset=utf-8,"
      + rows.map(e => e.join(",")).join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `SAHYTA_Analytics_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('CSV report exported!', 'success');
  }

  // ── CUSTOM SVG TIMELINE CHART ──────────────────────────────────────
  const renderTimelineChart = () => {
    if (!timeline || timeline.length === 0) return <div className="empty-state" style={{ height: '120px' }}>No timeline data.</div>;
    const height = 120;
    const width = 300;
    const padding = 20;

    const maxIncidents = Math.max(...timeline.map(t => t.incidents || 0), 10);
    const points = timeline.map((t, index) => {
      const x = padding + (index / (timeline.length - 1)) * (width - padding * 2);
      const y = height - padding - ((t.incidents || 0) / maxIncidents) * (height - padding * 2);
      return { x, y, ...t };
    });

    const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

    return (
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: 'var(--color-bg-sunken)', borderRadius: '8px' }}>
        {/* Grid lines */}
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="var(--color-border)" strokeWidth={1} />
        <line x1={padding} y1={padding} x2={width - padding} y2={padding} stroke="var(--color-border)" strokeWidth={1} strokeDasharray="3" />

        {/* Path line */}
        <path d={pathD} fill="none" stroke="var(--color-primary)" strokeWidth={2} />

        {/* Markers */}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r={3} fill="var(--color-text-inverse)" stroke="var(--color-primary)" strokeWidth={1.5} />
            {i % 2 === 0 && (
              <text x={p.x} y={height - 4} fill="var(--color-text-secondary)" fontSize="6" textAnchor="middle">
                {p.time.split(' ')[0]}
              </text>
            )}
          </g>
        ))}
      </svg>
    );
  };

  // ── CUSTOM SVG RESOURCE BAR CHART ──────────────────────────────────
  const renderResourceChart = () => {
    const list = resources?.resource_breakdown || [];
    if (list.length === 0) return <div className="empty-state" style={{ height: '120px' }}>No resource metrics.</div>;

    const width = 300;
    const height = 120;
    const paddingLeft = 60;
    const paddingRight = 10;
    const paddingTop = 10;
    const paddingBottom = 20;

    const maxQty = Math.max(...list.map(l => l.quantity), 100);
    const barHeight = 12;
    const gap = 8;

    return (
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: 'var(--color-bg-sunken)', borderRadius: '8px' }}>
        {list.map((l, index) => {
          const y = paddingTop + index * (barHeight + gap);
          const barWidth = ((l.quantity) / maxQty) * (width - paddingLeft - paddingRight);
          return (
            <g key={l.type}>
              {/* Label */}
              <text x={paddingLeft - 8} y={y + 9} fill="var(--color-text-secondary)" fontSize="7" textAnchor="end">
                {l.type.substring(0, 10)}
              </text>
              {/* Background slot */}
              <rect x={paddingLeft} y={y} width={width - paddingLeft - paddingRight} height={barHeight} fill="var(--color-border)" rx={2} />
              {/* Colored progress bar */}
              <rect x={paddingLeft} y={y} width={barWidth} height={barHeight} fill="var(--color-primary)" rx={2} />
              {/* Qty value */}
              <text x={paddingLeft + barWidth + 4} y={y + 9} fill="var(--color-text-primary)" fontSize="6.5" fontWeight={600}>
                {l.quantity}
              </text>
            </g>
          );
        })}
      </svg>
    );
  };

  // ── CUSTOM SVG HOSPITAL DONUT CHART ────────────────────────────────
  const renderHospitalDonut = () => {
    const list = hospitals?.bed_occupancy_by_hospital || [];
    if (list.length === 0) return <div className="empty-state" style={{ height: '120px' }}>No hospital occupancies.</div>;

    return (
      <div className="panel-grid-2" style={{ gap: '10px' }}>
        {list.slice(0, 4).map(h => {
          const radius = 25;
          const strokeWidth = 6;
          const circumference = 2 * Math.PI * radius;
          const strokeDashoffset = circumference - (h.occupancy_pct / 100) * circumference;

          return (
            <div key={h.name} className="panel-row" style={{ background: 'var(--color-bg-sunken)', borderRadius: '8px', padding: '8px', gap: '10px' }}>
              <svg width="60" height="60" viewBox="0 0 60 60">
                <circle cx="30" cy="30" r={radius} fill="none" stroke="var(--color-border)" strokeWidth={strokeWidth} />
                <circle cx="30" cy="30" r={radius} fill="none" stroke="var(--color-primary)" strokeWidth={strokeWidth}
                  strokeDasharray={circumference} strokeDashoffset={strokeDashoffset} strokeLinecap="round" transform="rotate(-90 30 30)" />
                <text x="30" y="34" fill="var(--color-text-primary)" fontSize="9" fontWeight={800} textAnchor="middle">{h.occupancy_pct}%</text>
              </svg>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: '0.72rem', fontWeight: 700, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.name}</p>
                <p className="hint-text" style={{ fontSize: '0.62rem', marginTop: '1px' }}>Beds Occupied</p>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="panel-stack">
      {/* Top filter bar */}
      <div className="panel-row between" style={{ gap: '8px' }}>
        <select className="form-input" style={{ flex: 1, fontSize: '0.75rem', padding: '6px 10px', margin: 0 }}
          value={disasterId} onChange={e => setDisasterId(e.target.value)}>
          <option value="">All disasters active</option>
          <option value="D1">Cyclone Pune South</option>
        </select>
        <button className="btn btn-sm btn-secondary" onClick={fetchAllAnalytics} disabled={loading} style={{ padding: '6px 10px' }}>
          <RefreshCw size={12} className={loading ? 'spin' : ''} />
        </button>
        <button className="btn btn-sm btn-primary" onClick={handleExportCSV} disabled={!overview} style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', gap: '4px' }}>
          <Download size={12} /> CSV
        </button>
      </div>

      {loading && !overview && <p className="hint-text">Calculating aggregates and metrics…</p>}

      {overview && (
        <>
          {/* KPI grid */}
          <div className="panel-grid-2" style={{ gap: '8px' }}>
            {[
              { label: 'Active SOS Alerts', value: overview.active_sos, color: 'var(--color-danger)' },
              { label: 'People Helped', value: overview.people_helped, color: 'var(--color-success)' },
              { label: 'Camps Capacity', value: `${overview.total_occupancy}/${overview.total_capacity}`, color: 'var(--color-primary)' },
              { label: 'Active Workers/Volunteers', value: `${overview.workers_active}/${overview.volunteers_active}`, color: 'var(--color-warning)' }
            ].map(k => (
              <div key={k.label} className="card-glass" style={{ padding: '10px', textAlign: 'center' }}>
                <p style={{ fontSize: '1.4rem', fontWeight: 900, color: k.color, margin: 0 }}>{k.value}</p>
                <p className="hint-text" style={{ fontSize: '0.65rem', marginTop: '2px' }}>{k.label}</p>
              </div>
            ))}
          </div>

          {/* Timeline Chart */}
          <div className="card-glass" style={{ padding: '12px' }}>
            <span className="layer-group-title panel-row" style={{ gap: '4px', marginBottom: '8px' }}>
              <TrendingUp size={12} /> Incident Velocity Trend (Hourly SOS)
            </span>
            {renderTimelineChart()}
          </div>

          {/* Resources Bar Chart */}
          <div className="card-glass" style={{ padding: '12px' }}>
            <span className="layer-group-title panel-row" style={{ gap: '4px', marginBottom: '8px' }}>
              <BarChart2 size={12} /> Resource Depot Levels (Quantity)
            </span>
            {renderResourceChart()}
            {resources?.shortages?.length > 0 && (
              <div className="alert-banner-danger" style={{ marginTop: '8px', padding: '8px' }}>
                <p style={{ fontSize: '0.65rem', fontWeight: 700, margin: '0 0 4px', color: 'inherit' }}>🚨 Item Stock Shortage Warning</p>
                {resources.shortages.map((s, idx) => (
                  <p key={idx} className="hint-text" style={{ fontSize: '0.62rem', margin: '2px 0', color: 'inherit' }}>
                    · {s.item}: critically low ({s.qty_available} units left)
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Hospital Bed Occupancies */}
          <div className="card-glass" style={{ padding: '12px' }}>
            <span className="layer-group-title panel-row" style={{ gap: '4px', marginBottom: '8px' }}>
              <HeartPulse size={12} /> Hospital Bed Occupancy status
            </span>
            {renderHospitalDonut()}
          </div>

          {/* Volunteer skills distribution */}
          {volunteers && (
            <div className="card-glass" style={{ padding: '12px' }}>
              <span className="layer-group-title panel-row" style={{ gap: '4px', marginBottom: '8px' }}>
                <Users size={12} /> Volunteer Skills distribution
              </span>
              <div className="panel-row wrap" style={{ gap: '6px' }}>
                {volunteers.skill_distribution.map(s => (
                  <span key={s.skill} style={{ fontSize: '0.65rem', background: 'var(--color-bg-sunken)', border: '1px solid var(--color-border)', borderRadius: 20, padding: '4px 10px', color: 'var(--color-text-secondary)' }}>
                    {s.skill}: {s.count} volunteers
                  </span>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
