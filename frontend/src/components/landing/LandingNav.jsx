import React from 'react';
import { Shield } from 'lucide-react';

export default function LandingNav({ onEnter }) {
  const handleScrollTo = (e, id) => {
    e.preventDefault();
    const element = document.querySelector(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <nav className="landing-nav">
      <div className="landing-nav-container">
        <a href="#" className="landing-brand">
          <Shield className="landing-brand-logo" />
          <span className="landing-brand-text">SAHYTA</span>
        </a>

        <div className="landing-menu">
          <a href="#name" onClick={(e) => handleScrollTo(e, '#name')} className="landing-menu-link">
            About the Name
          </a>
          <a href="#mission" onClick={(e) => handleScrollTo(e, '#mission')} className="landing-menu-link">
            Mission
          </a>
          <a href="#features" onClick={(e) => handleScrollTo(e, '#features')} className="landing-menu-link">
            Features
          </a>
          <a href="#stats" onClick={(e) => handleScrollTo(e, '#stats')} className="landing-menu-link">
            Metrics
          </a>
          <button className="btn btn-primary btn-sm" onClick={onEnter}>
            Enter Platform
          </button>
        </div>

        <div style={{ display: 'none' }} className="mobile-only-btn">
          {/* Fallback button for very small mobile, visible elements handle it */}
        </div>
        
        {/* On mobile, standard Enter Platform CTA is shown on Hero and CTA sections */}
        <button className="btn btn-primary btn-sm" style={{ display: 'none' }} onClick={onEnter}>
          Enter Platform
        </button>
      </div>
    </nav>
  );
}
