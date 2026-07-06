import React, { useRef } from 'react';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export default function NameSection({ scrollerRef }) {
  const containerRef = useRef(null);
  const pinRef = useRef(null);

  useGSAP(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    // Pin the name-section-inner during scroll scrub
    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: containerRef.current,
        scroller: scrollerRef.current,
        start: 'top top',
        end: '+=1200',
        pin: pinRef.current,
        pinSpacing: true,
        scrub: 1,
      }
    });

    // 1. Stagger Devanagari glyphs in
    tl.from('.name-glyph', {
      opacity: 0,
      y: 50,
      scale: 0.9,
      stagger: 0.25,
      duration: 1.2
    });

    // 2. Fade in transliteration "Sahayata"
    tl.from('.name-trans-sahayata', {
      opacity: 0,
      y: 15,
      duration: 0.8
    });

    // 3. Crossfade "Sahayata" to "SAHYTA"
    tl.to('.name-trans-sahayata', {
      opacity: 0,
      scale: 0.95,
      duration: 1.0
    }, '+=0.4');

    tl.from('.name-trans-sahyta', {
      opacity: 0,
      scale: 1.05,
      duration: 1.0
    }, '<'); // start at the same time

    // 4. Wipe underline (scaleX left to right)
    tl.from('.name-underline', {
      scaleX: 0,
      duration: 0.8
    }, '+=0.2');

    // 5. Fade in description paragraph
    tl.from('.name-desc', {
      opacity: 0,
      y: 15,
      duration: 0.8
    });
  }, { scope: containerRef });

  return (
    <div ref={containerRef} id="name" className="name-section-outer">
      <div ref={pinRef} className="landing-section name-section-inner">
        
        {/* Devanagari glyphs */}
        <div className="name-devanagari-container">
          <span className="name-glyph">स</span>
          <span className="name-glyph">हा</span>
          <span className="name-glyph">य</span>
          <span className="name-glyph">ता</span>
        </div>

        {/* Transliteration Absolute Stack */}
        <div className="name-transliteration" style={{ position: 'relative', width: '300px', height: '60px' }}>
          <div className="name-trans-sahayata" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display, inherit)', fontWeight: 800, fontSize: 'clamp(1.5rem, 4vw, 2.5rem)', color: 'var(--color-navy-dark)' }}>
            Sahayata
          </div>
          <div className="name-trans-sahyta" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--font-display, inherit)', fontWeight: 800, fontSize: 'clamp(1.5rem, 4vw, 2.5rem)', color: 'var(--color-primary)' }}>
            SAHYTA
          </div>
        </div>

        {/* Underline Wipe Meaning */}
        <div className="name-meaning-wrap">
          <h3 className="name-meaning">Hindi for Help / Assistance</h3>
          <div className="name-underline" />
        </div>

        {/* Closing details */}
        <p className="name-desc">
          Disasters separate families, isolates communities, and strain medical resources. SAHYTA delivers coordination tools and real-time distress mapping where networks fail.
        </p>

      </div>
    </div>
  );
}
