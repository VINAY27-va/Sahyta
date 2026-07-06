import React, { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { WifiOff, RefreshCw, AlertCircle } from 'lucide-react';
import { getOutboxCount, processQueue } from '../utils/api';

/**
 * OfflineBanner — shown when navigator.onLine is false.
 * Shows pending sync count and a manual sync trigger button.
 */
export default function OfflineBanner({ online, pendingCount }) {
  const [syncing, setSyncing] = useState(false);

  const handleManualSync = async () => {
    if (!online || syncing) return;
    setSyncing(true);
    try {
      await processQueue();
    } finally {
      setSyncing(false);
    }
  };

  const visible = !online || pendingCount > 0;

  return (
    <AnimatePresence>
    {visible && (
    <m.div
      className={`offline-banner ${!online ? 'offline' : 'pending-only'}`}
      initial={{ y: -44, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -44, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
    >
      <div className="offline-banner-inner">
        <div className="offline-banner-left">
          {!online ? (
            <>
              <WifiOff size={14} />
              <span>Offline Mode — all changes saved locally</span>
            </>
          ) : (
            <>
              <AlertCircle size={14} />
              <span>Back online</span>
            </>
          )}
        </div>

        {pendingCount > 0 && (
          <div className="offline-banner-right">
            <span className="sync-badge">{pendingCount}</span>
            <span className="sync-label">pending</span>
            {online && (
              <button
                className="sync-now-btn"
                onClick={handleManualSync}
                disabled={syncing}
                title="Sync now"
              >
                <RefreshCw size={13} className={syncing ? 'spin' : ''} />
                {syncing ? 'Syncing…' : 'Sync Now'}
              </button>
            )}
          </div>
        )}
      </div>
    </m.div>
    )}
    </AnimatePresence>
  );
}
