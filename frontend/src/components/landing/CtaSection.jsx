import React from 'react';

export default function CtaSection({ onEnter }) {
  return (
    <div className="cta-section-outer">
      <div className="landing-section cta-container">
        <h2 className="cta-title">Ready to Coordinate Emergency Relief?</h2>
        <p className="cta-subtitle">
          Access the secure dispatch map, sync offline data logs, and claim active incident requests.
        </p>
        <button className="btn btn-primary" style={{ padding: '12px 32px', fontSize: '1rem' }} onClick={onEnter}>
          Enter SAHYTA
        </button>
      </div>
    </div>
  );
}
