import React, { useState } from 'react';
import { api } from '../utils/api';
import { AlertOctagon } from 'lucide-react';

export default function SOSButton({ user, showToast, refreshMap }) {
  const [sending, setSending] = useState(false);

  const triggerSos = () => {
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported by your browser.', 'error');
      sendSosRequest(20.5937, 78.9629); // fallback to India center
      return;
    }

    setSending(true);
    showToast('Acquiring location for SOS...', 'info');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        sendSosRequest(latitude, longitude);
      },
      (error) => {
        console.warn('Geolocation error during SOS:', error);
        showToast('Unable to retrieve location. Sending default SOS...', 'warning');
        sendSosRequest(20.5937, 78.9629);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const sendSosRequest = async (lat, lng) => {
    const clientRequestId = `sos_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    try {
      const result = await api.createSos({
        lat,
        lng,
        message: `Emergency SOS triggered by ${user?.name || 'citizen'}`,
        type: 'RESCUE',
        client_request_id: clientRequestId,
      });

      if (result.success) {
        if (result.data.queued) {
          showToast('SOS alert queued offline!', 'warning');
        } else {
          showToast('SOS broadcast sent successfully! NDRF/SDRF notified.', 'success');
        }
        if (refreshMap) refreshMap();
      } else {
        showToast(result.error || 'Failed to send SOS.', 'error');
      }
    } catch {
      showToast('SOS request failed.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <button
      id="sos-trigger-btn"
      className={`sos-button ${sending ? 'sending' : ''}`}
      onClick={triggerSos}
      disabled={sending}
    >
      <AlertOctagon size={20} />
      {sending ? 'SENDING...' : 'SOS'}
    </button>
  );
}
