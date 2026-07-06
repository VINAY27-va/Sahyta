/**
 * SAHYTA — Web Push Alerts & Web Audio Siren Component (Phase 5)
 */

import React, { useState, useEffect, useRef } from 'react';
import { api } from '../utils/api';
import { Bell, BellOff, Volume2, VolumeX, ShieldAlert, Send } from 'lucide-react';

export default function PushSubscriber({ user, showToast, mapCenter }) {
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sirenPlaying, setSirenPlaying] = useState(false);

  // Send alert form (Level 4+)
  const [alertTitle, setAlertTitle] = useState('');
  const [alertMsg, setAlertMsg] = useState('');
  const [alertChannel, setAlertChannel] = useState('PUSH');
  const [alertPriority, setAlertPriority] = useState('ORANGE');
  const [sendingAlert, setSendingAlert] = useState(false);

  // Audio Context Ref for siren tone
  const audioCtxRef = useRef(null);
  const oscillatorRef = useRef(null);
  const gainNodeRef = useRef(null);

  useEffect(() => {
    // Check permission state
    if ('Notification' in window) {
      setSubscribed(Notification.permission === 'granted');
    }
  }, []);

  async function handleSubscribe() {
    if (!('Notification' in window)) {
      showToast('Notifications not supported in this browser.', 'error');
      return;
    }
    setLoading(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        // Mock a Web Push subscription object to register with CF Workers D1
        const mockSub = {
          endpoint: `https://fcm.googleapis.com/fcm/send/mock-${user.user_id}-${Math.random().toString(36).substr(2, 9)}`,
          keys: {
            p256dh: 'BBPx33e5_45-hsdhjfhdfjkewyrwei-sfjhsdfjhskd_mockkey',
            auth: 'auth_key_mock_12345'
          }
        };
        const res = await api.subscribePush(mockSub);
        if (res.success) {
          setSubscribed(true);
          showToast('Alert notifications subscribed successfully!', 'success');
        } else {
          showToast(res.error || 'Failed to subscribe push.', 'error');
        }
      } else {
        showToast('Notification permission denied.', 'error');
      }
    } catch {
      showToast('Error subscribing to push.', 'error');
    }
    setLoading(false);
  }

  async function handleUnsubscribe() {
    setLoading(true);
    try {
      // Mock unsubscribe
      const mockSub = { endpoint: `https://fcm.googleapis.com/fcm/send/mock-${user.user_id}` };
      await api.unsubscribePush(mockSub);
      setSubscribed(false);
      showToast('Unsubscribed from alert notifications.', 'info');
    } catch {}
    setLoading(false);
  }

  // ── SIREN / EMERGENCY LOUD ALERT (Web Audio API) ────────────────────
  function startSiren() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioContextClass();
      audioCtxRef.current = audioCtx;

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, audioCtx.currentTime); // start frequency

      // Sweeping frequency effect for siren
      osc.frequency.linearRampToValueAtTime(880, audioCtx.currentTime + 1.0);
      osc.frequency.linearRampToValueAtTime(440, audioCtx.currentTime + 2.0);

      // loop frequency sweep
      let count = 0;
      const interval = setInterval(() => {
        if (!oscillatorRef.current) {
          clearInterval(interval);
          return;
        }
        const now = audioCtx.currentTime;
        osc.frequency.linearRampToValueAtTime(880, now + 1.0);
        osc.frequency.linearRampToValueAtTime(440, now + 2.0);
      }, 2000);

      gain.gain.setValueAtTime(0.3, audioCtx.currentTime); // set volume

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start();
      oscillatorRef.current = osc;
      gainNodeRef.current = gain;

      setSirenPlaying(true);
      showToast('🚨 SIREN AUDIO PLAYING AT VOLUME', 'error');
    } catch (e) {
      console.error('Web Audio init error:', e);
    }
  }

  function stopSiren() {
    try {
      if (oscillatorRef.current) {
        oscillatorRef.current.stop();
        oscillatorRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
      setSirenPlaying(false);
      showToast('Emergency siren stopped.', 'info');
    } catch {}
  }

  async function handleSendAlert(e) {
    e.preventDefault();
    if (!alertTitle || !alertMsg) return;
    setSendingAlert(true);
    try {
      const res = await api.sendPushAlert({
        title: alertTitle,
        message: alertMsg,
        channel: alertChannel,
        priority: alertPriority,
        lat: mapCenter?.lat,
        lng: mapCenter?.lng,
        radius_km: 10
      });
      if (res.success) {
        showToast(`Alert broadcast successfully to ${res.data.recipients_count} targets.`, 'success');
        setAlertTitle(''); setAlertMsg('');

        // If priority is RED and channel is PUSH, trigger local siren play for public safety demo
        if (alertPriority === 'RED') {
          startSiren();
        }
      } else {
        showToast(res.error || 'Failed to send alert.', 'error');
      }
    } catch {
      showToast('Error broadcasting alert.', 'error');
    }
    setSendingAlert(false);
  }

  return (
    <div className="panel-stack">
      {/* Client notification toggle */}
      <div className="card-glass" style={{ padding: '14px', textAlign: 'center' }}>
        <p style={{ fontWeight: 700, fontSize: '0.85rem', margin: '0 0 6px' }}>Web Push Notification Settings</p>
        <p className="hint-text" style={{ fontSize: '0.7rem', marginBottom: '10px' }}>
          Subscribe to receive weather warnings, critical structural alerts, and local area disaster updates.
        </p>
        {subscribed ? (
          <button className="btn btn-sm btn-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            onClick={handleUnsubscribe} disabled={loading}>
            <BellOff size={14} /> Unsubscribe Alerts
          </button>
        ) : (
          <button className="btn btn-sm btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            onClick={handleSubscribe} disabled={loading}>
            <Bell size={14} /> Subscribe Alerts
          </button>
        )}
      </div>

      {/* Siren Loud Alert Audio test */}
      <div className="card-glass" style={{ padding: '14px', textAlign: 'center', border: '1px solid var(--color-danger-tint)' }}>
        <p style={{ fontWeight: 700, fontSize: '0.85rem', margin: '0 0 4px', color: 'var(--color-danger)' }}>🚨 Emergency Siren Warning Audio</p>
        <p className="hint-text" style={{ fontSize: '0.7rem', marginBottom: '10px' }}>
          This utilizes Web Audio API to play a dual-sweep alarm tone on devices during RED priority disaster events.
        </p>
        {sirenPlaying ? (
          <button className="btn btn-danger btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }} onClick={stopSiren}>
            <VolumeX size={14} /> Stop Siren Sound
          </button>
        ) : (
          <button className="btn btn-sm btn-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'var(--color-danger-tint)', color: 'var(--color-danger)', border: '1px solid var(--color-danger-tint)' }} onClick={startSiren}>
            <Volume2 size={14} /> Trigger Warning Siren
          </button>
        )}
      </div>

      {/* Broadcast Form (Level 4/1) */}
      {user?.access_level <= 4 && (
        <form onSubmit={handleSendAlert} className="auth-form card" style={{ padding: '12px', borderRadius: '12px' }}>
          <span className="layer-group-title panel-row" style={{ gap: '4px' }}>
            <ShieldAlert size={14} /> Broadcast Geo-Targeted Warning
          </span>

          <div className="form-group">
            <label>Alert Title *</label>
            <input className="form-input" value={alertTitle} onChange={e => setAlertTitle(e.target.value)} required placeholder="e.g. Cyclone RED Warning पुणे" />
          </div>

          <div className="form-group">
            <label>Emergency Message Details *</label>
            <textarea className="form-input" rows="2" value={alertMsg} onChange={e => setAlertMsg(e.target.value)} required placeholder="Heavy rainfall and 100km/h winds predicted within Pune South sector. Evacuate immediately." />
          </div>

          <div className="panel-grid-2">
            <div className="form-group">
              <label>Alert Channel</label>
              <select className="form-input" value={alertChannel} onChange={e => setAlertChannel(e.target.value)}>
                <option value="PUSH">Web Push Notification</option>
                <option value="SMS">SMS (MSG91 / Twilio)</option>
                <option value="EMAIL">Email Summary Report</option>
                <option value="SIREN">Broadcast Siren Trigger</option>
              </select>
            </div>
            <div className="form-group">
              <label>Priority Level</label>
              <select className="form-input" value={alertPriority} onChange={e => setAlertPriority(e.target.value)}>
                <option value="YELLOW">Yellow (Alert)</option>
                <option value="ORANGE">Orange (Severe)</option>
                <option value="RED">RED (Extreme Danger)</option>
              </select>
            </div>
          </div>

          <button type="submit" className={`btn btn-full btn-sm ${alertPriority === 'RED' ? 'btn-danger' : 'btn-primary'}`} disabled={sendingAlert}>
            <Send size={12} style={{ marginRight: '4px' }} /> {sendingAlert ? 'Broadcasting…' : 'Publish Emergency Broadcast'}
          </button>
        </form>
      )}
    </div>
  );
}
