import React, { useRef, useEffect } from 'react';
import { ShieldAlert, Compass, Users } from 'lucide-react';

export default function MissionSection({ scrollerRef }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const root = scrollerRef?.current || null;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('mission-animate-in');
            observer.unobserve(entry.target);
          }
        });
      },
      { root, threshold: 0.15 }
    );

    const el = containerRef.current;
    if (el) observer.observe(el);
    return () => { if (el) observer.unobserve(el); };
  }, [scrollerRef]);

  return (
    <div ref={containerRef} id="mission" className="mission-section-outer">
      <div className="landing-section mission-section-inner">
        <div style={{ textAlign: 'center', marginBottom: '48px' }}>
          <span className="hero-eyebrow">OUR MISSION</span>
          <h2 style={{ fontFamily: 'var(--font-display, inherit)', fontSize: 'clamp(1.8rem, 4vw, 2.5rem)', fontWeight: 800, color: 'var(--color-navy-dark)', marginTop: '8px' }}>
            Three Pillars of Emergency Relief
          </h2>
        </div>

        <div className="mission-grid">
          {/* Pillar 1: Respond */}
          <div className="pillar-card" style={{ '--delay': '0s' }}>
            <div className="pillar-icon-box icon-danger">
              <ShieldAlert size={28} />
            </div>
            <h3 className="pillar-title">1. Respond</h3>
            <p className="pillar-desc">
              Broadcast live SOS alerts, track active distress coordinates, and dispatch municipal/volunteer rescue responders immediately.
            </p>
          </div>

          {/* Pillar 2: Coordinate */}
          <div className="pillar-card" style={{ '--delay': '0.15s' }}>
            <div className="pillar-icon-box icon-info">
              <Compass size={28} />
            </div>
            <h3 className="pillar-title">2. Coordinate</h3>
            <p className="pillar-desc">
              Manage relief camp occupancy, allocate food and medical supplies, and route resources to depots through peer transfers.
            </p>
          </div>

          {/* Pillar 3: Reconnect */}
          <div className="pillar-card" style={{ '--delay': '0.3s' }}>
            <div className="pillar-icon-box icon-success">
              <Users size={28} />
            </div>
            <h3 className="pillar-title">3. Reconnect</h3>
            <p className="pillar-desc">
              Find and register missing family members through shared public reconnect boards and geolocated safe check-in streams.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
