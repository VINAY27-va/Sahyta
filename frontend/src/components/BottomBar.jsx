import React from 'react';
import { m } from 'framer-motion';
import { useTranslation } from '../utils/i18n';
import { canAccessPanel } from '../utils/permissions';
import {
  Layers, AlertTriangle, PackageOpen, PlusSquare, Users, Settings, LogOut,
  Image, Search, Compass, HeartPulse, Heart, ClipboardList, MessageSquare,
  Briefcase, BarChart3, Bell, Brain, AlertOctagon, Settings2, UserCog
} from 'lucide-react';

export default function BottomBar({ activePanel, setActivePanel, onLogout, user, simpleMode }) {
  const { t } = useTranslation();

  /** Render a bottom bar button only if the user has panel access */
  const PanelButton = ({ panelId, icon: Icon, label, alwaysShow = false }) => {
    if (!alwaysShow && !canAccessPanel(user, panelId)) return null;
    const isActive = activePanel === panelId;
    return (
      <button
        className={`bottom-bar-btn ${isActive ? 'active' : ''}`}
        onClick={() => setActivePanel(isActive ? null : panelId)}
      >
        {isActive && <m.span layoutId="bottombar-active" className="bottom-bar-active-pill" />}
        <Icon className={simpleMode ? 'icon-large' : 'icon'} />
        {!simpleMode && <span className="label">{label}</span>}
      </button>
    );
  };

  return (
    <div className={`bottom-bar ${simpleMode ? 'simple-mode-bar' : ''}`}>

      {/* ── Universal Panels (All Levels) ── */}
      <PanelButton panelId="layers" icon={Layers} label={t('layers')} alwaysShow />
      <PanelButton panelId="alerts" icon={AlertTriangle} label={t('alerts')} alwaysShow />
      <PanelButton panelId="resources" icon={PackageOpen} label={t('resources')} alwaysShow />
      <PanelButton panelId="report" icon={PlusSquare} label={t('report')} alwaysShow />
      <PanelButton panelId="gallery" icon={Image} label={t('gallery')} alwaysShow />
      <PanelButton panelId="discover_camps" icon={Search} label={t('find_camp')} alwaysShow />
      <PanelButton panelId="predictions" icon={AlertOctagon} label={t('predictions')} alwaysShow />
      <PanelButton panelId="ai_assistant" icon={Brain} label="AI" alwaysShow />
      <PanelButton panelId="offlinemaps" icon={Settings} label={t('offline')} alwaysShow />
      <PanelButton panelId="hospitals" icon={HeartPulse} label={t('hospitals')} alwaysShow />
      <PanelButton panelId="family" icon={Heart} label={t('family')} alwaysShow />
      <PanelButton panelId="volunteers" icon={ClipboardList} label={t('volunteers')} alwaysShow />
      <PanelButton panelId="ngos" icon={Briefcase} label={t('ngo_portal')} alwaysShow />
      <PanelButton panelId="push" icon={Bell} label={t('push_alerts')} alwaysShow />
      <PanelButton panelId="settings" icon={Settings2} label={t('settings')} alwaysShow />

      {/* ── Restricted Panels (Access-Gated) ── */}
      <PanelButton panelId="personnel" icon={Users} label={t('personnel')} />
      <PanelButton panelId="terrain" icon={Compass} label="Terrain" />
      <PanelButton panelId="org_chat" icon={MessageSquare} label={t('org_chat')} />
      <PanelButton panelId="analytics" icon={BarChart3} label={t('analytics')} />

      {/* ── Level 1 Only: Admin Panel ── */}
      <PanelButton panelId="admin" icon={UserCog} label="Admin" />

      {/* ── Logout ── */}
      <button className="bottom-bar-btn logout" onClick={onLogout}>
        <LogOut className={simpleMode ? 'icon-large' : 'icon'} />
        {!simpleMode && <span className="label">{t('logout')}</span>}
      </button>
    </div>
  );
}
