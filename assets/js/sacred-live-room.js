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

  function escapeText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function injectStyles() {
    if (document.getElementById('sacred-live-room-styles')) return;
    const style = document.createElement('style');
    style.id = 'sacred-live-room-styles';
    style.textContent = `
      .slr-shell { background:#0F2318; color:#FAF7F1; border-radius:18px; border:1px solid rgba(184,150,74,0.38); overflow:hidden; display:flex; flex-direction:column; gap:0; }
      .slr-topbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; padding:12px 18px; background:rgba(0,0,0,0.28); border-bottom:1px solid rgba(184,150,74,0.22); }
      .slr-title-wrap { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
      .slr-live-pill { background:#D93838; color:#fff; font-size:11px; font-weight:800; padding:4px 10px; border-radius:999px; letter-spacing:0.8px; text-transform:uppercase; }
      .slr-main { display:grid; grid-template-columns:1fr 290px; min-height:420px; }
      .slr-video-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; padding:14px; align-content:start; background:#09170F; min-height:360px; }
      .slr-tile { position:relative; background:#142B1E; border:1px solid rgba(255,255,255,0.12); border-radius:14px; overflow:hidden; aspect-ratio:16/9; display:flex; align-items:center; justify-content:center; }
      .slr-tile.is-host { border-color:#D8B467; box-shadow:0 0 0 1px rgba(216,180,103,0.45); }
      .slr-tile video { width:100%; height:100%; object-fit:cover; background:#09170F; }
      .slr-tile-label { position:absolute; bottom:8px; left:8px; background:rgba(9,23,15,0.82); color:#FAF7F1; font-size:12px; padding:4px 9px; border-radius:8px; display:flex; align-items:center; gap:6px; }
      .slr-sidebar { background:#132A1D; border-left:1px solid rgba(184,150,74,0.2); display:flex; flex-direction:column; height:430px; }
      .slr-peers-list { padding:10px 14px; border-bottom:1px solid rgba(255,255,255,0.08); max-height:110px; overflow-y:auto; font-size:12px; }
      .slr-chat-log { flex:1; overflow-y:auto; padding:12px 14px; display:flex; flex-direction:column; gap:8px; font-size:13px; }
      .slr-chat-msg { background:rgba(255,255,255,0.06); padding:8px 10px; border-radius:10px; }
      .slr-chat-form { display:flex; gap:6px; padding:10px; border-top:1px solid rgba(255,255,255,0.08); }
      .slr-chat-form input { flex:1; min-width:0; border-radius:999px; border:1px solid rgba(255,255,255,0.2); background:#0D1E15; color:#fff; padding:8px 12px; font-size:13px; }
      .slr-controls { display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:10px; padding:12px 16px; background:rgba(0,0,0,0.34); border-top:1px solid rgba(184,150,74,0.2); }
      .slr-btn { border:1px solid rgba(255,255,255,0.22); background:rgba(255,255,255,0.1); color:#fff; padding:9px 15px; border-radius:999px; font-size:13px; font-weight:600; cursor:pointer; }
      .slr-btn.off { background:#8A2E2E; border-color:#D95C5C; }
      .slr-btn.active { background:#B8964A; color:#15251C; border-color:#DFC48C; }
      .slr-btn.danger { background:#B42318; border-color:#F04438; }
      @media (max-width: 860px) {
        .slr-main { grid-template-columns:1fr; }
        .slr-sidebar { border-left:none; border-top:1px solid rgba(184,150,74,0.2); height:270px; }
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
    const isHost = Boolean(opts.isHost);
    const onClose = typeof opts.onClose === 'function' ? opts.onClose : () => {};
    const onRecordingUploaded = typeof opts.onRecordingUploaded === 'function' ? opts.onRecordingUploaded : () => {};

    let localStream = null;
    let screenStream = null;
    let eventSource = null;
    let myPeerId = null;
    let micOn = true;
    let camOn = true;
    let handRaised = false;
    let recorder = null;
    let recordedChunks = [];
    let isRecording = false;
    const pcs = new Map();
    const peerMeta = new Map();

    containerEl.innerHTML = `
      <div class="slr-shell">
        <div class="slr-topbar">
          <div class="slr-title-wrap">
            <span class="slr-live-pill">En Vivo · Web Nativa</span>
            <strong style="font-size:15px;">${escapeText(title)}</strong>
            <span id="slrStatusText" style="font-size:12px;color:#DFC48C;">Conectando cámara y sala...</span>
          </div>
          <button type="button" class="slr-btn danger" id="slrLeaveBtn">Salir de Sala</button>
        </div>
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
          <button type="button" class="slr-btn" id="slrMicBtn">🎙️ Micrófono Activo</button>
          <button type="button" class="slr-btn" id="slrCamBtn">📷 Cámara Activa</button>
          <button type="button" class="slr-btn" id="slrScreenBtn">🖥️ Compartir Pantalla</button>
          <button type="button" class="slr-btn" id="slrHandBtn">✋ Levantar Mano</button>
          ${isHost ? `<button type="button" class="slr-btn" id="slrRecordBtn">⏺️ Grabar Sesión</button>` : ''}
        </div>
      </div>
    `;

    const gridEl = containerEl.querySelector('#slrVideoGrid');
    const peersEl = containerEl.querySelector('#slrPeersList');
    const chatEl = containerEl.querySelector('#slrChatLog');
    const statusEl = containerEl.querySelector('#slrStatusText');
    const micBtn = containerEl.querySelector('#slrMicBtn');
    const camBtn = containerEl.querySelector('#slrCamBtn');
    const screenBtn = containerEl.querySelector('#slrScreenBtn');
    const handBtn = containerEl.querySelector('#slrHandBtn');
    const recBtn = containerEl.querySelector('#slrRecordBtn');
    const leaveBtn = containerEl.querySelector('#slrLeaveBtn');
    const chatForm = containerEl.querySelector('#slrChatForm');
    const chatInput = containerEl.querySelector('#slrChatInput');

    function setTile(peerId, label, stream, role, hand) {
      let tile = gridEl.querySelector(`[data-peer="${peerId}"]`);
      if (!tile) {
        tile = document.createElement('div');
        tile.className = `slr-tile${role === 'host' ? ' is-host' : ''}`;
        tile.dataset.peer = peerId;
        tile.innerHTML = `<video autoplay playsinline ${peerId === 'local' ? 'muted data-local="1"' : ''}></video><div class="slr-tile-label"></div>`;
        gridEl.appendChild(tile);
      }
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

    function renderPeers(peers) {
      if (!Array.isArray(peers)) return;
      peersEl.innerHTML = `<strong style="color:#DFC48C;">En sala (${peers.length}):</strong> ` +
        peers.map(p => `${p.role === 'host' ? '🌿' : '•'} ${escapeText(p.name)}${p.handRaised ? ' ✋' : ''}`).join(' · ');
    }

    function appendChat(msg) {
      const item = document.createElement('div');
      item.className = 'slr-chat-msg';
      item.innerHTML = `<strong style="color:${msg.role === 'host' ? '#DFC48C' : '#9FD4B6'};font-size:12px;">${escapeText(msg.name)}:</strong> <span>${escapeText(msg.text)}</span>`;
      chatEl.appendChild(item);
      chatEl.scrollTop = chatEl.scrollHeight;
    }

    async function postSignal(targetPeerId, type, payload) {
      if (!myPeerId) return;
      await fetch(`/api/live-room/${encodeURIComponent(roomSlug)}/signal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ fromPeerId: myPeerId, targetPeerId, type, payload })
      }).catch(() => {});
    }

    function ensurePeerConnection(remotePeerId, remoteInfo, initiator) {
      if (pcs.has(remotePeerId)) return pcs.get(remotePeerId);
      const pc = new RTCPeerConnection(ICE_CONFIG);
      pc._pendingIce = [];
      pcs.set(remotePeerId, pc);
      if (remoteInfo) peerMeta.set(remotePeerId, remoteInfo);

      if (localStream) {
        localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
      }

      pc.ontrack = (ev) => {
        const info = peerMeta.get(remotePeerId) || {};
        setTile(remotePeerId, info.name || 'Participante', ev.streams[0], info.role, info.handRaised);
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          postSignal(remotePeerId, 'ice-candidate', ev.candidate);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          removeTile(remotePeerId);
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
      setTile('local', isHost ? 'Cata Arango (Tú)' : 'Tú', localStream, isHost ? 'host' : 'student', false);
    }

    function connectSignaling() {
      const url = `/api/live-room/${encodeURIComponent(roomSlug)}/events?token=${encodeURIComponent(token)}`;
      eventSource = new EventSource(url);

      eventSource.addEventListener('welcome', (ev) => {
        const data = JSON.parse(ev.data);
        myPeerId = data.peerId;
        statusEl.textContent = 'Conectada en vivo';
        renderPeers(data.peers);
        chatEl.innerHTML = '';
        (data.chatHistory || []).forEach(appendChat);

        (data.peers || []).forEach(p => {
          if (p.peerId !== myPeerId) {
            peerMeta.set(p.peerId, p);
            setTile(p.peerId, p.name, null, p.role, p.handRaised);
            ensurePeerConnection(p.peerId, p, true);
          }
        });
      });

      eventSource.addEventListener('peer-joined', (ev) => {
        const data = JSON.parse(ev.data);
        renderPeers(data.peers);
        if (data.peer && data.peer.peerId !== myPeerId) {
          peerMeta.set(data.peer.peerId, data.peer);
          setTile(data.peer.peerId, data.peer.name, null, data.peer.role, data.peer.handRaised);
        }
      });

      eventSource.addEventListener('peer-left', (ev) => {
        const data = JSON.parse(ev.data);
        renderPeers(data.peers);
        const pc = pcs.get(data.peerId);
        if (pc) {
          pc.close();
          pcs.delete(data.peerId);
        }
        peerMeta.delete(data.peerId);
        removeTile(data.peerId);
      });

      eventSource.addEventListener('peer-updated', (ev) => {
        const data = JSON.parse(ev.data);
        renderPeers(data.peers);
        const info = peerMeta.get(data.peerId);
        if (info) {
          info.handRaised = data.handRaised;
          const tile = gridEl.querySelector(`[data-peer="${data.peerId}"]`);
          const stream = tile ? tile.querySelector('video').srcObject : null;
          setTile(data.peerId, info.name, stream, info.role, info.handRaised);
        }
      });

      eventSource.addEventListener('signal', async (ev) => {
        const msg = JSON.parse(ev.data);
        const fromId = msg.fromPeerId;
        const pc = ensurePeerConnection(fromId, { name: msg.fromName, role: msg.fromRole }, false);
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
        statusEl.textContent = 'Reconectando señal...';
      };
    }

    micBtn.onclick = () => {
      if (!localStream) return;
      micOn = !micOn;
      localStream.getAudioTracks().forEach(t => { t.enabled = micOn; });
      micBtn.classList.toggle('off', !micOn);
      micBtn.textContent = micOn ? '🎙️ Micrófono Activo' : '🔇 Micrófono Silenciado';
      postSignal(null, 'media-state', { micOn, camOn });
    };

    camBtn.onclick = () => {
      if (!localStream) return;
      camOn = !camOn;
      localStream.getVideoTracks().forEach(t => { t.enabled = camOn; });
      camBtn.classList.toggle('off', !camOn);
      camBtn.textContent = camOn ? '📷 Cámara Activa' : '📷 Cámara Apagada';
      postSignal(null, 'media-state', { micOn, camOn });
    };

    screenBtn.onclick = async () => {
      if (!screenStream) {
        try {
          screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
          const screenTrack = screenStream.getVideoTracks()[0];
          pcs.forEach(pc => {
            const sender = pc.getSenders().find(s => s.track && s.track.kind === 'video');
            if (sender) sender.replaceTrack(screenTrack).catch(() => {});
          });
          setTile('local', 'Tu Pantalla', screenStream, isHost ? 'host' : 'student', handRaised);
          screenBtn.classList.add('active');
          screenBtn.textContent = '🖥️ Dejar de Compartir';
          screenTrack.onended = () => { stopScreenShare(); };
        } catch (_) {}
      } else {
        stopScreenShare();
      }
    };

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
      setTile('local', isHost ? 'Cata Arango (Tú)' : 'Tú', localStream, isHost ? 'host' : 'student', handRaised);
      screenBtn.classList.remove('active');
      screenBtn.textContent = '🖥️ Compartir Pantalla';
    }

    handBtn.onclick = async () => {
      if (!myPeerId) return;
      handRaised = !handRaised;
      handBtn.classList.toggle('active', handRaised);
      handBtn.textContent = handRaised ? '✋ Mano Levantada' : '✋ Levantar Mano';
      setTile('local', isHost ? 'Cata Arango (Tú)' : 'Tú', screenStream || localStream, isHost ? 'host' : 'student', handRaised);
      await fetch(`/api/live-room/${encodeURIComponent(roomSlug)}/hand`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ peerId: myPeerId, raised: handRaised })
      }).catch(() => {});
    };

    if (recBtn) {
      recBtn.onclick = async () => {
        if (!isRecording) {
          const streamToRecord = screenStream || localStream;
          if (!streamToRecord) {
            alert('Activa tu cámara o micrófono para iniciar la grabación.');
            return;
          }
          recordedChunks = [];
          const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
            ? 'video/webm;codecs=vp8,opus'
            : 'video/webm';
          recorder = new MediaRecorder(streamToRecord, { mimeType, videoBitsPerSecond: 450000 });
          recorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) recordedChunks.push(e.data);
          };
          recorder.onstop = async () => {
            recBtn.disabled = true;
            recBtn.textContent = '⏳ Guardando grabación...';
            try {
              const blob = new Blob(recordedChunks, { type: 'video/webm' });
              const dataUrl = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
              });
              const upRes = await fetch('/api/admin/platform/upload-resource', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({
                  filename: `grabacion-${roomSlug}-${Date.now()}.webm`,
                  contentType: 'video/webm',
                  base64: dataUrl
                })
              });
              const upJson = await upRes.json();
              if (!upRes.ok || !upJson.url) throw new Error(upJson.error || 'Error subiendo grabación');
              if (sessionId) {
                await fetch(`/api/admin/platform/live-sessions/${encodeURIComponent(sessionId)}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                  body: JSON.stringify({ recordingUrl: upJson.url })
                });
              }
              statusEl.textContent = 'Grabación guardada automáticamente';
              onRecordingUploaded(upJson.url);
            } catch (err) {
              alert('No se pudo subir la grabación: ' + err.message);
            } finally {
              recBtn.disabled = false;
              recBtn.textContent = '⏺️ Grabar Sesión';
            }
          };
          recorder.start(1000);
          isRecording = true;
          recBtn.classList.add('danger');
          recBtn.textContent = '⏹️ Detener y Guardar Grabación';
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

    function destroy() {
      if (isRecording && recorder && recorder.state !== 'inactive') {
        try { recorder.stop(); } catch (_) {}
      }
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
      }
      pcs.forEach(pc => { try { pc.close(); } catch (_) {} });
      pcs.clear();
      if (localStream) localStream.getTracks().forEach(t => t.stop());
      if (screenStream) screenStream.getTracks().forEach(t => t.stop());
      containerEl.innerHTML = '';
    }

    leaveBtn.onclick = () => {
      destroy();
      onClose();
    };

    initMedia().then(connectSignaling);
    return { destroy };
  }

  global.SacredLiveRoom = { mount };
})(window);
