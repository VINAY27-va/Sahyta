/**
 * SAHYTA — Inter-Org Communication & Resource Transfers API (Phase 5)
 *
 * GET   /api/org-conversations (Level 2/1 only)
 * POST  /api/org-conversations (start conv between two orgs)
 * GET   /api/org-conversations/:id/messages
 * POST  /api/org-conversations/:id/messages
 * GET   /api/org-conversations/stream (SSE stream)
 *
 * POST  /api/resource-transfers
 * PATCH /api/resource-transfers/:id/approve
 * PATCH /api/resource-transfers/:id/reject
 */

import { success, error, generateId } from '../utils/response.js';
import { authenticate, requireLevel } from '../middleware/auth.js';

export async function handleCommunications(request, env, pathname) {
  const method = request.method;
  const url = new URL(request.url);

  // ── GET /api/org-conversations/stream (SSE Endpoint) ──────────────────
  if (pathname === '/api/org-conversations/stream' && method === 'GET') {
    const { user, response: authErr } = await authenticate(request, env);
    if (authErr) return authErr;
    const levelErr = requireLevel(user, 2);
    if (levelErr) return levelErr;

    const orgId = user.organization_id;
    if (!orgId) return error('User must belong to an organization.', 403);

    // Read Last-Event-ID if exists (can be header or query parameter)
    const lastEventId = request.headers.get('Last-Event-ID') || url.searchParams.get('last_id') || '';

    // Create a TransformStream to send SSE events
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();

    let lastChecked = lastEventId || new Date().toISOString();
    let isClosed = false;

    // Send a start/heartbeat event
    const sendSSE = async (event, data, id = '') => {
      try {
        let msg = '';
        if (event) msg += `event: ${event}\n`;
        if (id) msg += `id: ${id}\n`;
        msg += `data: ${JSON.stringify(data)}\n\n`;
        await writer.write(encoder.encode(msg));
      } catch {
        isClosed = true;
      }
    };

    // Start background polling loop
    (async () => {
      await sendSSE('connected', { status: 'ok', org_id: orgId }, lastChecked);

      while (!isClosed) {
        try {
          // Query org_messages in conversations where the user's org is participant (org_a or org_b)
          // and messages created_at > lastChecked
          const query = `
            SELECT m.*, u.name as sender_name, o.org_name as sender_org_name
            FROM org_messages m
            JOIN org_conversations c ON m.conv_id = c.conv_id
            JOIN users u ON m.sender_user_id = u.user_id
            JOIN organizations o ON m.sender_org_id = o.org_id
            WHERE (c.org_a_id = ? OR c.org_b_id = ?)
              AND m.created_at > ?
            ORDER BY m.created_at ASC
          `;
          const { results } = await env.DB.prepare(query).bind(orgId, orgId, lastChecked).all();

          if (results && results.length > 0) {
            for (const msg of results) {
              await sendSSE('message', msg, msg.message_id);
              lastChecked = msg.created_at;
            }
          } else {
            // Heartbeat to keep connection alive
            await sendSSE('heartbeat', { time: new Date().toISOString() });
          }
        } catch (err) {
          console.error('SSE polling error:', err);
        }

        // Wait 2 seconds before checking again
        await new Promise(r => setTimeout(r, 2000));
      }

      try {
        await writer.close();
      } catch {}
    })();

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': env.CORS_ORIGIN || '*',
      },
    });
  }

  // Authenticate other routes
  const { user, response: authErr } = await authenticate(request, env);
  if (authErr) return authErr;
  const levelErr = requireLevel(user, 2);
  if (levelErr) return levelErr;

  const orgId = user.organization_id;
  if (!orgId) return error('User must belong to an organization to access communication panel.', 403);

  // ── POST /api/resource-transfers ─────────────────────────────────────
  if (pathname === '/api/resource-transfers' && method === 'POST') {
    const { providing_org_id, resource_type, quantity, reason } = await request.json();
    if (!providing_org_id || !resource_type || !quantity) {
      return error('providing_org_id, resource_type, and quantity are required.', 400);
    }
    const transferId = generateId();
    await env.DB.prepare(`
      INSERT INTO resource_transfer_requests (transfer_id, requesting_org_id, providing_org_id, resource_type, quantity, reason, status)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING')
    `).bind(transferId, orgId, providing_org_id, resource_type, quantity, reason || null).run();

    return success({ transfer_id: transferId, status: 'PENDING' }, 201);
  }

  // ── PATCH /api/resource-transfers/:id/approve ────────────────────────
  const transferApprove = pathname.match(/^\/api\/resource-transfers\/([^/]+)\/approve$/);
  if (transferApprove && method === 'PATCH') {
    const id = transferApprove[1];
    const transfer = await env.DB.prepare('SELECT * FROM resource_transfer_requests WHERE transfer_id = ?').bind(id).first();
    if (!transfer) return error('Transfer request not found.', 404);
    if (transfer.providing_org_id !== orgId) return error('Only the providing organization can approve this request.', 403);
    if (transfer.status !== 'PENDING') return error(`Cannot approve request in ${transfer.status} status.`, 400);

    const now = new Date().toISOString();
    await env.DB.prepare(`
      UPDATE resource_transfer_requests
      SET status = 'APPROVED', approved_by = ?, resolved_at = ?
      WHERE transfer_id = ?
    `).bind(user.user_id, now, id).run();

    return success({ transfer_id: id, status: 'APPROVED' });
  }

  // ── PATCH /api/resource-transfers/:id/reject ─────────────────────────
  const transferReject = pathname.match(/^\/api\/resource-transfers\/([^/]+)\/reject$/);
  if (transferReject && method === 'PATCH') {
    const id = transferReject[1];
    const transfer = await env.DB.prepare('SELECT * FROM resource_transfer_requests WHERE transfer_id = ?').bind(id).first();
    if (!transfer) return error('Transfer request not found.', 404);
    if (transfer.providing_org_id !== orgId) return error('Only the providing organization can reject this request.', 403);
    if (transfer.status !== 'PENDING') return error(`Cannot reject request in ${transfer.status} status.`, 400);

    const now = new Date().toISOString();
    await env.DB.prepare(`
      UPDATE resource_transfer_requests
      SET status = 'REJECTED', resolved_at = ?
      WHERE transfer_id = ?
    `).bind(now, id).run();

    return success({ transfer_id: id, status: 'REJECTED' });
  }

  // ── GET /api/resource-transfers (list all relating to my org) ─────────
  if (pathname === '/api/resource-transfers' && method === 'GET') {
    const { results } = await env.DB.prepare(`
      SELECT r.*,
             req.org_name as requesting_org_name,
             prov.org_name as providing_org_name
      FROM resource_transfer_requests r
      JOIN organizations req ON r.requesting_org_id = req.org_id
      JOIN organizations prov ON r.providing_org_id = prov.org_id
      WHERE r.requesting_org_id = ? OR r.providing_org_id = ?
      ORDER BY r.created_at DESC
    `).bind(orgId, orgId).all();
    return success(results || []);
  }

  // ── GET/POST /api/org-conversations/:id/messages ─────────────────────
  const messagesMatch = pathname.match(/^\/api\/org-conversations\/([^/]+)\/messages$/);
  if (messagesMatch) {
    const convId = messagesMatch[1];
    const conv = await env.DB.prepare('SELECT * FROM org_conversations WHERE conv_id = ?').bind(convId).first();
    if (!conv) return error('Conversation not found.', 404);
    if (conv.org_a_id !== orgId && conv.org_b_id !== orgId) {
      return error('Access denied to this conversation.', 403);
    }

    if (method === 'GET') {
      const { results } = await env.DB.prepare(`
        SELECT m.*, u.name as sender_name, o.org_name as sender_org_name
        FROM org_messages m
        JOIN users u ON m.sender_user_id = u.user_id
        JOIN organizations o ON m.sender_org_id = o.org_id
        WHERE m.conv_id = ?
        ORDER BY m.created_at ASC
      `).bind(convId).all();
      return success(results || []);
    }

    if (method === 'POST') {
      const { message, attachments = [] } = await request.json();
      if (!message) return error('message is required.', 400);

      const messageId = generateId();
      const now = new Date().toISOString();

      await env.DB.prepare(`
        INSERT INTO org_messages (message_id, conv_id, sender_user_id, sender_org_id, message, attachments, read_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(messageId, convId, user.user_id, orgId, message, JSON.stringify(attachments), JSON.stringify([user.user_id]), now).run();

      await env.DB.prepare('UPDATE org_conversations SET last_message_at = ? WHERE conv_id = ?').bind(now, convId).run();

      return success({ message_id: messageId, created_at: now });
    }
  }

  // ── GET/POST /api/org-conversations ──────────────────────────────────
  if (pathname === '/api/org-conversations') {
    if (method === 'GET') {
      const { results } = await env.DB.prepare(`
        SELECT c.*,
               oa.org_name as org_a_name,
               ob.org_name as org_b_name
        FROM org_conversations c
        JOIN organizations oa ON c.org_a_id = oa.org_id
        JOIN organizations ob ON c.org_b_id = ob.org_id
        WHERE c.org_a_id = ? OR c.org_b_id = ?
        ORDER BY c.last_message_at DESC
      `).bind(orgId, orgId).all();
      return success(results || []);
    }

    if (method === 'POST') {
      const { peer_org_id, disaster_id } = await request.json();
      if (!peer_org_id) return error('peer_org_id is required.', 400);
      if (peer_org_id === orgId) return error('Cannot start conversation with yourself.', 400);

      // Check if conversation already exists
      const existing = await env.DB.prepare(`
        SELECT conv_id FROM org_conversations
        WHERE (org_a_id = ? AND org_b_id = ?) OR (org_a_id = ? AND org_b_id = ?)
      `).bind(orgId, peer_org_id, peer_org_id, orgId).first();

      if (existing) {
        return success({ conv_id: existing.conv_id, existing: true });
      }

      const convId = generateId();
      await env.DB.prepare(`
        INSERT INTO org_conversations (conv_id, org_a_id, org_b_id, disaster_id)
        VALUES (?, ?, ?, ?)
      `).bind(convId, orgId, peer_org_id, disaster_id || null).run();

      return success({ conv_id: convId, created: true }, 201);
    }
  }

  return error('Endpoint not found.', 404);
}
