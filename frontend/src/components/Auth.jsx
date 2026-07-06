import React, { useState } from 'react';
import { m } from 'framer-motion';
import { api } from '../utils/api';
import { ACCESS_LEVEL_LABELS, ACCESS_LEVEL_COLORS, ACCESS_LEVEL_ICONS } from '../utils/permissions';
import { Shield, UserCheck, Phone } from 'lucide-react';

export default function Auth({ onAuthSuccess, showToast }) {
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [showGuestAccess, setShowGuestAccess] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState(''); // phone or email for login
  const [phone, setPhone] = useState(''); // registration phone
  const [email, setEmail] = useState(''); // registration email
  const [password, setPassword] = useState('');
  const [language, setLanguage] = useState('hi');

  // Guest access
  const [guestPhone, setGuestPhone] = useState('');
  const [guestLoading, setGuestLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        if (!identifier || !password) {
          showToast('Please fill in all fields.', 'error');
          setLoading(false);
          return;
        }

        const payload = {};
        if (identifier.includes('@')) {
          payload.email = identifier.trim();
        } else {
          payload.phone = identifier.trim();
        }
        payload.password = password;

        const result = await api.login(payload);
        if (result.success) {
          localStorage.setItem('sahyta_token', result.data.access_token);
          localStorage.setItem('sahyta_refresh_token', result.data.refresh_token);
          const roleLabel = ACCESS_LEVEL_LABELS[result.data.user.access_level] || 'User';
          showToast(`Welcome back, ${result.data.user.name}! (${roleLabel})`, 'success');
          onAuthSuccess(result.data.user);
        } else {
          showToast(result.error || 'Login failed. Please check credentials.', 'error');
        }
      } else {
        if (!name || !phone || !password) {
          showToast('Name, phone, and password are required.', 'error');
          setLoading(false);
          return;
        }
        if (password.length < 6) {
          showToast('Password must be at least 6 characters.', 'error');
          setLoading(false);
          return;
        }

        const payload = {
          name: name.trim(),
          phone: phone.trim(),
          password,
          language,
        };
        if (email) payload.email = email.trim();

        const result = await api.register(payload);
        if (result.success) {
          localStorage.setItem('sahyta_token', result.data.access_token);
          localStorage.setItem('sahyta_refresh_token', result.data.refresh_token);
          showToast(`Account created! Welcome, ${result.data.user.name}. You are registered as Public (Level 5).`, 'success');
          onAuthSuccess(result.data.user);
        } else {
          showToast(result.error || 'Registration failed.', 'error');
        }
      }
    } catch (err) {
      showToast('An unexpected error occurred.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleGuestAccess = async (e) => {
    e.preventDefault();
    if (!guestPhone || guestPhone.trim().length < 8) {
      showToast('Please enter a valid phone number (8+ digits).', 'error');
      return;
    }
    setGuestLoading(true);
    try {
      const result = await api.publicLogin(guestPhone.trim());
      if (result.success) {
        localStorage.setItem('sahyta_token', result.data.access_token);
        // No refresh token for guest
        showToast(`Welcome, ${result.data.user.name}! Guest access granted (Public).`, 'success');
        onAuthSuccess(result.data.user);
      } else {
        showToast(result.error || 'Guest access failed.', 'error');
      }
    } catch {
      showToast('An unexpected error occurred.', 'error');
    } finally {
      setGuestLoading(false);
    }
  };

  const activeTab = showGuestAccess ? 'guest' : isLogin ? 'signin' : 'register';

  const TabPill = () => <m.span layoutId="auth-tab-pill" className="auth-tab-pill" />;

  return (
    <div className="auth-screen">
      {/* Brand panel (desktop) */}
      <div className="auth-brand">
        <div className="auth-brand-logo">
          <Shield size={24} />
          <span>SAHYTA</span>
        </div>

        <div className="auth-brand-copy">
          <h2>Coordinated disaster response, even when networks fail.</h2>
          <p>
            SAHYTA connects citizens, rescue teams, hospitals, and relief camps on a
            single offline-first platform — built for India's emergency response.
          </p>
          <div className="auth-brand-meaning">
            <span className="devanagari">सहायता</span>
            <span className="meaning">
              Sahayata — Hindi for "help, assistance". The name is our mission.
            </span>
          </div>
        </div>

        <span className="auth-brand-footnote">
          Emergency? Dial 112 — India's national emergency number.
        </span>

        <span className="auth-brand-watermark" aria-hidden="true">सहायता</span>
      </div>

      {/* Form column */}
      <div className="auth-main">
      <div className="auth-container">
        <div className="auth-logo">
          <h1>SAHY<span className="accent">TA</span></h1>
          <p>Disaster Response & Relief Portal</p>
          <p className="auth-logo-meaning">
            <span className="devanagari">सहायता</span> (Sahayata) · Hindi for "help"
          </p>
        </div>

        {/* Access Level Info Banner */}
        <div className="auth-tier-info">
          <div className="auth-tier-info-header">
            <Shield size={14} />
            <span>5-Tier Access System</span>
          </div>
          <div className="auth-tier-chips">
            {[1, 2, 3, 4, 5].map((lv) => (
              <span
                key={lv}
                className="auth-tier-chip"
                style={{
                  color: ACCESS_LEVEL_COLORS[lv],
                  borderColor: `${ACCESS_LEVEL_COLORS[lv]}50`,
                }}
                title={`Level ${lv}`}
              >
                {ACCESS_LEVEL_ICONS[lv]} L{lv}
              </span>
            ))}
          </div>
        </div>

        <m.div
          className="auth-card"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}
        >
          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab ${activeTab === 'signin' ? 'active' : ''}`}
              onClick={() => { setIsLogin(true); setShowGuestAccess(false); }}
            >
              {activeTab === 'signin' && <TabPill />}
              Sign In
            </button>
            <button
              type="button"
              className={`auth-tab ${activeTab === 'register' ? 'active' : ''}`}
              onClick={() => { setIsLogin(false); setShowGuestAccess(false); }}
            >
              {activeTab === 'register' && <TabPill />}
              Register
            </button>
            <button
              type="button"
              className={`auth-tab guest-tab ${activeTab === 'guest' ? 'active' : ''}`}
              onClick={() => setShowGuestAccess(true)}
            >
              {activeTab === 'guest' && <TabPill />}
              <Phone size={12} /> Guest
            </button>
          </div>

          {showGuestAccess ? (
            <form onSubmit={handleGuestAccess} className="auth-form">
              <div className="guest-access-banner">
                <UserCheck size={20} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
                <div>
                  <strong>Quick Guest Access</strong>
                  <p>No password needed. Enter your phone number to access the map, SOS, and public features as a Level 5 citizen.</p>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="guest-phone">Phone Number</label>
                <input
                  id="guest-phone"
                  type="tel"
                  className="form-input"
                  placeholder="Enter your mobile number"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="btn btn-success btn-full" disabled={guestLoading}>
                {guestLoading ? (
                  <>
                    <span className="spinner"></span> Connecting...
                  </>
                ) : (
                  <>
                    <Phone size={14} /> Enter as Guest
                  </>
                )}
              </button>

              <p className="guest-note">
                Guest tokens expire after 4 hours. For full access, sign in or register.
              </p>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="auth-form">
              {!isLogin && (
                <div className="form-group">
                  <label htmlFor="reg-name">Full Name</label>
                  <input
                    id="reg-name"
                    type="text"
                    className="form-input"
                    placeholder="e.g. Inspector Rajesh Kumar"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
              )}

              {isLogin ? (
                <div className="form-group">
                  <label htmlFor="login-id">Phone or Email</label>
                  <input
                    id="login-id"
                    type="text"
                    className="form-input"
                    placeholder="Enter registered phone or email"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <>
                  <div className="form-group">
                    <label htmlFor="reg-phone">Phone Number</label>
                    <input
                      id="reg-phone"
                      type="tel"
                      className="form-input"
                      placeholder="10-digit mobile number"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="reg-email">Email (Optional)</label>
                    <input
                      id="reg-email"
                      type="email"
                      className="form-input"
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div className="form-group">
                <label htmlFor="auth-password">Password</label>
                <input
                  id="auth-password"
                  type="password"
                  className="form-input"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              {!isLogin && (
                <div className="form-group">
                  <label htmlFor="reg-lang">Preferred Language</label>
                  <select
                    id="reg-lang"
                    className="form-input"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                  >
                    <option value="en">English</option>
                    <option value="hi">हिन्दी (Hindi)</option>
                    <option value="bn">বাংলা (Bengali)</option>
                    <option value="te">తెలుగు (Telugu)</option>
                    <option value="ta">தமிழ் (Tamil)</option>
                    <option value="mr">मराठी (Marathi)</option>
                  </select>
                </div>
              )}

              <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
                {loading ? (
                  <>
                    <span className="spinner"></span> Working...
                  </>
                ) : isLogin ? (
                  'Sign In'
                ) : (
                  'Create Account'
                )}
              </button>
            </form>
          )}
        </m.div>
      </div>
      </div>
    </div>
  );
}
