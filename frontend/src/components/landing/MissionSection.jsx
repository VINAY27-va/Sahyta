import React, { useRef } from 'react';
import { ShieldAlert, Compass, Users } from 'lucide-react';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export default function MissionSection({ scrollerRef }) {
  const containerRef = useRef(null);

  useGSAP(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    gsap.from('.pillar-card', {
      opacity: 0,
      y: 40,
      stagger: 0.2,
      duration: 0.8,
      scrollTrigger: {
        trigger: containerRef.current,
        scroller: scrollerRef.current,
        start: 'top 85%',
        once: true
      }
    });
  }, { scope: containerRef });

  return (
    <div ref={containerRef} id="mission" className="landing-section" style={{ borderBottom: '1px solid var(--color-border)' }}>
      <div style={{ textAlign: 'center', marginBottom: '32px' }}>
        <span className="hero-eyebrow">OUR MISSION</span>
        <h2 style={{ fontFamily: 'var(--font-display, inherit)', fontSize: '2rem', fontWeight: 800, color: 'var(--color-navy-dark)', marginTop: '8px' }}>
          Three Pillars of Emergency Relief
        </h2>
      </div>

      <div className="mission-grid">
        {/* Pillar 1: Respond */}
        <div className="pillar-card">
          <div className="pillar-icon-box">
            <ShieldAlert size={28} />
          </div>
          <h3 className="pillar-title">1. Respond</h3>
          <p className="pillar-desc">
            Broadcast live SOS alerts, track active distress coordinates, and dispatch municipal/volunteer rescue responders immediately.
          </p>
        </div>

        {/* Pillar 2: Coordinate */}
        <div className="pillar-card">
          <div className="pillar-icon-box">
            <Compass size={28} />
          </div>
          <h3 className="pillar-title">2. Coordinate</h3>
          <p className="pillar-desc">
            Manage relief camp occupancy, allocate food and medical supplies, and route resources to depots through peer transfers.
          </p>
        </div>

        {/* Pillar 3: Reconnect */}
        <div className="pillar-card">
          <div className="pillar-icon-box">
            <Users size={28} />
          </div>
          <h3 className="pillar-title">3. Reconnect</h3>
          <p className="pillar-desc">
            Find and register missing family members through shared public reconnect boards and geolocated safe check-in streams.
          </p>
        </div>
      </div>
    </div>
  );
}
