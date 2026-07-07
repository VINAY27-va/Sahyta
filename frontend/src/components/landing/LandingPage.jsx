import React, { useRef } from 'react';
import '../../styles/landing.css';

import LandingNav from './LandingNav';
import HeroSection from './HeroSection';
import NameSection from './NameSection';
import MissionSection from './MissionSection';
import FeatureShowcase from './FeatureShowcase';
import StatsSection from './StatsSection';
import CtaSection from './CtaSection';
import LandingFooter from './LandingFooter';

export default function LandingPage({ onEnter, theme, setTheme }) {
  const scrollRef = useRef(null);

  return (
    <div ref={scrollRef} className="landing-root">
      <LandingNav onEnter={onEnter} theme={theme} setTheme={setTheme} />
      <HeroSection onEnter={onEnter} />
      <NameSection scrollerRef={scrollRef} />
      <MissionSection scrollerRef={scrollRef} />
      <FeatureShowcase />
      <StatsSection scrollerRef={scrollRef} />
      <CtaSection onEnter={onEnter} />
      <LandingFooter />
    </div>
  );
}
