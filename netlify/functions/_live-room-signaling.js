const express = require('express');
const crypto = require('crypto');
const supabase = require('./_supabase');

function createLiveRoomRouter({ verifyUserToken, verifyAdminToken }) {
  const router = express.Router();
  // Map<roomSlug, { peers: Map<peerId, { res, email, name, role, handRaised, micOn, camOn, joinedAt }>, chat: Array }>
  const rooms = new Map();

  function normalizeSlug(raw) {
    return String(raw || '').toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 64);
  }

  function getRoom(slug) {
    if (!rooms.has(slug)) {
      rooms.set(slug, { peers: new Map(), chat: [] });
    }
    return rooms.get(slug);
  }

  function extractActor(req) {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const tok = bearer || queryToken;
    if (!tok) return null;

    if (verifyAdminToken) {
      const adm = verifyAdminToken(tok);
      if (adm) {
        return {
          email: String(adm.email || 'catalina@cataarango.com').toLowerCase(),
          name: adm.name || 'Cata Arango (Anfitriona)',
          role: 'host',
          isAdmin: true
        };
      }
    }
    if (verifyUserToken) {
      const usr = verifyUserToken(tok);
      if (usr && usr.email) {
        return {
          email: String(usr.email).toLowerCase(),
          name: usr.name || usr.email.split('@')[0],
          role: 'student',
          isAdmin: false
        };
      }
    }
    return null;
  }

  async function hasRoomAccess(slug, actor) {
    if (!actor) return false;
    if (actor.isAdmin) return true;
    try {
      const sessions = await supabase.listLiveSessions();
      const sess = (Array.isArray(sessions) ? sessions : []).find(s => String(s.room_slug || '').toLowerCase() === slug);
      if (!sess) return true; // sala ad-hoc autenticada
      if (sess.service_scope === 'free') return true;
      if (sess.service_scope === 'personal') {
        return String(sess.target_user_email || '').trim().toLowerCase() === actor.email;
      }
      const profile = await supabase.getHolisticProfile(actor.email);
      const active = profile?.entitlements?.activeServices || [];
      return active.includes(sess.service_scope);
    } catch (_) {
      return false;
    }
  }

  function serializePeers(room) {
    const list = [];
    for (const [peerId, p] of room.peers.entries()) {
      list.push({
        peerId,
        name: p.name,
        role: p.role,
        handRaised: !!p.handRaised,
        micOn: p.micOn !== false,
        camOn: p.camOn !== false,
        joinedAt: p.joinedAt
      });
    }
    return list;
  }

  function sendSse(res, event, data) {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch (_) {}
  }

  function broadcast(room, event, data, excludePeerId = null) {
    for (const [pid, peer] of room.peers.entries()) {
      if (excludePeerId && pid === excludePeerId) continue;
      sendSse(peer.res, event, data);
    }
  }

  // Status endpoint (authenticated)
  router.get('/live-room/:roomSlug/status', (req, res) => {
    const actor = extractActor(req);
    if (!actor) return res.status(401).json({ error: 'No autenticado' });
    const slug = normalizeSlug(req.params.roomSlug);
    if (!slug) return res.status(400).json({ error: 'Sala inválida' });
    const room = rooms.get(slug);
    const peers = room ? serializePeers(room) : [];
    res.json({
      ok: true,
      roomSlug: slug,
      isLive: peers.some((p) => p.role === 'host') || peers.length > 0,
      peerCount: peers.length,
      peers
    });
  });

  // SSE stream endpoint
  router.get('/live-room/:roomSlug/events', async (req, res) => {
    const actor = extractActor(req);
    if (!actor) return res.status(401).json({ error: 'No autenticado' });
    const slug = normalizeSlug(req.params.roomSlug);
    if (!slug) return res.status(400).json({ error: 'Sala inválida' });
    if (!(await hasRoomAccess(slug, actor))) {
      return res.status(403).json({ error: 'Esta sala pertenece a otro nivel o alumna.' });
    }

    const room = getRoom(slug);
    let peerId = (typeof req.query.peerId === 'string' && /^[a-zA-Z0-9_-]{8,48}$/.test(req.query.peerId))
      ? req.query.peerId
      : crypto.randomUUID().replace(/-/g, '').slice(0, 16);

    res.setHeader('x-no-compression', '1');
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    // Solo desconectar stream previo si pertenece al mismo actor (no permitir expulsar peers ajenos)
    if (room.peers.has(peerId)) {
      const prev = room.peers.get(peerId);
      if (prev.email === actor.email) {
        try { prev.res.end(); } catch (_) {}
        room.peers.delete(peerId);
      } else {
        peerId = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      }
    }

    const peerRecord = {
      res,
      email: actor.email,
      name: String(actor.name || 'Participante').slice(0, 80),
      role: actor.role,
      handRaised: false,
      micOn: true,
      camOn: true,
      joinedAt: new Date().toISOString()
    };
    room.peers.set(peerId, peerRecord);

    sendSse(res, 'welcome', {
      peerId,
      role: actor.role,
      name: peerRecord.name,
      roomSlug: slug,
      peers: serializePeers(room),
      chatHistory: room.chat.slice(-50)
    });

    broadcast(room, 'peer-joined', {
      peer: {
        peerId,
        name: peerRecord.name,
        role: peerRecord.role,
        handRaised: false,
        micOn: true,
        camOn: true,
        joinedAt: peerRecord.joinedAt
      },
      peers: serializePeers(room)
    }, peerId);

    const heartbeat = setInterval(() => {
      try { res.write(': keepalive\n\n'); } catch (_) {}
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      const existing = room.peers.get(peerId);
      if (existing && existing.res === res) {
        room.peers.delete(peerId);
        broadcast(room, 'peer-left', { peerId, peers: serializePeers(room) });
        if (room.peers.size === 0 && room.chat.length === 0) {
          rooms.delete(slug);
        }
      }
    });
  });

  // Relay WebRTC SDP / ICE / media state
  router.post('/live-room/:roomSlug/signal', (req, res) => {
    const actor = extractActor(req);
    if (!actor) return res.status(401).json({ error: 'No autenticado' });
    const slug = normalizeSlug(req.params.roomSlug);
    const room = rooms.get(slug);
    if (!room) return res.status(404).json({ error: 'Sala no activa' });

    const { fromPeerId, targetPeerId, type, payload } = req.body || {};
    if (!fromPeerId || !room.peers.has(fromPeerId)) {
      return res.status(403).json({ error: 'Peer emisor no conectado a la sala' });
    }
    const sender = room.peers.get(fromPeerId);
    if (sender.email !== actor.email) {
      return res.status(403).json({ error: 'Peer emisor no coincide con la sesión' });
    }

    if (type === 'media-state' && payload && typeof payload === 'object') {
      if (typeof payload.micOn === 'boolean') sender.micOn = payload.micOn;
      if (typeof payload.camOn === 'boolean') sender.camOn = payload.camOn;
      broadcast(room, 'peer-updated', {
        peerId: fromPeerId,
        micOn: sender.micOn,
        camOn: sender.camOn,
        handRaised: sender.handRaised,
        peers: serializePeers(room)
      }, fromPeerId);
      return res.json({ ok: true });
    }

    if (!targetPeerId || !room.peers.has(targetPeerId)) {
      return res.status(404).json({ error: 'Peer destino desconectado' });
    }
    const target = room.peers.get(targetPeerId);
    sendSse(target.res, 'signal', {
      fromPeerId,
      fromName: sender.name,
      fromRole: sender.role,
      type: String(type || '').slice(0, 40),
      payload
    });
    res.json({ ok: true });
  });

  // In-room chat
  router.post('/live-room/:roomSlug/chat', (req, res) => {
    const actor = extractActor(req);
    if (!actor) return res.status(401).json({ error: 'No autenticado' });
    const slug = normalizeSlug(req.params.roomSlug);
    const room = getRoom(slug);
    const text = String((req.body && req.body.text) || '').trim().slice(0, 600);
    if (!text) return res.status(400).json({ error: 'Mensaje vacío' });

    const msg = {
      id: crypto.randomUUID().slice(0, 12),
      name: String(actor.name || 'Participante').slice(0, 80),
      role: actor.role,
      text,
      createdAt: new Date().toISOString()
    };
    room.chat.push(msg);
    if (room.chat.length > 80) room.chat = room.chat.slice(-80);
    broadcast(room, 'chat', msg);
    res.json({ ok: true, message: msg });
  });

  // Hand raise toggle
  router.post('/live-room/:roomSlug/hand', (req, res) => {
    const actor = extractActor(req);
    if (!actor) return res.status(401).json({ error: 'No autenticado' });
    const slug = normalizeSlug(req.params.roomSlug);
    const room = rooms.get(slug);
    if (!room) return res.status(404).json({ error: 'Sala no activa' });

    const { peerId, raised } = req.body || {};
    const peer = room.peers.get(peerId);
    if (!peer || peer.email !== actor.email) {
      return res.status(403).json({ error: 'Peer inválido' });
    }
    peer.handRaised = Boolean(raised);
    broadcast(room, 'peer-updated', {
      peerId,
      handRaised: peer.handRaised,
      micOn: peer.micOn,
      camOn: peer.camOn,
      peers: serializePeers(room)
    });
    res.json({ ok: true, handRaised: peer.handRaised });
  });

  return router;
}

module.exports = { createLiveRoomRouter };
