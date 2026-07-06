import React from 'react';
import { m } from 'framer-motion';
import { Radio, Database, MapPin, Heart, Activity, Languages, Cpu, ShieldCheck } from 'lucide-react';

const FEATURES = [
  {
    icon: Radio,
    title: 'Live SOS Broadcasts',
    desc: 'One-click emergency broadcast to alert nearby rescue personnel and volunteers. Broadcasts location telemetry live.',
  },
  {
    icon: Database,
    title: 'Offline-First Outbox',
    desc: 'Works fully offline. SOS logs, terrain notes, and report claims queue locally in IndexedDB and synchronize when back online.',
  },
  {
    icon: MapPin,
    title: 'Relief Camp Discovery',
    desc: 'Locate local emergency relief shelters, view real-time occupancy loads, and claim/allocate supply boxes.',
  },
  {
    icon: Heart,
    title: 'Family Reconnect',
    desc: 'Log check-in status and publish missing relative inquiries to trace, match, and reconnect with family members.',
  },
  {
    icon: Activity,
    title: 'Hospital & Blood Registry',
    desc: 'Real-time monitoring of available critical ICU beds, blood supply banks, and emergency vehicle transport links.',
  },
  {
    icon: Languages,
    title: 'Voice Commands & 12 Languages',
    desc: 'Operate hand-free via localized voice commands in 12 major Indian languages (Hindi, Marathi, Tamil, Bengali, and more).',
  },
  {
    icon: Cpu,
    title: 'On-Device AI Assistant',
    desc: 'Consult our offline safety AI for first-aid procedures, hazard protocols, and clean water filtering guides.',
  },
  {
    icon: ShieldCheck,
    title: '5-Tier Access Control',
    desc: 'Secure dispatch console role verification matching administrators, ground coordinators, public safety officers, and civilian volunteers.',
  },
];

export default function FeatureShowcase() {
  return (
    <div id="features" className="landing-section" style={{ borderBottom: '1px solid var(--color-border)' }}>
      <div className="features-header">
        <span className="hero-eyebrow">CORE FEATURES</span>
        <h2 style={{ fontFamily: 'var(--font-display, inherit)', fontSize: '2rem', fontWeight: 800, color: 'var(--color-navy-dark)', marginTop: '8px' }}>
          Engineered for Extreme Conditions
        </h2>
      </div>

      <div className="features-grid">
        {FEATURES.map((feat, idx) => {
          const IconComponent = feat.icon;
          return (
            <m.div 
              key={idx}
              className="feature-showcase-card"
              whileHover={{ y: -6, borderColor: 'var(--color-primary)' }}
              transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            >
              <div className="feature-title-row">
                <IconComponent className="feature-showcase-icon" size={20} />
                <h3 className="feature-showcase-title">{feat.title}</h3>
              </div>
              <p className="feature-showcase-desc">{feat.desc}</p>
            </m.div>
          );
        })}
      </div>
    </div>
  );
}
