import React from 'react';

export default function LandingFooter() {
  return (
    <footer className="landing-footer-outer">
      <div className="landing-footer-grid">
        
        {/* Brand column */}
        <div className="footer-brand-col">
          <div className="footer-brand-text">सहायता · SAHYTA</div>
          <p className="footer-brand-desc">
            Derived from the Sanskrit/Hindi word for <strong>"assistance"</strong>, SAHYTA provides localized offline PWA infrastructure for humanitarian disaster dispatch, response, and family tracking.
          </p>
        </div>

        {/* Emergency numbers column */}
        <div>
          <h4 className="footer-links-title">Emergency Helplines</h4>
          <ul className="footer-links-list">
            <li>
              <a href="tel:112" className="footer-link">
                📞 112 — National Emergency Number
              </a>
            </li>
            <li>
              <a href="tel:108" className="footer-link">
                🚑 108 — Accident & Medical Services
              </a>
            </li>
            <li>
              <a href="tel:1078" className="footer-link">
                🌊 1078 — NDMA Disaster Management
              </a>
            </li>
          </ul>
        </div>

        {/* Resources / Links column */}
        <div>
          <h4 className="footer-links-title">Platform Documentation</h4>
          <ul className="footer-links-list">
            <li>
              <a href="#" className="footer-link">
                Privacy & Data Security
              </a>
            </li>
            <li>
              <a href="#" className="footer-link">
                Offline Capabilities
              </a>
            </li>
            <li>
              <a href="#" className="footer-link">
                Volunteers Guidelines
              </a>
            </li>
          </ul>
        </div>

      </div>

      {/* Legal and system disclaimer */}
      <div className="footer-disclaimer-band">
        <p>
          <strong>Disclaimer:</strong> SAHYTA is a collaborative logistics coordination system. It is designed to function alongside official state search-and-rescue channels. In immediate threat-to-life emergencies, always contact state authorities directly on national helpline grids.
        </p>
        <p style={{ marginTop: '8px', opacity: 0.6 }}>
          © {new Date().getFullYear()} SAHYTA Coordination Framework. Released under Open Source Humanitarian Guidelines.
        </p>
      </div>
    </footer>
  );
}
