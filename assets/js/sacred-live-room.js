/**
 * Sala Sagrada WebRTC Nativa (100% dentro de la plataforma)
 * Reemplaza por completo iframes externos (meet.ffmuc.net) con conexión directa P2P + SSE.
 */
(function (global) {
  const ICE_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }
    ]
  };

  const STALE_PEER_MS = 20000;
  const HEARTBEAT_INTERVAL_MS = 8000;
  const STALE_CHECK_INTERVAL_MS = 5000;

  function escapeText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeIdentity(val) {
    return String(val || '').trim().toLowerCase();
  }

  function parseJwtPayload(token) {
    try {
      const parts = String(token || '').split('.');
      if (parts.length < 2) return null;
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const json = decodeURIComponent(
        atob(padded)
          .split('')
          .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      return JSON.parse(json);
    } catch (_) {
      return null;
    }
  }

  function formatDuration(totalSeconds) {
    const secs = Math.max(0, Math.floor(totalSeconds || 0));
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function generateClientPeerId() {
    const rand = Math.random().toString(36).slice(2, 10);
    return `p_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  }

  function injectStyles() {
    if (document.getElementById('sacred-live-room-styles')) return;
    const style = document.createElement('style');
    style.id = 'sacred-live-room-styles';
    style.textContent = `
      .slr-shell { position:relative; background:#0F2318; color:#FAF7F1; border-radius:18px; border:1px solid rgba(184,150,74,0.38); overflow:hidden; display:flex; flex-direction:column; gap:0; box-sizing:border-box; width:100%; max-width:100%; }
      .slr-shell *, .slr-shell *::before, .slr-shell *::after { box-sizing:border-box; }
      .slr-topbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:12px 16px; background:rgba(0,0,0,0.28); border-bottom:1px solid rgba(184,150,74,0.22); }
      .slr-title-wrap { display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0; }
      .slr-live-pill { background:#D93838; color:#fff; font-size:11px; font-weight:800; padding:4px 10px; border-radius:999px; letter-spacing:0.8px; text-transform:uppercase; white-space:nowrap; }
      .slr-rec-pill { display:none; align-items:center; gap:6px; background:#B42318; color:#fff; font-size:11px; font-weight:800; padding:4px 10px; border-radius:999px; letter-spacing:0.4px; white-space:nowrap; }
      .slr-rec-pill.visible { display:inline-flex; }
      .slr-rec-dot { width:8px; height:8px; border-radius:50%; background:#FF6B6B; animation:slr-pulse 1.1s infinite; }
      @keyframes slr-pulse { 0%, 100% { opacity:1; transform:scale(1); } 50% { opacity:0.35; transform:scale(0.8); } }
      .slr-banner-stack { display:flex; flex-direction:column; gap:8px; padding:0; }
      .slr-banner-stack:not(:empty) { padding:10px 14px; background:rgba(15,35,24,0.96); border-bottom:1px solid rgba(184,150,74,0.28); }
      .slr-toast-banner { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; background:rgba(184,150,74,0.18); border:1px solid rgba(216,180,103,0.55); border-radius:12px; padding:10px 12px; font-size:13px; color:#FAF7F1; }
      .slr-toast-actions { display:flex; flex-wrap:wrap; gap:8px; }
      .slr-main { display:grid; grid-template-columns:1fr 290px; min-height:420px; }
      .slr-video-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; padding:14px; align-content:start; background:#09170F; min-height:360px; }
      .slr-tile { position:relative; background:#142B1E; border:1px solid rgba(255,255,255,0.12); border-radius:14px; overflow:hidden; aspect-ratio:16/9; display:flex; align-items:center; justify-content:center; }
      .slr-tile.is-host { border-color:#D8B467; box-shadow:0 0 0 1px rgba(216,180,103,0.45); }
      .slr-tile.is-expanded { grid-column:1 / -1; aspect-ratio:auto; min-height:56vh; max-height:76vh; border-color:#DFC48C; z-index:2; }
      .slr-tile video { width:100%; height:100%; object-fit:cover; background:#09170F; transform:none !important; }
      .slr-tile.is-expanded video, .slr-tile.is-screen video { object-fit:contain; }
      .slr-tile[data-peer="local"].slr-mirrored video { transform:scaleX(-1) !important; }
      .slr-tile-label { position:absolute; bottom:8px; left:8px; max-width:calc(100% - 16px); background:rgba(9,23,15,0.82); color:#FAF7F1; font-size:12px; padding:4px 9px; border-radius:8px; display:flex; align-items:center; gap:6px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .slr-tile-tools { position:absolute; top:8px; right:8px; display:flex; gap:6px; z-index:3; }
      .slr-tile-btn { border:1px solid rgba(255,255,255,0.28); background:rgba(9,23,15,0.78); color:#FAF7F1; padding:5px 9px; border-radius:999px; font-size:11px; font-weight:700; cursor:pointer; backdrop-filter:blur(4px); }
      .slr-tile-btn:hover { background:rgba(184,150,74,0.88); color:#15251C; border-color:#DFC48C; }
      .slr-sidebar { background:#132A1D; border-left:1px solid rgba(184,150,74,0.2); display:flex; flex-direction:column; height:430px; }
      .slr-peers-list { padding:10px 14px; border-bottom:1px solid rgba(255,255,255,0.08); max-height:110px; overflow-y:auto; font-size:12px; line-height:1.45; }
      .slr-chat-log { flex:1; overflow-y:auto; padding:12px 14px; display:flex; flex-direction:column; gap:8px; font-size:13px; }
      .slr-chat-msg { background:rgba(255,255,255,0.06); padding:8px 10px; border-radius:10px; word-break:break-word; }
      .slr-chat-form { display:flex; gap:6px; padding:10px; border-top:1px solid rgba(255,255,255,0.08); }
      .slr-chat-form input { flex:1; min-width:0; border-radius:999px; border:1px solid rgba(255,255,255,0.2); background:#0D1E15; color:#fff; padding:8px 12px; font-size:13px; }
      .slr-controls { display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:0.5rem; padding:12px 12px; background:rgba(0,0,0,0.34); border-top:1px solid rgba(184,150,74,0.2); width:100%; max-width:100%; overflow:visible; }
      .slr-btn { border:1px solid rgba(255,255,255,0.22); background:rgba(255,255,255,0.1); color:#fff; padding:9px 14px; border-radius:999px; font-size:13px; font-weight:600; cursor:pointer; line-height:1.2; white-space:nowrap; max-width:100%; }
      .slr-btn:disabled { opacity:0.6; cursor:not-allowed; }
      .slr-btn.off { background:#8A2E2E; border-color:#D95C5C; }
      .slr-btn.active { background:#B8964A; color:#15251C; border-color:#DFC48C; }
      .slr-btn.danger { background:#B42318; border-color:#F04438; }
      @media (max-width: 860px) {
        .slr-main { grid-template-columns:1fr; }
        .slr-sidebar { border-left:none; border-top:1px solid rgba(184,150,74,0.2); height:270px; }
        .slr-video-grid { grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); padding:10px; gap:10px; min-height:260px; }
      }
      @media (max-width: 520px) {
        .slr-topbar { padding:10px 12px; }
        .slr-controls { padding:10px 8px; gap:0.5rem; }
        .slr-btn { padding:8px 11px; font-size:12px; }
        .slr-tile.is-expanded { min-height:44vh; max-height:66vh; }
      }
    `;
    document.head.appendChild(style);
  }

  function mount(containerEl, opts = {}) {
    injectStyles();
    const roomSlug = String(opts.roomSlug || 'sala-sagrada').replace(/[^a-zA-Z0-9_-]/g, '');
    const title = opts.title || 'Sala Sagrada En Vivo';
    const token = opts.token || '';
    const sessionId = opts.sessionId || '';
    const serviceId = opts.serviceId || '';
    const isHost = Boolean(opts.isHost);
    const onClose = typeof opts.onClose === 'function' ? opts.onClose : () => {};
    const onRecordingUploaded = typeof opts.onRecordingUploaded === 'function' ? opts.onRecordingUploaded : () => {};

    const jwtPayload = parseJwtPayload(token) || {};
    let myEmail = normalizeIdentity(opts.userEmail || jwtPayload.email || '');
    let myName = String(opts.userName || jwtPayload.name || (isHost ? 'Cata Arango (Anfitriona)' : '')).trim();
    const stableClientPeerId = generateClientPeerId();

    let localStream = null;
    let screenStream = null;
    let eventSource = null;
    let myPeerId = stableClientPeerId;
    let micOn = true;
    let camOn = true;
    let localMirrored = false;
    let handRaised = false;
    let screenShareApproved = isHost;
    let screenSharePending = false;
    let recorder = null;
    let recorderAudioCtx = null;
    let recordedChunks = [];
    let isRecording = false;
    let recordingStartedAt = 0;
    let recTimer = null;
    let heartbeatTimer = null;
    let staleCheckTimer = null;
    let destroyed = false;

    const pcs = new Map();
    const peerMeta = new Map();
    const peerLastSeen = new Map();

    containerEl.innerHTML = `
      <div class="slr-shell">
        <div class="slr-topbar">
          <div class="slr-title-wrap">
            <span class="slr-live-pill">En Vivo · Web Nativa</span>
            <span class="slr-rec-pill" id="slrRecIndicator"><span class="slr-rec-dot"></span><span id="slrRecTimerText">Grabando 00:00</span></span>
            <strong style="font-size:15px;">${escapeText(title)}</strong>
            <span id="slrStatusText" style="font-size:12px;color:#DFC48C;">Conectando cámara y sala...</span>
          </div>
          <button type="button" class="slr-btn danger" id="slrLeaveTopBtn">${isHost ? 'Finalizar / Salir' : 'Salir de Sala'}</button>
        </div>
        <div class="slr-banner-stack" id="slrBannerStack"></div>
        <div class="slr-main">
          <div class="slr-video-grid" id="slrVideoGrid"></div>
          <div class="slr-sidebar">
            <div class="slr-peers-list" id="slrPeersList">Conectando participantes...</div>
            <div class="slr-chat-log" id="slrChatLog"></div>
            <form class="slr-chat-form" id="slrChatForm">
              <input type="text" id="slrChatInput" placeholder="Escribe en la sala..." maxlength="500" />
              <button type="submit" class="slr-btn active" style="padding:7px 14px;">Enviar</button>
            </form>
          </div>
        </div>
        <div class="slr-controls">
          <button type="button" class="slr-btn" id="slrMicBtn">🎙️ Micrófono</button>
          <button type="button" class="slr-btn" id="slrCamBtn">📷 Cámara</button>
          <button type="button" class="slr-btn" id="slrMirrorBtn" title="Alternar vista espejo solo para ti">🪞 Espejo: No</button>
          <button type="button" class="slr-btn" id="slrScreenBtn">🖥️ Compartir Pantalla</button>
          <button type="button" class="slr-btn" id="slrHandBtn">✋ Levantar Mano</button>
          ${isHost ? `<button type="button" class="slr-btn" id="slrRecordBtn">⏺️ Grabar Sesión</button>` : ''}
          <button type="button" class="slr-btn danger" id="slrLeaveBottomBtn">${isHost ? 'Finalizar / Salir' : 'Salir'}</button>
        </div>
      </div>
    `;

    const gridEl = containerEl.querySelector('#slrVideoGrid');
    const peersEl = containerEl.querySelector('#slrPeersList');
    const chatEl = containerEl.querySelector('#slrChatLog');
    const statusEl = containerEl.querySelector('#slrStatusText');
    const bannerStackEl = containerEl.querySelector('#slrBannerStack');
    const recIndicatorEl = containerEl.querySelector('#slrRecIndicator');
    const recTimerTextEl = containerEl.querySelector('#slrRecTimerText');
    const micBtn = containerEl.querySelector('#slrMicBtn');
    const camBtn = containerEl.querySelector('#slrCamBtn');
    const mirrorBtn = containerEl.querySelector('#slrMirrorBtn');
    const screenBtn = containerEl.querySelector('#slrScreenBtn');
    const handBtn = containerEl.querySelector('#slrHandBtn');
    const recBtn = containerEl.querySelector('#slrRecordBtn');
    const leaveTopBtn = containerEl.querySelector('#slrLeaveTopBtn');
    const leaveBottomBtn = containerEl.querySelector('#slrLeaveBottomBtn');
    const chatForm = containerEl.querySelector('#slrChatForm');
    const chatInput = containerEl.querySelector('#slrChatInput');

    function showToast(message, durationMs = 4500) {
      if (!bannerStackEl || destroyed) return;
      const toast = document.createElement('div');
      toast.className = 'slr-toast-banner';
      toast.innerHTML = `<span>${escapeText(message)}</span>`;
      bannerStackEl.appendChild(toast);
      setTimeout(() => {
        if (toast.parentNode) toast.remove();
      }, durationMs);
    }

    function showScreenShareRequestBanner(requesterPeerId, requesterName) {
      if (!bannerStackEl || destroyed) return;
      const existing = bannerStackEl.querySelector(`[data-req-peer="${requesterPeerId}"]`);
      if (existing) existing.remove();

      const banner = document.createElement('div');
      banner.className = 'slr-toast-banner';
      banner.dataset.reqPeer = requesterPeerId;
      banner.innerHTML = `
        <span>🖥️ <strong>${escapeText(requesterName || 'Participante')}</strong> solicita compartir su pantalla</span>
        <div class="slr-toast-actions">
          <button type="button" class="slr-btn active" data-action="approve">Permitir</button>
          <button type="button" class="slr-btn danger" data-action="deny">Denegar</button>
        </div>
      `;

      banner.querySelector('[data-action="approve"]').onclick = () => {
        postSignal(requesterPeerId, 'screen_share_approved', { targetPeerId: requesterPeerId });
        banner.remove();
        showToast(`Permiso de pantalla concedido a ${requesterName || 'participante'}.`);
      };

      banner.querySelector('[data-action="deny"]').onclick = () => {
        postSignal(requesterPeerId, 'screen_share_denied', { targetPeerId: requesterPeerId });
        banner.remove();
        showToast(`Solicitud de ${requesterName || 'participante'} denegada.`);
      };

      bannerStackEl.appendChild(banner);
    }

    function isSelfPeer(peer) {
      if (!peer) return false;
      if (peer.peerId && myPeerId && peer.peerId === myPeerId) return true;
      const pEmail = normalizeIdentity(peer.email);
      if (myEmail && pEmail && pEmail === myEmail) return true;
      const pName = normalizeIdentity(peer.name);
      const myNormName = normalizeIdentity(myName);
      const myEmailPrefix = myEmail ? myEmail.split('@')[0] : '';
      const myRole = isHost ? 'host' : 'student';
      if (pName && peer.role === myRole) {
        if (myNormName && pName === myNormName) return true;
        if (myEmailPrefix && pName === myEmailPrefix) return true;
      }
      return false;
    }

    function peerDedupKey(peer) {
      const emailKey = normalizeIdentity(peer.email);
      if (emailKey) return `email:${emailKey}`;
      const nameKey = normalizeIdentity(peer.name);
      if (nameKey) return `name:${peer.role || 'student'}:${nameKey}`;
      return `peer:${peer.peerId}`;
    }

    function hasLiveStream(peerId) {
      const tile = gridEl.querySelector(`[data-peer="${peerId}"]`);
      const video = tile ? tile.querySelector('video') : null;
      const stream = video ? video.srcObject : null;
      if (!stream || typeof stream.getTracks !== 'function') return false;
      return stream.getTracks().some(t => t.readyState === 'live');
    }

    function dedupeRemotePeers(peers) {
      if (!Array.isArray(peers)) return [];
      const byKey = new Map();
      for (const p of peers) {
        if (!p || !p.peerId) continue;
        if (isSelfPeer(p)) continue;
        const key = peerDedupKey(p);
        const existing = byKey.get(key);
        if (!existing) {
          byKey.set(key, p);
          continue;
        }
        const existingLive = hasLiveStream(existing.peerId);
        const currentLive = hasLiveStream(p.peerId);
        const existingTime = Date.parse(existing.joinedAt || '') || 0;
        const currentTime = Date.parse(p.joinedAt || '') || 0;
        if ((currentLive && !existingLive) || (currentLive === existingLive && currentTime >= existingTime)) {
          byKey.set(key, p);
        }
      }
      return Array.from(byKey.values());
    }

    function cleanupPeer(peerId) {
      const pc = pcs.get(peerId);
      if (pc) {
        try { pc.close(); } catch (_) {}
        pcs.delete(peerId);
      }
      peerMeta.delete(peerId);
      peerLastSeen.delete(peerId);
      removeTile(peerId);
    }

    function syncPeerList(rawPeers) {
      const now = Date.now();
      const dedupedRemotes = dedupeRemotePeers(rawPeers);
      const validRemoteIds = new Set(dedupedRemotes.map(p => p.peerId));

      // Prune stale or duplicate remote tiles/connections
      Array.from(peerMeta.keys()).forEach(pid => {
        if (!validRemoteIds.has(pid)) {
          cleanupPeer(pid);
        }
      });

      gridEl.querySelectorAll('.slr-tile[data-peer]').forEach(tile => {
        const pid = tile.dataset.peer;
        if (pid !== 'local' && !validRemoteIds.has(pid)) {
          tile.remove();
        }
      });

      dedupedRemotes.forEach(p => {
        peerMeta.set(p.peerId, p);
        if (!peerLastSeen.has(p.peerId)) {
          peerLastSeen.set(p.peerId, now);
        }
      });

      renderPeersFromState();
      return dedupedRemotes;
    }

    function renderPeersFromState() {
      const list = [];
      list.push({
        peerId: myPeerId || 'local',
        name: myName || (isHost ? 'Cata Arango (Anfitriona)' : 'Tú'),
        role: isHost ? 'host' : 'student',
        handRaised
      });
      peerMeta.forEach(p => {
        if (!isSelfPeer(p)) list.push(p);
      });
      peersEl.innerHTML = `<strong style="color:#DFC48C;">En sala (${list.length}):</strong> ` +
        list.map(p => `${p.role === 'host' ? '🌿' : '•'} ${escapeText(p.name)}${p.handRaised ? ' ✋' : ''}`).join(' · ');
    }

    function toggleTileExpand(tile, expandBtn) {
      const willExpand = !tile.classList.contains('is-expanded');
      gridEl.querySelectorAll('.slr-tile.is-expanded').forEach(other => {
        if (other !== tile) {
          other.classList.remove('is-expanded');
          const ob = other.querySelector('[data-action="expand"]');
          if (ob) ob.textContent = '⛶ Expandir';
        }
      });
      tile.classList.toggle('is-expanded', willExpand);
      if (expandBtn) {
        expandBtn.textContent = willExpand ? '↙️ Reducir' : '⛶ Expandir';
      }
      if (willExpand) {
        tile.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }

    function requestNativeFullscreen(tile) {
      const video = tile.querySelector('video');
      const target = tile.requestFullscreen ? tile : (video && video.webkitEnterFullscreen ? video : null);
      if (!target) return;
      try {
        if (document.fullscreenElement === tile && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        } else if (target.requestFullscreen) {
          target.requestFullscreen().catch(() => {});
        } else if (target.webkitEnterFullscreen) {
          target.webkitEnterFullscreen();
        }
      } catch (_) {}
    }

    function setTile(peerId, label, stream, role, hand, isScreen) {
      if (peerId !== 'local' && peerId === myPeerId) return;
      let tile = gridEl.querySelector(`[data-peer="${peerId}"]`);
      if (!tile) {
        tile = document.createElement('div');
        tile.className = `slr-tile${role === 'host' ? ' is-host' : ''}`;
        tile.dataset.peer = peerId;
        tile.innerHTML = `
          <video autoplay playsinline ${peerId === 'local' ? 'muted data-local="1"' : ''}></video>
          <div class="slr-tile-tools">
            <button type="button" class="slr-tile-btn" data-action="expand" title="Expandir vista">⛶ Expandir</button>
            <button type="button" class="slr-tile-btn" data-action="fullscreen" title="Pantalla completa">⤢</button>
          </div>
          <div class="slr-tile-label"></div>
        `;
        const expandBtn = tile.querySelector('[data-action="expand"]');
        const fsBtn = tile.querySelector('[data-action="fullscreen"]');
        expandBtn.onclick = () => toggleTileExpand(tile, expandBtn);
        fsBtn.onclick = () => requestNativeFullscreen(tile);
        gridEl.appendChild(tile);
      }

      if (peerId === 'local') {
        tile.classList.toggle('slr-mirrored', localMirrored && !isScreen);
      } else {
        tile.classList.remove('slr-mirrored');
      }
      tile.classList.toggle('is-screen', Boolean(isScreen));

      const video = tile.querySelector('video');
      if (stream && video.srcObject !== stream) {
        video.srcObject = stream;
        video.playsInline = true;
        if (peerId !== 'local') {
          video.muted = false;
          video.volume = 1;
          const pr = video.play();
          if (pr && pr.catch) pr.catch(() => showSoundPrompt());
        }
      }
      const lbl = tile.querySelector('.slr-tile-label');
      lbl.innerHTML = `${role === 'host' ? '🌿 ' : ''}${escapeText(label)}${hand ? ' ✋' : ''}`;
    }

    function showSoundPrompt() {
      if (containerEl.querySelector('#slrSoundBtn')) return;
      const b = document.createElement('button');
      b.id = 'slrSoundBtn';
      b.type = 'button';
      b.className = 'slr-btn active';
      b.style.cssText = 'position:absolute;top:64px;left:50%;transform:translateX(-50%);z-index:5;';
      b.textContent = '🔊 Toca para activar el sonido';
      b.onclick = () => {
        gridEl.querySelectorAll('video').forEach(v => { if (v.dataset.local !== '1') { v.muted = false; v.play().catch(() => {}); } });
        b.remove();
      };
      const shell = containerEl.querySelector('.slr-shell');
      shell.style.position = 'relative';
      shell.appendChild(b);
    }

    function removeTile(peerId) {
      const tile = gridEl.querySelector(`[data-peer="${peerId}"]`);
      if (tile) tile.remove();
    }

    function appendChat(msg) {
      const item = document.createElement('div');
      item.className = 'slr-chat-msg';
      item.innerHTML = `<strong style="color:${msg.role === 'host' ? '#DFC48C' : '#9FD4B6'};font-size:12px;">${escapeText(msg.name)}:</strong> <span>${escapeText(msg.text)}</span>`;
      chatEl.appendChild(item);
      chatEl.scrollTop = chatEl.scrollHeight;
    }

    async function postSignal(targetPeerId, type, payload, keepalive = false) {
      if (!myPeerId) return;
      await fetch(`/api/live-room/${encodeURIComponent(roomSlug)}/signal`, {
        method: 'POST',
        keepalive: Boolean(keepalive),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ fromPeerId: myPeerId, targetPeerId, type, payload })
      }).catch(() => {});
    }

    function ensurePeerConnection(remotePeerId, remoteInfo, initiator) {
      if (!remotePeerId || remotePeerId === myPeerId) return null;
      if (pcs.has(remotePeerId)) return pcs.get(remotePeerId);
      const pc = new RTCPeerConnection(ICE_CONFIG);
      pc._pendingIce = [];
      pcs.set(remotePeerId, pc);
      if (remoteInfo) {
        peerMeta.set(remotePeerId, Object.assign({}, peerMeta.get(remotePeerId) || {}, remoteInfo, { peerId: remotePeerId }));
      }
      peerLastSeen.set(remotePeerId, Date.now());

      const activeVideoTrack = screenStream ? screenStream.getVideoTracks()[0] : (localStream ? localStream.getVideoTracks()[0] : null);
      const activeAudioTracks = localStream ? localStream.getAudioTracks() : [];
      if (activeVideoTrack) {
        pc.addTrack(activeVideoTrack, screenStream || localStream);
      }
      activeAudioTracks.forEach(track => pc.addTrack(track, localStream));

      pc.ontrack = (ev) => {
        peerLastSeen.set(remotePeerId, Date.now());
        const info = peerMeta.get(remotePeerId) || {};
        setTile(remotePeerId, info.name || 'Participante', ev.streams[0], info.role, info.handRaised, Boolean(info.sharingScreen));
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          postSignal(remotePeerId, 'ice-candidate', ev.candidate);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          peerLastSeen.set(remotePeerId, Date.now());
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(remotePeerId);
          renderPeersFromState();
        }
      };

      if (initiator) {
        pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true })
          .then(offer => pc.setLocalDescription(offer))
          .then(() => postSignal(remotePeerId, 'offer', pc.localDescription))
          .catch(() => {});
      }
      return pc;
    }

    async function initMedia() {
      try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (_) {
        try {
          localStream = await navigator.mediaDevices.getUserMedia({ video: false, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
          camOn = false;
          camBtn.classList.add('off');
          camBtn.textContent = '📷 Sin cámara';
        } catch (__) {
          localStream = null;
          micOn = false;
          camOn = false;
          micBtn.classList.add('off');
          camBtn.classList.add('off');
          micBtn.textContent = '🎙️ Modo Oyente';
          camBtn.textContent = '📷 Modo Oyente';
        }
      }
      setTile('local', isHost ? 'Cata Arango (Tú)' : 'Tú', localStream, isHost ? 'host' : 'student', false, false);
    }

    function startPresenceTimers() {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (staleCheckTimer) clearInterval(staleCheckTimer);

      heartbeatTimer = setInterval(() => {
        if (destroyed || !myPeerId) return;
        const ts = Date.now();
        peerMeta.forEach((_, pid) => {
          postSignal(pid, 'heartbeat', { ts });
        });
      }, HEARTBEAT_INTERVAL_MS);

      staleCheckTimer = setInterval(() => {
        if (destroyed) return;
        const now = Date.now();
        let removedAny = false;
        Array.from(peerMeta.keys()).forEach(pid => {
          const pc = pcs.get(pid);
          if (pc && pc.connectionState === 'connected' && hasLiveStream(pid)) {
            peerLastSeen.set(pid, now);
            return;
          }
          const last = peerLastSeen.get(pid) || 0;
          if (now - last > STALE_PEER_MS) {
            cleanupPeer(pid);
            removedAny = true;
          }
        });
        if (removedAny) renderPeersFromState();
      }, STALE_CHECK_INTERVAL_MS);
    }

    function connectSignaling() {
      if (destroyed) return;
      const url = `/api/live-room/${encodeURIComponent(roomSlug)}/events?token=${encodeURIComponent(token)}&peerId=${encodeURIComponent(stableClientPeerId)}`;
      eventSource = new EventSource(url);

      eventSource.addEventListener('welcome', (ev) => {
        const data = JSON.parse(ev.data);
        myPeerId = data.peerId || stableClientPeerId;
        if (data.name) myName = data.name;
        if (data.email) myEmail = normalizeIdentity(data.email);
        statusEl.textContent = 'Conectada en vivo';
        chatEl.innerHTML = '';
        (data.chatHistory || []).forEach(appendChat);

        const remotePeers = syncPeerList(data.peers || []);
        remotePeers.forEach(p => {
          peerLastSeen.set(p.peerId, Date.now());
          setTile(p.peerId, p.name, null, p.role, p.handRaised, false);
          ensurePeerConnection(p.peerId, p, true);
        });
        startPresenceTimers();
      });

      eventSource.addEventListener('peer-joined', (ev) => {
        const data = JSON.parse(ev.data);
        const remotePeers = syncPeerList(data.peers || []);
        if (data.peer && !isSelfPeer(data.peer)) {
          const matched = remotePeers.find(p => p.peerId === data.peer.peerId);
          if (matched) {
            peerLastSeen.set(matched.peerId, Date.now());
            setTile(matched.peerId, matched.name, null, matched.role, matched.handRaised, false);
          }
        }
      });

      eventSource.addEventListener('peer-left', (ev) => {
        const data = JSON.parse(ev.data);
        if (data.peerId) {
          cleanupPeer(data.peerId);
        }
        syncPeerList(data.peers || []);
      });

      eventSource.addEventListener('peer-updated', (ev) => {
        const data = JSON.parse(ev.data);
        syncPeerList(data.peers || []);
        if (data.peerId && data.peerId !== myPeerId) {
          peerLastSeen.set(data.peerId, Date.now());
          const info = peerMeta.get(data.peerId);
          if (info) {
            info.handRaised = data.handRaised;
            const tile = gridEl.querySelector(`[data-peer="${data.peerId}"]`);
            const stream = tile ? tile.querySelector('video').srcObject : null;
            setTile(data.peerId, info.name, stream, info.role, info.handRaised, Boolean(info.sharingScreen));
          }
        }
      });

      eventSource.addEventListener('signal', async (ev) => {
        const msg = JSON.parse(ev.data);
        const fromId = msg.fromPeerId;
        if (!fromId || fromId === myPeerId) return;
        peerLastSeen.set(fromId, Date.now());

        if (msg.type === 'heartbeat') {
          return;
        }

        if (msg.type === 'peer-leaving') {
          cleanupPeer(fromId);
          renderPeersFromState();
          return;
        }

        if (msg.type === 'screen_share_request') {
          if (isHost) {
            const reqName = (msg.payload && msg.payload.fromName) || msg.fromName || 'Participante';
            const reqPeerId = (msg.payload && msg.payload.fromPeerId) || fromId;
            showScreenShareRequestBanner(reqPeerId, reqName);
          }
          return;
        }

        if (msg.type === 'screen_share_approved') {
          const targetId = msg.payload && msg.payload.targetPeerId;
          if (!targetId || targetId === myPeerId) {
            screenShareApproved = true;
            screenSharePending = false;
            screenBtn.classList.add('active');
            screenBtn.textContent = '🖥️ Compartir Pantalla (Aprobado)';
            showToast('✅ Catalina aprobó compartir tu pantalla.');
            try {
              await startScreenShare();
            } catch (_) {
              showToast('✅ Aprobado por Catalina — Toca "Compartir Pantalla" para iniciar.');
            }
          }
          return;
        }

        if (msg.type === 'screen_share_denied') {
          screenShareApproved = false;
          screenSharePending = false;
          screenBtn.classList.remove('active');
          screenBtn.textContent = '🖥️ Compartir Pantalla';
          showToast('Catalina no aprobó compartir pantalla en este momento.');
          return;
        }

        if (msg.type === 'screen_share_state') {
          const info = peerMeta.get(fromId);
          if (info) {
            info.sharingScreen = Boolean(msg.payload && msg.payload.sharing);
            const tile = gridEl.querySelector(`[data-peer="${fromId}"]`);
            if (tile) {
              tile.classList.toggle('is-screen', info.sharingScreen);
            }
          }
          return;
        }

        if (isSelfPeer({ peerId: fromId, name: msg.fromName, role: msg.fromRole })) return;

        const pc = ensurePeerConnection(fromId, { name: msg.fromName, role: msg.fromRole }, false);
        if (!pc) return;
        const flushIce = async () => {
          const q = pc._pendingIce || [];
          pc._pendingIce = [];
          for (const c of q) { await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {}); }
        };
        if (msg.type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
          await flushIce();
          const ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          postSignal(fromId, 'answer', pc.localDescription);
        } else if (msg.type === 'answer') {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
          await flushIce();
        } else if (msg.type === 'ice-candidate' && msg.payload) {
          if (pc.remoteDescription && pc.remoteDescription.type) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.payload)).catch(() => {});
          } else {
            pc._pendingIce.push(msg.payload);
          }
        }
      });

      eventSource.addEventListener('chat', (ev) => {
        appendChat(JSON.parse(ev.data));
      });

      eventSource.onerror = () => {
        if (!destroyed) statusEl.textContent = 'Reconectando señal...';
      };
    }

    micBtn.onclick = () => {
      if (!localStream) return;
      micOn = !micOn;
      localStream.getAudioTracks().forEach(t => { t.enabled = micOn; });
      micBtn.classList.toggle('off', !micOn);
      micBtn.textContent = micOn ? '🎙️ Micrófono' : '🔇 Silenciado';
      postSignal(null, 'media-state', { micOn, camOn });
    };

    camBtn.onclick = () => {
      if (!localStream) return;
      camOn = !camOn;
      localStream.getVideoTracks().forEach(t => { t.enabled = camOn; });
      camBtn.classList.toggle('off', !camOn);
      camBtn.textContent = camOn ? '📷 Cámara' : '📷 Apagada';
      postSignal(null, 'media-state', { micOn, camOn });
    };

    mirrorBtn.onclick = () => {
      localMirrored = !localMirrored;
      mirrorBtn.classList.toggle('active', localMirrored);
      mirrorBtn.textContent = localMirrored ? '🪞 Espejo: Sí' : '🪞 Espejo: No';
      const localTile = gridEl.querySelector('[data-peer="local"]');
      if (localTile) {
        localTile.classList.toggle('slr-mirrored', localMirrored && !screenStream);
      }
    };

    async function startScreenShare() {
      screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const screenTrack = screenStream.getVideoTracks()[0];
      pcs.forEach(pc => {
        const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
        if (sender) {
          sender.replaceTrack(screenTrack).catch(() => {});
        } else {
          pc.addTrack(screenTrack, screenStream);
        }
      });
      peerMeta.forEach((_, pid) => postSignal(pid, 'screen_share_state', { sharing: true }));
      setTile('local', 'Tu Pantalla', screenStream, isHost ? 'host' : 'student', handRaised, true);
      screenBtn.classList.add('active');
      screenBtn.textContent = '🖥️ Dejar de Compartir';
      screenTrack.onended = () => { stopScreenShare(); };
    }

    function stopScreenShare() {
      if (!screenStream) return;
      screenStream.getTracks().forEach(t => t.stop());
      screenStream = null;
      const camTrack = localStream ? localStream.getVideoTracks()[0] : null;
      if (camTrack) {
        pcs.forEach(pc => {
          const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
          if (sender) sender.replaceTrack(camTrack).catch(() => {});
        });
      }
      peerMeta.forEach((_, pid) => postSignal(pid, 'screen_share_state', { sharing: false }));
      if (!isHost) {
        screenShareApproved = false;
      }
      setTile('local', isHost ? 'Cata Arango (Tú)' : 'Tú', localStream, isHost ? 'host' : 'student', handRaised, false);
      screenBtn.classList.remove('active');
      screenBtn.textContent = '🖥️ Compartir Pantalla';
    }

    screenBtn.onclick = async () => {
      if (screenStream) {
        stopScreenShare();
        return;
      }
      if (!isHost && !screenShareApproved) {
        const hostPeers = Array.from(peerMeta.values()).filter(p => p.role === 'host');
        if (!hostPeers.length) {
          showToast('Catalina aún no está conectada en la sala para aprobar pantalla.');
          return;
        }
        screenSharePending = true;
        screenBtn.textContent = '⏳ Solicitud enviada...';
        hostPeers.forEach(h => {
          postSignal(h.peerId, 'screen_share_request', {
            fromName: myName || 'Participante',
            fromPeerId: myPeerId
          });
        });
        showToast('Solicitud enviada a Catalina...');
        return;
      }
      try {
        await startScreenShare();
      } catch (_) {
        if (!isHost && screenShareApproved) {
          screenBtn.textContent = '🖥️ Compartir Pantalla (Aprobado)';
        }
      }
    };

    handBtn.onclick = async () => {
      if (!myPeerId) return;
      handRaised = !handRaised;
      handBtn.classList.toggle('active', handRaised);
      handBtn.textContent = handRaised ? '✋ Mano Levantada' : '✋ Levantar Mano';
      setTile('local', isHost ? 'Cata Arango (Tú)' : 'Tú', screenStream || localStream, isHost ? 'host' : 'student', handRaised, Boolean(screenStream));
      renderPeersFromState();
      await fetch(`/api/live-room/${encodeURIComponent(roomSlug)}/hand`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ peerId: myPeerId, raised: handRaised })
      }).catch(() => {});
    };

    function buildRecordingStream() {
      const videoSource = screenStream || localStream;
      const tracks = [];
      if (videoSource) {
        videoSource.getVideoTracks().forEach(t => tracks.push(t));
      }

      // Combine local + remote audio when AudioContext is available
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          recorderAudioCtx = new AudioCtx();
          const dest = recorderAudioCtx.createMediaStreamDestination();
          let audioSourcesAdded = 0;

          if (localStream && localStream.getAudioTracks().length) {
            const src = recorderAudioCtx.createMediaStreamSource(new MediaStream(localStream.getAudioTracks()));
            src.connect(dest);
            audioSourcesAdded++;
          }
          gridEl.querySelectorAll('video:not([data-local="1"])').forEach(v => {
            if (v.srcObject && v.srcObject.getAudioTracks && v.srcObject.getAudioTracks().length) {
              try {
                const rSrc = recorderAudioCtx.createMediaStreamSource(new MediaStream(v.srcObject.getAudioTracks()));
                rSrc.connect(dest);
                audioSourcesAdded++;
              } catch (_) {}
            }
          });
          if (audioSourcesAdded > 0) {
            dest.stream.getAudioTracks().forEach(t => tracks.push(t));
          } else {
            try { recorderAudioCtx.close(); } catch (_) {}
            recorderAudioCtx = null;
          }
        }
      } catch (_) {
        if (recorderAudioCtx) {
          try { recorderAudioCtx.close(); } catch (__) {}
          recorderAudioCtx = null;
        }
      }

      if (!tracks.some(t => t.kind === 'audio') && localStream) {
        localStream.getAudioTracks().forEach(t => tracks.push(t));
      }
      return tracks.length ? new MediaStream(tracks) : null;
    }

    function pickSupportedRecorderMime() {
      if (typeof MediaRecorder === 'undefined') return null;
      const candidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4'
      ];
      for (const mime of candidates) {
        try {
          if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
            return mime;
          }
        } catch (_) {}
      }
      return '';
    }

    function triggerLocalDownload(blob, filename) {
      try {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } catch (_) {}
    }

    if (recBtn) {
      recBtn.onclick = async () => {
        if (!isRecording) {
          if (typeof MediaRecorder === 'undefined') {
            showToast('Tu navegador no soporta grabación directa (MediaRecorder).');
            return;
          }
          const streamToRecord = buildRecordingStream();
          if (!streamToRecord) {
            showToast('Activa tu cámara, micrófono o pantalla para iniciar la grabación.');
            return;
          }
          const mimeType = pickSupportedRecorderMime();
          if (mimeType === null) {
            showToast('Este navegador no cuenta con códecs compatibles para grabar la sesión.');
            return;
          }

          recordedChunks = [];
          try {
            const options = mimeType ? { mimeType, videoBitsPerSecond: 450000 } : { videoBitsPerSecond: 450000 };
            recorder = new MediaRecorder(streamToRecord, options);
          } catch (_) {
            try {
              recorder = new MediaRecorder(streamToRecord);
            } catch (err) {
              showToast('No fue posible iniciar MediaRecorder en este dispositivo.');
              return;
            }
          }

          const usedMime = recorder.mimeType || mimeType || 'video/webm';
          const ext = usedMime.includes('mp4') ? 'mp4' : 'webm';
          recordingStartedAt = Date.now();

          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) recordedChunks.push(e.data);
          };

          recorder.onstop = async () => {
            if (recTimer) {
              clearInterval(recTimer);
              recTimer = null;
            }
            if (recorderAudioCtx) {
              try { recorderAudioCtx.close(); } catch (_) {}
              recorderAudioCtx = null;
            }
            recIndicatorEl.classList.remove('visible');
            const durationSeconds = Math.max(1, Math.round((Date.now() - recordingStartedAt) / 1000));
            const filename = `grabacion-${roomSlug}-${Date.now()}.${ext}`;

            recBtn.disabled = true;
            recBtn.textContent = '⏳ Guardando grabación...';
            try {
              const blob = new Blob(recordedChunks, { type: usedMime });
              const dataUrl = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
              });

              let uploadedUrl = '';
              try {
                const upRes = await fetch('/api/admin/platform/upload-resource', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                  body: JSON.stringify({
                    filename,
                    contentType: usedMime,
                    base64: dataUrl
                  })
                });
                const upJson = await upRes.json().catch(() => ({}));
                if (upRes.ok && upJson.url) {
                  uploadedUrl = upJson.url;
                  if (sessionId) {
                    await fetch(`/api/admin/platform/live-sessions/${encodeURIComponent(sessionId)}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                      body: JSON.stringify({ recordingUrl: uploadedUrl })
                    }).catch(() => {});
                  }
                }
              } catch (_) {}

              let metadataSaved = false;
              try {
                const recRes = await fetch('/api/live-recordings', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                  body: JSON.stringify({
                    sessionId,
                    title,
                    serviceId,
                    recordingType: screenStream ? 'screen' : 'session',
                    durationSeconds,
                    blobBase64OrUrl: uploadedUrl || dataUrl
                  })
                });
                if (recRes.ok) metadataSaved = true;
              } catch (_) {}

              if (uploadedUrl || metadataSaved) {
                statusEl.textContent = 'Grabación guardada automáticamente';
                showToast('✦ Grabación guardada exitosamente.');
                onRecordingUploaded(uploadedUrl);
              } else {
                triggerLocalDownload(blob, filename);
                statusEl.textContent = 'Grabación descargada localmente';
                showToast('Grabación descargada en tu dispositivo como respaldo.');
              }
            } catch (err) {
              showToast('No se pudo procesar la grabación: ' + (err && err.message ? err.message : 'error'));
            } finally {
              recBtn.disabled = false;
              recBtn.classList.remove('danger');
              recBtn.textContent = '⏺️ Grabar Sesión';
            }
          };

          recorder.start(1000);
          isRecording = true;
          recBtn.classList.add('danger');
          recBtn.textContent = '● Grabando 00:00';
          recTimerTextEl.textContent = 'Grabando 00:00';
          recIndicatorEl.classList.add('visible');

          recTimer = setInterval(() => {
            const elapsed = Math.floor((Date.now() - recordingStartedAt) / 1000);
            const fmt = formatDuration(elapsed);
            recTimerTextEl.textContent = `Grabando ${fmt}`;
            recBtn.textContent = `● Grabando ${fmt}`;
          }, 1000);
        } else {
          isRecording = false;
          recBtn.classList.remove('danger');
          if (recorder && recorder.state !== 'inactive') recorder.stop();
        }
      };
    }

    chatForm.onsubmit = async (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;
      chatInput.value = '';
      await fetch(`/api/live-room/${encodeURIComponent(roomSlug)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text })
      }).catch(() => {});
    };

    function notifyPeersLeaving() {
      if (!myPeerId) return;
      peerMeta.forEach((_, pid) => {
        postSignal(pid, 'peer-leaving', { peerId: myPeerId }, true);
      });
    }

    function handleUnload() {
      if (destroyed) return;
      notifyPeersLeaving();
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
      }
      pcs.forEach(pc => { try { pc.close(); } catch (_) {} });
      pcs.clear();
    }

    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (staleCheckTimer) clearInterval(staleCheckTimer);
      if (recTimer) clearInterval(recTimer);
      notifyPeersLeaving();
      if (isRecording && recorder && recorder.state !== 'inactive') {
        try { recorder.stop(); } catch (_) {}
      }
      if (recorderAudioCtx) {
        try { recorderAudioCtx.close(); } catch (_) {}
        recorderAudioCtx = null;
      }
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
      }
      pcs.forEach(pc => { try { pc.close(); } catch (_) {} });
      pcs.clear();
      peerMeta.clear();
      peerLastSeen.clear();
      if (localStream) localStream.getTracks().forEach(t => t.stop());
      if (screenStream) screenStream.getTracks().forEach(t => t.stop());
      containerEl.innerHTML = '';
    }

    function leaveRoom() {
      destroy();
      onClose();
    }

    leaveTopBtn.onclick = leaveRoom;
    leaveBottomBtn.onclick = leaveRoom;

    initMedia().then(connectSignaling);
    return { destroy, leaveRoom };
  }

  global.SacredLiveRoom = { mount };
})(window);
