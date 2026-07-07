import React, { useRef, useEffect } from 'react';

export default function NameSection({ scrollerRef }) {
  const containerRef = useRef(null);

  useEffect(() => {
    // Use the landing-root scroller as the IntersectionObserver root
    const root = scrollerRef?.current || null;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('name-animate-in');
            observer.unobserve(entry.target); // only animate once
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
    <div ref={containerRef} id="name" className="name-section-outer">
      <div className="landing-section name-section-inner">

        {/* Devanagari glyphs */}
        <div className="name-devanagari-container">
          <span className="name-glyph" style={{ '--delay': '0s' }}>स</span>
          <span className="name-glyph" style={{ '--delay': '0.1s' }}>हा</span>
          <span className="name-glyph" style={{ '--delay': '0.2s' }}>य</span>
          <span className="name-glyph" style={{ '--delay': '0.3s' }}>ता</span>
        </div>

        {/* Transliteration */}
        <div className="name-transliteration" style={{ '--delay': '0.45s' }}>
          SAHYTA
        </div>

        {/* Underline + Meaning */}
        <div className="name-meaning-wrap" style={{ '--delay': '0.6s' }}>
          <h3 className="name-meaning">Hindi for Help / Assistance</h3>
          <div className="name-underline" />
        </div>

        {/* Description */}
        <p className="name-desc" style={{ '--delay': '0.75s' }}>
          Disasters separate families, isolates communities, and strain medical resources.
          SAHYTA delivers coordination tools and real-time distress mapping where networks fail.
        </p>

      </div>
    </div>
  );
}
