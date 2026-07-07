import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Auth from './components/Auth';
import MapComponent from './components/Map';
import SOSButton from './components/SOSButton';
import SidePanel from './components/SidePanel';
import BottomBar from './components/BottomBar';
import OfflineBanner from './components/OfflineBanner';
import { api, registerCallbacks, processQueue } from './utils/api';
import { getOutboxCount } from './utils/idb';
import { Wifi, WifiOff, LogOut, Shield } from 'lucide-react';
import { getRoleLabel, getRoleColor, getRoleIcon } from './utils/permissions';
import { I18nProvider, useTranslation } from './utils/i18n';
import VoiceAssistant from './components/VoiceAssistant';
import L from 'leaflet';
import { LazyMotion, domAnimation, MotionConfig, AnimatePresence, m } from 'framer-motion';

const LandingPage = lazy(() => import('./components/landing/LandingPage'));

function AppContent() {
  const { t } = useTranslation();
  const [user, setUser] = useState(null);
  const [screen, setScreen] = useState('landing'); // 'landing' | 'auth' | 'map'
  const [loading, setLoading] = useState(true);
  const [activePanel, setActivePanel] = useState(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [mapCenter, setMapCenter] = useState({ lat: 20.5937, lng: 78.9629 });
  const [mapBounds, setMapBounds] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [toasts, setToasts] = useState([]);

  const [simpleMode, setSimpleMode] = useState(() => {
    return localStorage.getItem('sahyta_simple_mode') === 'true';
  });

  useEffect(() => {
    localStorage.setItem('sahyta_simple_mode', simpleMode ? 'true' : 'false');
  }, [simpleMode]);

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('sahyta_theme') || 'light-off';
  });

  useEffect(() => {
    localStorage.setItem('sahyta_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', theme === 'light-off' ? '#121110' : '#faf8f5');
    }
  }, [theme]);

  // Exposed leaflet map ref
  const mapRef = useRef(null);

  const [layerVisibility, setLayerVisibility] = useState({
    sos: true,
    camps: true,
    routes: true,
    workers: true,
    resources: true,
    elevation: false,
    water: false,
    landCover: false,
    floodRisk: false,
    safeRouteSuggestion: false,
    tracks: true,
    predictions: true,
  });

  const [drawMode, setDrawMode] = useState(null);
  const [drawnPoints, setDrawnPoints] = useState([]);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      showToast('Network connection restored. Syncing offline outbox...', 'success');
      processQueue().then(refreshOutboxCount);
    };
    const handleOffline = () => {
      setOnline(false);
      showToast('Offline mode active. Actions will be queued locally.', 'warning');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const token = localStorage.getItem('sahyta_token');
    const savedUser = localStorage.getItem('sahyta_user');
    if (token && savedUser) {
      setUser(JSON.parse(savedUser));
      setScreen('map');
    }
    setLoading(false);

    registerCallbacks(
      (msg, type) => showToast(msg, type),
      (scr) => setScreen(scr),
      (cnt) => setPendingCount(cnt)
    );

    refreshOutboxCount();

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Set up periodic location updates for Ground Workers (access_level <= 3) and Volunteers
  useEffect(() => {
    if (!user) return;

    const isWorkerOrVolunteer = user.access_level <= 3 || user.is_volunteer === 1;
    if (!isWorkerOrVolunteer) return;

    const reportMyLocation = () => {
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const { latitude, longitude } = pos.coords;
            api.updateLocation({ lat: latitude, lng: longitude, battery_level: null })
              .then(() => console.log('Periodic location reported.'))
              .catch(() => console.log('Periodic location report queued offline.'));
          },
          (err) => console.warn('Periodic geolocation failed:', err),
          { enableHighAccuracy: true, timeout: 10000 }
        );
      }
    };

    // Report immediately
    reportMyLocation();

    // Set interval to run every 5 minutes (300,000 ms)
    const locInterval = setInterval(reportMyLocation, 300000);

    return () => clearInterval(locInterval);
  }, [user]);

  const focusOnMap = (lat, lng, popupHtml) => {
    if (mapRef.current) {
      mapRef.current.setView([lat, lng], 15);
      if (popupHtml) {
        L.popup()
          .setLatLng([lat, lng])
          .setContent(popupHtml)
          .openOn(mapRef.current);
      }
    }
  };

  const refreshOutboxCount = async () => {
    const count = await getOutboxCount();
    setPendingCount(count);
  };

  const showToast = (message, type = 'info') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const handleLogout = () => {
    localStorage.removeItem('sahyta_token');
    localStorage.removeItem('sahyta_user');
    setUser(null);
    setScreen('auth');
  };

  const handleLoginSuccess = (userData) => {
    setUser(userData);
    localStorage.setItem('sahyta_user', JSON.stringify(userData));
    setScreen('map');
  };

  const toggleLayer = (layerName) => {
    setLayerVisibility((prev) => ({
      ...prev,
      [layerName]: !prev[layerName],
    }));
  };

  const refreshMapData = () => {
    if (mapRef.current) {
      mapRef.current.fire('moveend');
    }
  };

  const handleVoiceCommand = (cmd) => {
    if (cmd === 'sos') {
      const sosBtn = document.getElementById('sos-trigger-btn');
      if (sosBtn) {
        sosBtn.click();
      } else {
        showToast('SOS trigger button not ready. Broadcasting alert...', 'warning');
      }
    } else if (cmd === 'camp') {
      setActivePanel('discover_camps');
    } else if (cmd === 'safe') {
      api.markSafe({
        phone: user?.phone || '9999999999',
        status: 'SAFE',
        lat: mapCenter.lat,
        lng: mapCenter.lng,
      })
        .then(() => showToast(t('marked_safe'), 'success'))
        .catch(() => showToast('Marked safe (queued offline)', 'info'));
    } else if (cmd === 'hospital') {
      setActivePanel('hospitals');
    } else if (cmd === 'route') {
      setActivePanel('report');
    } else if (cmd === 'help') {
      window.open('tel:112');
    }
  };

  if (loading) {
    return (
      <div className="app-loading">
        <Shield className="logo-icon" />
        <span>Loading SAHYTA Disaster Management Platform…</span>
      </div>
    );
  }

  return (
    <div className={`app-container ${simpleMode ? 'app-simple-mode' : ''}`}>
      <div className="toast-container">
        <AnimatePresence>
          {toasts.map((t) => (
            <m.div
              key={t.id}
              className={`toast toast-${t.type}`}
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            >
              {t.type === 'error' && <WifiOff size={16} />}
              <span>{t.message}</span>
            </m.div>
          ))}
        </AnimatePresence>
      </div>

      <OfflineBanner online={online} pendingCount={pendingCount} />

      {screen === 'landing' ? (
        <Suspense fallback={<div className="app-loading" />}>
          <LandingPage onEnter={() => setScreen('auth')} theme={theme} setTheme={setTheme} />
        </Suspense>
      ) : screen === 'auth' ? (
        <Auth onAuthSuccess={handleLoginSuccess} showToast={showToast} />
      ) : (
        <div className="main-layout">
          <div className="app-header">
            <div className="header-left">
              <Shield className="logo-icon" />
              <h1 className="app-title">
                SAHYTA
                <span className="app-title-sub">सहायता · Disaster Response Platform</span>
              </h1>
            </div>
            <div className="header-right">
              {user && (
                <span
                  className="user-badge role-badge-pill"
                  style={{
                    background: `${getRoleColor(user)}18`,
                    color: getRoleColor(user),
                    borderColor: `${getRoleColor(user)}40`,
                    borderWidth: 1,
                    borderStyle: 'solid',
                  }}
                >
                  {getRoleIcon(user)} {getRoleLabel(user)}
                </span>
              )}
              <button className="header-btn" title="Logout" onClick={handleLogout}>
                <LogOut size={16} />
              </button>
            </div>
          </div>

          <SOSButton user={user} showToast={showToast} refreshMap={refreshMapData} />

          <div className="voice-dock">
            <VoiceAssistant onCommand={handleVoiceCommand} />
          </div>

          <MapComponent
            layerVisibility={layerVisibility}
            user={user}
            showToast={showToast}
            setMapCenter={setMapCenter}
            setMapBounds={setMapBounds}
            mapRefExposed={mapRef}
            drawMode={drawMode}
            setDrawMode={setDrawMode}
            drawnPoints={drawnPoints}
            setDrawnPoints={setDrawnPoints}
            simpleMode={simpleMode}
            setSimpleMode={setSimpleMode}
            theme={theme}
          />

          <AnimatePresence>
          {activePanel && (
          <SidePanel
            key="side-panel"
            activePanel={activePanel}
            setActivePanel={setActivePanel}
            layerVisibility={layerVisibility}
            toggleLayer={toggleLayer}
            user={user}
            setUser={setUser}
            showToast={showToast}
            refreshMap={refreshMapData}
            mapCenter={mapCenter}
            mapBounds={mapBounds}
            drawMode={drawMode}
            setDrawMode={setDrawMode}
            drawnPoints={drawnPoints}
            setDrawnPoints={setDrawnPoints}
            simpleMode={simpleMode}
            setSimpleMode={setSimpleMode}
            theme={theme}
            setTheme={setTheme}
            focusOnMap={focusOnMap}
          />
          )}
          </AnimatePresence>

          <BottomBar
            activePanel={activePanel}
            setActivePanel={setActivePanel}
            onLogout={handleLogout}
            user={user}
            simpleMode={simpleMode}
          />
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <LazyMotion features={domAnimation}>
        <MotionConfig reducedMotion="user">
          <AppContent />
        </MotionConfig>
      </LazyMotion>
    </I18nProvider>
  );
}
