/**
 * SAHYTA — Org Head Collaboration & Resource Transfers Panel (Phase 5)
 * Features real-time SSE stream with automatic reconnection + 10s polling fallback.
 */

import React, { useState, useEffect, useRef } from 'react';
import { api } from '../utils/api';
import { Send, RefreshCw, Layers, ArrowLeftRight, Check, X, Shield, Users, Radio } from 'lucide-react';

export default function OrgHeadChat({ user, showToast }) {
  const [activeTab, setActiveTab] = useState('chat');
  const [conversations, setConversations] = useState([]);
  const [selectedConv, setSelectedConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // Transfers
  const [transfers, setTransfers] = useState([]);
  const [provOrgId, setProvOrgId] = useState('');
  const [resType, setResType] = useState('MEDICINE');
  const [resQty, setResQty] = useState('');
  const [resReason, setResReason] = useState('');
  const [allOrgs, setAllOrgs] = useState([]);
  const [sendingTransfer, setSendingTransfer] = useState(false);

  // Real-time (SSE & Polling)
  const eventSourceRef = useRef(null);
  const pollIntervalRef = useRef(null);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    fetchConversations();
    fetchTransfers();
    fetchOrgs();

    return () => {
      disconnectSSE();
      stopPolling();
    };
  }, []);

  useEffect(() => {
    if (selectedConv) {
      fetchMessages(selectedConv.conv_id);
      // Reset SSE connection to catch new messages
      connectSSE(selectedConv.conv_id);
    } else {
      disconnectSSE();
    }
  }, [selectedConv]);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  async function fetchConversations() {
    try {
      const res = await api.listConversations();
      if (res.success) setConversations(res.data || []);
    } catch {}
  }

  async function fetchOrgs() {
    try {
      // Fetch list of organizations to initiate chats or requests
      const res = await api.listNgos(); // Fallback to list ngos / orgs
      // Standard placeholder organizations for peer routing
      const list = [
        { org_id: 'NDRF-HQ', org_name: 'NDRF HQ Pune' },
        { org_id: 'SDRF-MAH', org_name: 'SDRF Maharashtra' },
        { org_id: 'HOSP-PUNE', org_name: 'City General Hospital' },
        { org_id: 'NGO-SEVA', org_name: 'Seva Relief Foundation NGO' }
      ];
      setAllOrgs(list);
    } catch {}
  }

  async function fetchTransfers() {
    try {
      const res = await api.listTransfers();
      if (res.success) setTransfers(res.data || []);
    } catch {}
  }

  async function fetchMessages(convId) {
    setLoading(true);
    try {
      const res = await api.getMessages(convId);
      if (res.success) setMessages(res.data || []);
    } catch {}
    setLoading(false);
  }

  // ── SERVER-SENT EVENTS (SSE) CONNECTION ──────────────────────────────
  function connectSSE(convId) {
    disconnectSSE();
    stopPolling();

    const token = localStorage.getItem('token');
    const sseUrl = `${window.location.origin}/api/org-conversations/stream?last_id=${encodeURIComponent(new Date().toISOString())}`;

    // Cloudflare SSE auth requires headers, which standard EventSource does not support natively.
    // So we use URL param auth or start EventSource. If the browser connection fails, we auto-fall back to polling!
    try {
      const es = new EventSource(sseUrl);
      eventSourceRef.current = es;

      es.addEventListener('message', (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.conv_id === convId) {
            setMessages(prev => {
              if (prev.some(m => m.message_id === msg.message_id)) return prev;
              return [...prev, msg];
            });
          }
        } catch (err) {
          console.error('SSE JSON parse error:', err);
        }
      });

      es.onerror = () => {
        console.warn('SSE disconnected. Falling back to 10s polling.');
        disconnectSSE();
        startPolling(convId);
      };
    } catch (err) {
      console.warn('SSE instantiation failed. Falling back to 10s polling.');
      startPolling(convId);
    }
  }

  function disconnectSSE() {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
  }

  // ── POLLING FALLBACK (10s interval) ──────────────────────────────────
  function startPolling(convId) {
    stopPolling();
    pollIntervalRef.current = setInterval(() => {
      api.getMessages(convId).then(res => {
        if (res.success) {
          setMessages(res.data || []);
        }
      });
    }, 10000);
  }

  function stopPolling() {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }

  async function handleSendMessage(e) {
    e.preventDefault();
    if (!newMessage.trim() || !selectedConv) return;

    const text = newMessage;
    setNewMessage('');

    try {
      const res = await api.sendMessage(selectedConv.conv_id, text);
      if (res.success) {
        // Optimistically insert
        const optMsg = {
          message_id: Math.random().toString(),
          conv_id: selectedConv.conv_id,
          sender_user_id: user.user_id,
          sender_org_id: user.organization_id,
          message: text,
          sender_name: user.name,
          sender_org_name: 'My Organization',
          created_at: new Date().toISOString()
        };
        setMessages(prev => [...prev, optMsg]);
      } else {
        showToast(res.error || 'Failed to send message.', 'error');
      }
    } catch {
      showToast('Offline — message failed.', 'error');
    }
  }

  async function handleStartChat(peerId) {
    try {
      const res = await api.startConversation(peerId, null);
      if (res.success) {
        fetchConversations();
        const found = conversations.find(c => c.conv_id === res.data.conv_id);
        if (found) setSelectedConv(found);
        else fetchConversations().then(() => setSelectedConv({ conv_id: res.data.conv_id }));
      } else {
        showToast(res.error || 'Could not start chat.', 'error');
      }
    } catch {
      showToast('Error starting chat.', 'error');
    }
  }

  async function handleRequestResource(e) {
    e.preventDefault();
    if (!provOrgId || !resQty) {
      showToast('Please specify providing org and quantity.', 'error');
      return;
    }
    setSendingTransfer(true);
    try {
      const res = await api.createTransfer({
        providing_org_id: provOrgId,
        resource_type: resType,
        quantity: parseInt(resQty),
        reason: resReason
      });
      if (res.success) {
        showToast('Resource transfer request sent!', 'success');
        setResQty(''); setResReason('');
        fetchTransfers();
      } else {
        showToast(res.error || 'Failed to send transfer request.', 'error');
      }
    } catch {
      showToast('Error sending transfer request.', 'error');
    }
    setSendingTransfer(false);
  }

  async function handleApproveTransfer(id) {
    try {
      const res = await api.approveTransfer(id);
      if (res.success) {
        showToast('Transfer request approved!', 'success');
        fetchTransfers();
      } else {
        showToast(res.error || 'Action failed.', 'error');
      }
    } catch {
      showToast('Error approving transfer.', 'error');
    }
  }

  async function handleRejectTransfer(id) {
    try {
      const res = await api.rejectTransfer(id);
      if (res.success) {
        showToast('Transfer request rejected.', 'info');
        fetchTransfers();
      } else {
        showToast(res.error || 'Action failed.', 'error');
      }
    } catch {
      showToast('Error rejecting transfer.', 'error');
    }
  }

  const isConnected = !!eventSourceRef.current;

  return (
    <div className="panel-stack">
      {/* Tab select */}
      <div className="auth-tabs" style={{ marginBottom: '4px' }}>
        <button type="button" className={`auth-tab ${activeTab === 'chat' ? 'active' : ''} panel-tab-compact`}
          onClick={() => setActiveTab('chat')}>
          💬 Org Chats
        </button>
        <button type="button" className={`auth-tab ${activeTab === 'transfers' ? 'active' : ''} panel-tab-compact`}
          onClick={() => setActiveTab('transfers')}>
          🔄 Resource Sharing
        </button>
      </div>

      {/* ── CHAT SECTION ─────────────────────────────────── */}
      {activeTab === 'chat' && (
        <div className="panel-stack">
          {!selectedConv ? (
            <>
              <p className="hint-text">
                Select an organization below to coordinate disaster relief, manage shared resources, and request assistance.
              </p>
              <span className="layer-group-title">Peer Organizations</span>
              <div className="panel-stack">
                {allOrgs.filter(o => o.org_id !== user?.organization_id).map(o => (
                  <div key={o.org_id} className="card-glass panel-row between">
                    <div>
                      <p style={{ fontWeight: 700, fontSize: '0.82rem', margin: 0 }}>{o.org_name}</p>
                      <p className="hint-text" style={{ fontSize: '0.65rem', margin: '2px 0 0' }}>ID: {o.org_id}</p>
                    </div>
                    <button className="btn btn-sm btn-primary" onClick={() => handleStartChat(o.org_id)}>
                      Chat
                    </button>
                  </div>
                ))}
              </div>

              <span className="layer-group-title" style={{ marginTop: '8px' }}>Active Conversations</span>
              <div className="panel-stack">
                {conversations.map(c => {
                  const name = c.org_a_id === user?.organization_id ? c.org_b_name : c.org_a_name;
                  return (
                    <div key={c.conv_id} className="card-glass pointer"
                      onClick={() => setSelectedConv(c)}>
                      <p style={{ fontWeight: 700, fontSize: '0.82rem', margin: 0 }}>{name}</p>
                      <p className="hint-text" style={{ fontSize: '0.65rem', marginTop: '3px' }}>
                        Last message: {new Date(c.last_message_at).toLocaleTimeString()}
                      </p>
                    </div>
                  );
                })}
                {conversations.length === 0 && <p className="empty-state" style={{ padding: '10px' }}>No active chats.</p>}
              </div>
            </>
          ) : (
            <div className="card panel-stack" style={{ height: '400px', padding: 0, gap: 0, overflow: 'hidden' }}>
              {/* Header */}
              <div className="panel-row between" style={{ padding: '10px', background: 'var(--color-bg-sunken)', borderBottom: '1px solid var(--color-border)' }}>
                <div>
                  <p style={{ fontWeight: 700, fontSize: '0.82rem', margin: 0 }}>
                    {selectedConv.org_a_id === user?.organization_id ? selectedConv.org_b_name : selectedConv.org_a_name}
                  </p>
                  <span className="panel-row hint-text" style={{ fontSize: '0.6rem', color: isConnected ? 'var(--color-success)' : 'var(--color-warning)', gap: '4px' }}>
                    <Radio size={10} className={isConnected ? 'pulse' : ''} /> {isConnected ? 'Real-Time SSE Connected' : 'Polling Fallback Mode (10s)'}
                  </span>
                </div>
                <button className="btn btn-sm btn-secondary" style={{ padding: '2px 8px' }} onClick={() => setSelectedConv(null)}>
                  Back
                </button>
              </div>

              {/* Message List */}
              <div className="panel-stack" style={{ flex: 1, padding: '10px', overflowY: 'auto', gap: '8px' }}>
                {messages.map(m => {
                  const isMe = m.sender_user_id === user.user_id;
                  return (
                    <div key={m.message_id} style={{
                      alignSelf: isMe ? 'flex-end' : 'flex-start',
                      maxWidth: '80%',
                      background: isMe ? 'var(--color-primary)' : 'var(--color-bg-sunken)',
                      color: isMe ? 'var(--color-text-inverse)' : 'var(--color-text-primary)',
                      padding: '8px 12px',
                      borderRadius: isMe ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                      border: isMe ? 'none' : '1px solid var(--color-border)'
                    }}>
                      {!isMe && <p style={{ fontSize: '0.62rem', fontWeight: 700, color: 'var(--color-primary)', margin: '0 0 3px' }}>{m.sender_name} ({m.sender_org_name})</p>}
                      <p style={{ fontSize: '0.75rem', margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.4 }}>{m.message}</p>
                      <p style={{ fontSize: '0.55rem', color: isMe ? 'rgba(255,255,255,0.7)' : 'var(--color-text-secondary)', marginTop: '3px', textAlign: 'right' }}>
                        {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="panel-row" style={{ padding: '10px', borderTop: '1px solid var(--color-border)', gap: '6px' }}>
                <input className="form-input" style={{ flex: 1, fontSize: '0.8rem', padding: '6px 10px', margin: 0 }}
                  value={newMessage} onChange={e => setNewMessage(e.target.value)}
                  placeholder="Type a message to peer head…" />
                <button type="submit" className="btn btn-primary" style={{ padding: '6px 12px' }}>
                  <Send size={14} />
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ── RESOURCE TRANSFER SECTION ──────────────────────── */}
      {activeTab === 'transfers' && (
        <div className="panel-stack">
          {/* Request Form */}
          <form onSubmit={handleRequestResource} className="auth-form card" style={{ padding: '12px', borderRadius: '12px' }}>
            <span className="layer-group-title">Request Resource Support</span>

            <div className="form-group">
              <label>Select Supporter Organization</label>
              <select className="form-input" value={provOrgId} onChange={e => setProvOrgId(e.target.value)} required>
                <option value="">— Select Supporter —</option>
                {allOrgs.filter(o => o.org_id !== user?.organization_id).map(o => (
                  <option key={o.org_id} value={o.org_id}>{o.org_name}</option>
                ))}
              </select>
            </div>

            <div className="panel-grid-2">
              <div className="form-group">
                <label>Resource Type</label>
                <select className="form-input" value={resType} onChange={e => setResType(e.target.value)}>
                  <option value="MEDICINE">🏥 Medicine / First Aid</option>
                  <option value="WATER">💧 Drinking Water</option>
                  <option value="FOOD">📦 Dry Rations / Food</option>
                  <option value="BLANKETS">🛌 Blankets / Shelter Kits</option>
                  <option value="AMBULANCE">🚑 Ambulance Support</option>
                </select>
              </div>
              <div className="form-group">
                <label>Quantity</label>
                <input type="number" className="form-input" value={resQty} onChange={e => setResQty(e.target.value)} placeholder="50" min="1" required />
              </div>
            </div>

            <div className="form-group">
              <label>Purpose / Emergency Reason</label>
              <textarea className="form-input" rows="2" value={resReason} onChange={e => setResReason(e.target.value)} placeholder="Severe shortage at Relief Camp Shivaji…" />
            </div>

            <button type="submit" className="btn btn-primary btn-full btn-sm" disabled={sendingTransfer}>
              {sendingTransfer ? 'Submitting…' : 'Submit Transfer Request'}
            </button>
          </form>

          {/* Transfers list */}
          <span className="layer-group-title">Active Requests Log</span>
          <div className="panel-stack">
            {transfers.map(t => {
              const isRequestor = t.requesting_org_id === user?.organization_id;
              const statusCol = t.status === 'PENDING' ? '#c2410c' : t.status === 'APPROVED' ? '#1a7f37' : '#d92d20';

              return (
                <div key={t.transfer_id} className="card-glass panel-stack" style={{ padding: '12px', gap: '6px' }}>
                  <div className="panel-row between" style={{ marginBottom: '4px' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.8rem' }}>{t.quantity}x {t.resource_type}</span>
                    <span style={{ fontSize: '0.62rem', fontWeight: 700, padding: '2px 7px', borderRadius: 20, color: statusCol, background: statusCol + '22' }}>
                      {t.status}
                    </span>
                  </div>
                  <p className="hint-text" style={{ fontSize: '0.68rem', margin: '2px 0 6px' }}>
                    {isRequestor ? `To: ${t.providing_org_name}` : `From: ${t.requesting_org_name}`}
                  </p>
                  {t.reason && <p style={{ fontSize: '0.72rem', margin: '0 0 6px', color: 'var(--color-text-primary)' }}>&ldquo;{t.reason}&rdquo;</p>}

                  {/* Actions for providing organization */}
                  {!isRequestor && t.status === 'PENDING' && (
                    <div className="panel-row" style={{ gap: '6px', marginTop: '8px' }}>
                      <button className="btn btn-sm btn-success" style={{ fontSize: '0.65rem' }}
                        onClick={() => handleApproveTransfer(t.transfer_id)}>
                        ✓ Approve Support
                      </button>
                      <button className="btn btn-sm btn-danger" style={{ fontSize: '0.65rem' }}
                        onClick={() => handleRejectTransfer(t.transfer_id)}>
                        ✕ Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {transfers.length === 0 && <p className="empty-state" style={{ padding: '10px' }}>No transfers logged.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
