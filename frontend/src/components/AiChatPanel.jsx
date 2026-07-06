import React, { useState, useEffect } from 'react';
import { useTranslation } from '../utils/i18n';
import { offlineAI } from '../utils/OfflineAI';
import { Brain, Send, Volume2, Download, Trash2, ShieldAlert, Cpu } from 'lucide-react';

export default function AiChatPanel() {
  const { t, locale } = useTranslation();
  const [messages, setMessages] = useState([
    {
      sender: 'ai',
      text: t('ai_disclaimer'),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [input, setInput] = useState('');
  const [disasterContext, setDisasterContext] = useState('');
  const [isModelDownloaded, setIsModelDownloaded] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isLowMem, setIsLowMem] = useState(false);

  useEffect(() => {
    // Check initial status
    const downloaded = localStorage.getItem('sahyta_offline_ai_downloaded') === 'true';
    setIsModelDownloaded(downloaded);
    setIsLowMem(offlineAI.isLowMemoryDevice());

    if (downloaded) {
      offlineAI.load().then(loaded => {
        setIsModelDownloaded(loaded);
      });
    }
  }, []);

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      await offlineAI.download((progress) => {
        setDownloadProgress(Math.round(progress));
      });
      setIsModelDownloaded(offlineAI.isLoaded);
    } catch (e) {
      alert('Download failed. Falling back to offline KB mode.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleDelete = () => {
    if (window.confirm('Delete local AI Model to save space?')) {
      offlineAI.deleteModel();
      setIsModelDownloaded(false);
      setDownloadProgress(0);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userText = input;
    setInput('');
    
    // Add user message
    setMessages(prev => [...prev, {
      sender: 'user',
      text: userText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }]);

    // Show loading state
    const tempAiId = Date.now();
    setMessages(prev => [...prev, {
      id: tempAiId,
      sender: 'ai',
      text: '...',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }]);

    // Get response from OfflineAI (which executes strict safety check internally)
    const response = await offlineAI.chat(userText, disasterContext, locale);

    // Update AI response
    setMessages(prev => prev.map(m => m.id === tempAiId ? { ...m, text: response } : m));
  };

  const speak = (text) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      
      // Attempt to pick matching language voice
      const voices = window.speechSynthesis.getVoices();
      const matchedVoice = voices.find(v => v.lang.startsWith(locale));
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  };

  return (
    <div className="chat-panel">
      {/* Header */}
      <div className="panel-row between" style={{ padding: '12px 0', borderBottom: '1px solid var(--color-border)' }}>
        <div className="panel-row">
          <Brain size={20} style={{ color: 'var(--color-primary)' }} />
          <div>
            <h2 className="section-title" style={{ textTransform: 'none', letterSpacing: 'normal', fontSize: '0.95rem' }}>{t('ai_assistant')}</h2>
            <div className="panel-row" style={{ gap: '6px', marginTop: '2px' }}>
              <span
                className="status-dot"
                style={{
                  width: '8px',
                  height: '8px',
                  background: isModelDownloaded ? 'var(--color-success)' : 'var(--color-warning)',
                  animation: 'pulse-dot 2s infinite',
                }}
              />
              <span className="hint-text">
                {isModelDownloaded ? 'Layer 2: Local LLM Active' : 'Layer 1: Offline KB Active'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Offline AI Download / Management Card */}
      <div className="chat-notice" style={{ margin: '10px 0' }}>
        {isLowMem ? (
          <div className="panel-row" style={{ gap: '8px', color: 'var(--color-warning)' }}>
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
            <p>Low RAM detected (&lt;2GB). Using lightweight Local KB rules automatically for fast performance.</p>
          </div>
        ) : !isModelDownloaded ? (
          <div className="panel-stack" style={{ gap: '8px' }}>
            <div className="panel-row between">
              <div className="panel-row" style={{ gap: '6px' }}>
                <Cpu size={14} style={{ color: 'var(--color-primary)' }} />
                <span style={{ fontSize: '0.75rem' }}>On-Device Large Language Model (Phi/TinyLlama)</span>
              </div>
              <span className="pill">~700MB download</span>
            </div>
            
            {isDownloading ? (
              <div className="panel-stack" style={{ gap: '4px' }}>
                <div className="progress-label">
                  <span>Downloading Model…</span>
                  <span>{downloadProgress}%</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${downloadProgress}%` }} />
                </div>
              </div>
            ) : (
              <button
                onClick={handleDownload}
                className="btn btn-primary btn-sm btn-full"
              >
                <Download size={14} />
                <span>Download Offline AI for Local Inference</span>
              </button>
            )}
          </div>
        ) : (
          <div className="panel-row between">
            <div className="panel-row" style={{ gap: '6px' }}>
              <span className="badge badge-resolved">Ready Offline</span>
              <span className="hint-text">Offline LLM is installed locally.</span>
            </div>
            <button onClick={handleDelete} className="btn btn-sm" style={{ padding: '4px', color: 'var(--color-text-muted)' }} title="Delete Model">
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Disaster Context Selector */}
      <div className="panel-row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--color-border)', marginBottom: '8px' }}>
        <span className="hint-text">Active Disaster Context:</span>
        <select
          value={disasterContext}
          onChange={(e) => setDisasterContext(e.target.value)}
          className="form-input"
          style={{ width: 'auto', padding: '4px 28px 4px 8px', fontSize: '0.78rem' }}
        >
          <option value="">General / None</option>
          <option value="flood">Flood</option>
          <option value="earthquake">Earthquake</option>
          <option value="cyclone">Cyclone</option>
          <option value="fire">Fire</option>
          <option value="landslide">Landslide</option>
          <option value="heatwave">Heatwave</option>
          <option value="tsunami">Tsunami</option>
          <option value="chemical">Chemical Leak</option>
          <option value="stampede">Stampede</option>
        </select>
      </div>

      {/* Messages */}
      <div className="chat-messages">
        {messages.map((m, idx) => (
          <div key={idx} className={`chat-bubble ${m.sender}`}>
            <div style={{ whiteSpace: 'pre-line', lineHeight: '1.55' }}>{m.text}</div>
            
            <span className="chat-meta">
              {m.time}
              {m.sender === 'ai' && m.text !== '...' && m.text !== t('ai_disclaimer') && (
                <button
                  onClick={() => speak(m.text)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: '0 0 0 6px', verticalAlign: 'middle' }}
                  title="Read Aloud"
                >
                  <Volume2 size={12} />
                </button>
              )}
            </span>
          </div>
        ))}
      </div>

      {/* Footer Form */}
      <form onSubmit={handleSend} className="chat-composer">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask first-aid or prep instructions…"
          className="form-input"
        />
        <button
          type="submit"
          disabled={!input.trim()}
          className="btn btn-primary"
          style={{ padding: '10px 14px', flexShrink: 0 }}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
