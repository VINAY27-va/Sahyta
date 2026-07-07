import React from 'react';
import { Shield, Sun, Moon } from 'lucide-react';

export default function LandingNav({ onEnter, theme, setTheme }) {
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

          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setTheme(theme === 'cream' ? 'light-off' : 'cream')}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px' }}
            title={theme === 'cream' ? 'Switch to Dark Mode' : 'Switch to Cream Mode'}
          >
            {theme === 'cream' ? <Moon size={14} /> : <Sun size={14} />}
            <span>{theme === 'cream' ? 'Light-off' : 'Cream'}</span>
          </button>

          <button className="btn btn-primary btn-sm" onClick={onEnter}>
            Enter Platform
          </button>
        </div>

        <div className="landing-mobile-toggle">
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setTheme(theme === 'cream' ? 'light-off' : 'cream')}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '6px 10px' }}
            title={theme === 'cream' ? 'Switch to Dark Mode' : 'Switch to Cream Mode'}
          >
            {theme === 'cream' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
        
        {/* On mobile, standard Enter Platform CTA is shown on Hero and CTA sections */}
        <button className="btn btn-primary btn-sm" style={{ display: 'none' }} onClick={onEnter}>
          Enter Platform
        </button>
      </div>
    </nav>
  );
}
