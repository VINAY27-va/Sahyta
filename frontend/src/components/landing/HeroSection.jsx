import React, { useRef } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

export default function HeroSection({ onEnter }) {
  const containerRef = useRef(null);

  useGSAP(() => {
    // Only run if user does not prefer reduced motion
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.from('.hero-eyebrow', { opacity: 0, y: -15, duration: 0.8 })
      .from('.hero-headline', { opacity: 0, y: 30, duration: 1.0 }, '-=0.6')
      .from('.hero-subtitle', { opacity: 0, y: 20, duration: 0.8 }, '-=0.7')
      .from('.hero-ctas .btn', { opacity: 0, y: 15, stagger: 0.15, duration: 0.6 }, '-=0.5')
      .from('.hero-topo-bg path', { opacity: 0, strokeDasharray: '0, 1000', stagger: 0.08, duration: 1.5 }, '-=1.0');
  }, { scope: containerRef });

  return (
    <div ref={containerRef} className="hero-section-outer">
      {/* Topographic contours background */}
      <svg className="hero-topo-bg" width="100%" height="100%" viewBox="0 0 1440 800" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M-100,200 Q200,100 500,250 T1100,150 T1600,300" stroke="var(--color-navy)" strokeWidth="1" />
        <path d="M-100,250 Q200,150 500,300 T1100,200 T1600,350" stroke="var(--color-navy)" strokeWidth="1" />
        <path d="M-100,300 Q200,200 500,350 T1100,250 T1600,400" stroke="var(--color-primary)" strokeWidth="1.5" />
        <path d="M-100,350 Q200,250 500,400 T1100,300 T1600,450" stroke="var(--color-navy)" strokeWidth="1" />
        <path d="M-100,400 Q200,300 500,450 T1100,350 T1600,500" stroke="var(--color-navy)" strokeWidth="1" />
        <path d="M-100,500 Q300,600 700,450 T1300,550 T1600,500" stroke="var(--color-primary)" strokeWidth="1.5" />
        <path d="M-100,550 Q300,650 700,500 T1300,600 T1600,550" stroke="var(--color-navy)" strokeWidth="1" />
        <path d="M-100,600 Q300,700 700,550 T1300,650 T1600,600" stroke="var(--color-navy)" strokeWidth="1" />
      </svg>

      <div className="landing-section hero-section-inner">
        <span className="hero-eyebrow">Disaster Response Platform · India</span>
        <h1 className="hero-headline">
          Help arrives faster when everyone is on the same map
        </h1>
        <p className="hero-subtitle">
          SAHYTA bridges the gap between emergency responders, resources, and citizens. Built to coordinate relief where networks fail.
        </p>
        <div className="hero-ctas">
          <button className="btn btn-primary" onClick={onEnter}>
            Enter Platform
          </button>
          <button className="btn btn-secondary" onClick={onEnter}>
            Get Help Now
          </button>
        </div>
      </div>
    </div>
  );
}
