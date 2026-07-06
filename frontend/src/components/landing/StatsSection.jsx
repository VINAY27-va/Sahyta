import React, { useRef } from 'react';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

export default function StatsSection({ scrollerRef }) {
  const containerRef = useRef(null);

  useGSAP(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const statsList = [
      { selector: '#stat-languages', endVal: 12 },
      { selector: '#stat-tiers', endVal: 5 },
      { selector: '#stat-offline', endVal: 100 },
      { selector: '#stat-response', endVal: 24 }
    ];

    statsList.forEach(stat => {
      const obj = { val: 0 };
      gsap.to(obj, {
        val: stat.endVal,
        duration: 2.0,
        snap: { val: 1 },
        ease: 'power2.out',
        scrollTrigger: {
          trigger: containerRef.current,
          scroller: scrollerRef.current,
          start: 'top 85%',
          once: true
        },
        onUpdate: () => {
          if (!containerRef.current) return;
          const el = containerRef.current.querySelector(stat.selector);
          if (el) {
            el.textContent = obj.val;
          }
        }
      });
    });
  }, { scope: containerRef });

  return (
    <div ref={containerRef} id="stats" className="stats-section-outer">
      <div className="landing-section stats-grid">
        {/* Stat 1 */}
        <div>
          <div className="stat-number-wrap">
            <span id="stat-languages">12</span>
          </div>
          <p className="stat-label">Localized Languages</p>
        </div>

        {/* Stat 2 */}
        <div>
          <div className="stat-number-wrap">
            <span id="stat-tiers">5</span>
          </div>
          <p className="stat-label">Access Control Levels</p>
        </div>

        {/* Stat 3 */}
        <div>
          <div className="stat-number-wrap">
            <span id="stat-offline">100</span>%
          </div>
          <p className="stat-label">Offline Capability</p>
        </div>

        {/* Stat 4 */}
        <div>
          <div className="stat-number-wrap">
            <span id="stat-response">24</span>/7
          </div>
          <p className="stat-label">Response Readiness</p>
        </div>
      </div>
    </div>
  );
}
