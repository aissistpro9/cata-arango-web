/**
 * CATA ARANGO — TRASCENDAMOS JUNTOS
 * Regulación Consciente del Sistema Nervioso
 * Sonido Ambiental Sutil: Arroyo de Agua Suave + Cuenco Tibetano Armónico (Web Audio API)
 */

(function () {
  'use strict';

  const DEFAULT_VOLUME = 0.16; // Volumen sutil y relajante (máx ~0.18) para no ser intrusivo
  const BOWL_FREQUENCIES = [216, 256, 288, 324]; // Armónicos suaves en escala 432 Hz

  let audioCtx = null;
  let masterGain = null;
  let waterSource = null;
  let lfoNode = null;
  let bowlTimer = null;
  let isPlaying = false;
  let userManuallyPaused = false;
  let widgetEl = null;

  function getAudioContextClass() {
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function createPinkNoiseBuffer(ctx, durationSec) {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const output = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;

        // Crossfade suave en bordes para loop imperceptible
        const fadeSamples = Math.floor(sampleRate * 0.25);
        let env = 1;
        if (i < fadeSamples) env = i / fadeSamples;
        else if (i > length - fadeSamples) env = (length - i) / fadeSamples;

        output[i] = pink * env;
      }
    }
    return buffer;
  }

  function triggerTibetanBowl() {
    if (!audioCtx || !masterGain || !isPlaying || audioCtx.state !== 'running') return;

    const now = audioCtx.currentTime;
    const baseFreq = BOWL_FREQUENCIES[Math.floor(Math.random() * BOWL_FREQUENCIES.length)];
    const partials = [
      { ratio: 1, gain: 0.14, decay: 7.5 },
      { ratio: 2.003, gain: 0.06, decay: 5.8 },
      { ratio: 2.998, gain: 0.025, decay: 4.2 }
    ];

    partials.forEach((p) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * p.ratio, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(p.gain, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(now);
      osc.stop(now + p.decay + 0.15);
    });
  }

  function scheduleNextBowl() {
    clearTimeout(bowlTimer);
    if (!isPlaying) return;
    const delayMs = 14000 + Math.random() * 8000;
    bowlTimer = setTimeout(() => {
      triggerTibetanBowl();
      scheduleNextBowl();
    }, delayMs);
  }

  function ensureGraph() {
    if (audioCtx) return true;
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return false;

    audioCtx = new AudioCtx();
    masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    masterGain.connect(audioCtx.destination);

    // Capa 1: Agua fluyendo suave (ruido rosa filtrado + LFO muy lento)
    const buffer = createPinkNoiseBuffer(audioCtx, 6);
    waterSource = audioCtx.createBufferSource();
    waterSource.buffer = buffer;
    waterSource.loop = true;

    const lowpass = audioCtx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(620, audioCtx.currentTime);
    lowpass.Q.setValueAtTime(0.6, audioCtx.currentTime);

    const bandpass = audioCtx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(340, audioCtx.currentTime);
    bandpass.Q.setValueAtTime(0.75, audioCtx.currentTime);

    const waterGain = audioCtx.createGain();
    waterGain.gain.setValueAtTime(0.75, audioCtx.currentTime);

    // LFO sutil para movimiento orgánico de agua
    lfoNode = audioCtx.createOscillator();
    const lfoGain = audioCtx.createGain();
    lfoNode.type = 'sine';
    lfoNode.frequency.setValueAtTime(0.11, audioCtx.currentTime);
    lfoGain.gain.setValueAtTime(95, audioCtx.currentTime);
    lfoNode.connect(lfoGain);
    lfoGain.connect(bandpass.frequency);

    waterSource.connect(lowpass);
    lowpass.connect(bandpass);
    bandpass.connect(waterGain);
    waterGain.connect(masterGain);

    waterSource.start();
    lfoNode.start();
    return true;
  }

  function startAmbient() {
    if (!ensureGraph()) return;
    const now = audioCtx.currentTime;
    const resumePromise = audioCtx.state === 'suspended' ? audioCtx.resume() : Promise.resolve();

    resumePromise.then(() => {
      isPlaying = true;
      userManuallyPaused = false;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(masterGain.gain.value, 0.0001), now);
      masterGain.gain.linearRampToValueAtTime(DEFAULT_VOLUME, now + 2.2);
      updateUI(true);
      // Primer cuenco suave tras 2.5s
      clearTimeout(bowlTimer);
      bowlTimer = setTimeout(() => {
        triggerTibetanBowl();
        scheduleNextBowl();
      }, 2500);
    }).catch(() => {
      attachInstantUnlocker();
    });
  }

  function pauseAmbient() {
    userManuallyPaused = true;
    isPlaying = false;
    clearTimeout(bowlTimer);
    if (audioCtx && masterGain) {
      const now = audioCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(masterGain.gain.value, now);
      masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.45);
      setTimeout(() => {
        if (!isPlaying && audioCtx && audioCtx.state === 'running') {
          audioCtx.suspend().catch(() => {});
        }
      }, 500);
    }
    updateUI(false);
  }

  function toggleAudio() {
    if (isPlaying) {
      pauseAmbient();
    } else {
      startAmbient();
    }
  }

  function init() {
    createWidget();
    bindEvents();
    updateUI(false);
    // Desbloquear suavemente en el primer gesto del usuario (cumple políticas de navegador y nunca asusta)
    attachInstantUnlocker();
  }

  function createWidget() {
    if (document.getElementById('nature-sound-widget')) return;

    const style = document.createElement('style');
    style.id = 'cata-nature-sound-styles';
    style.textContent = `
      .nature-sound-compact-pill {
        position: fixed;
        bottom: 22px;
        left: 22px;
        z-index: 9999;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px;
        background: rgba(247, 243, 233, 0.96);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border: 1.5px solid rgba(116, 136, 115, 0.38);
        border-radius: 9999px;
        box-shadow: 0 8px 24px -4px rgba(30, 28, 16, 0.22), 0 2px 8px rgba(116, 136, 115, 0.15);
        cursor: pointer;
        user-select: none;
        transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.22s ease;
      }

      .nature-sound-compact-pill:hover {
        transform: translateY(-2px) scale(1.03);
        box-shadow: 0 12px 28px -4px rgba(30, 28, 16, 0.28), 0 4px 12px rgba(116, 136, 115, 0.22);
      }

      .nature-pill-circle-left {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        background-color: #4e614e;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition: background-color 0.25s ease;
      }

      .nature-sound-compact-pill.is-paused .nature-pill-circle-left {
        background-color: #748873;
      }

      .nature-bars {
        display: inline-flex;
        align-items: flex-end;
        gap: 2.5px;
        height: 16px;
      }

      .nature-bar {
        width: 3px;
        background: #ffffff;
        border-radius: 2px;
        height: 4px;
        transition: height 0.2s ease;
      }

      .nature-sound-compact-pill.is-playing .nature-bar:nth-child(1) {
        animation: soundBarDance 1.2s ease-in-out infinite alternate;
      }
      .nature-sound-compact-pill.is-playing .nature-bar:nth-child(2) {
        animation: soundBarDance 1.5s ease-in-out 0.25s infinite alternate;
      }
      .nature-sound-compact-pill.is-playing .nature-bar:nth-child(3) {
        animation: soundBarDance 1.05s ease-in-out 0.45s infinite alternate;
      }

      @keyframes soundBarDance {
        0% { height: 3px; }
        100% { height: 15px; }
      }

      .nature-pill-circle-right {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        background-color: rgba(116, 136, 115, 0.18);
        display: flex;
        align-items: center;
        justify-content: center;
        color: #4e614e;
        flex-shrink: 0;
        transition: background-color 0.2s ease, color 0.2s ease, transform 0.15s ease;
      }

      .nature-sound-compact-pill:hover .nature-pill-circle-right {
        background-color: rgba(116, 136, 115, 0.28);
      }

      .nature-pill-circle-right svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
      }

      @media (max-width: 768px) {
        .nature-sound-compact-pill {
          bottom: 16px;
          left: 16px;
          padding: 4px;
          gap: 5px;
        }
        .nature-pill-circle-left,
        .nature-pill-circle-right {
          width: 35px;
          height: 35px;
        }
      }
    `;
    document.head.appendChild(style);

    widgetEl = document.createElement('div');
    widgetEl.className = 'nature-sound-compact-pill is-paused';
    widgetEl.id = 'nature-sound-widget';
    widgetEl.setAttribute('role', 'button');
    widgetEl.setAttribute('tabindex', '0');
    widgetEl.setAttribute('aria-label', 'Agua y Cuenco Tibetano: Clic para activar sonido sutil');
    widgetEl.setAttribute('title', '💧 Agua & Cuenco Tibetano · Sonido sutil de calma');

    widgetEl.innerHTML = `
      <div class="nature-pill-circle-left" id="natureCircleLeft">
        <div class="nature-bars">
          <span class="nature-bar"></span>
          <span class="nature-bar"></span>
          <span class="nature-bar"></span>
        </div>
      </div>
      <div class="nature-pill-circle-right" id="natureCircleRight">
        <svg id="natureIconPause" viewBox="0 0 24 24" style="display: none;">
          <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
        </svg>
        <svg id="natureIconPlay" viewBox="0 0 24 24" style="display: block; margin-left: 2px;">
          <path d="M8 5v14l11-7z"/>
        </svg>
      </div>
    `;

    document.body.appendChild(widgetEl);
  }

  function bindEvents() {
    function handleToggle(e) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      toggleAudio();
    }

    widgetEl.addEventListener('click', handleToggle);
    widgetEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        handleToggle(e);
      }
    });
  }

  function updateUI(playing) {
    if (!widgetEl) return;
    const pauseIcon = document.getElementById('natureIconPause');
    const playIcon = document.getElementById('natureIconPlay');

    if (playing) {
      widgetEl.classList.remove('is-paused');
      widgetEl.classList.add('is-playing');
      widgetEl.setAttribute('aria-label', 'Agua y Cuenco Tibetano: Clic para pausar');
      widgetEl.setAttribute('title', '💧 Agua & Cuenco Tibetano · Clic para pausar');
      if (pauseIcon) pauseIcon.style.display = 'block';
      if (playIcon) playIcon.style.display = 'none';
    } else {
      widgetEl.classList.remove('is-playing');
      widgetEl.classList.add('is-paused');
      widgetEl.setAttribute('aria-label', 'Agua y Cuenco Tibetano: Clic para reproducir');
      widgetEl.setAttribute('title', '💧 Agua & Cuenco Tibetano · Clic para activar');
      if (pauseIcon) pauseIcon.style.display = 'none';
      if (playIcon) playIcon.style.display = 'block';
    }
  }

  function attachInstantUnlocker() {
    const events = ['pointerdown', 'click', 'touchstart', 'keydown'];

    function unlock(ev) {
      // No auto-iniciar si el clic fue directamente en el widget (el propio widget maneja toggle)
      if (widgetEl && ev && widgetEl.contains(ev.target)) {
        cleanup();
        return;
      }
      if (!userManuallyPaused && !isPlaying) {
        startAmbient();
      }
      cleanup();
    }

    function cleanup() {
      events.forEach((evt) => {
        window.removeEventListener(evt, unlock, true);
      });
    }

    events.forEach((evt) => {
      window.addEventListener(evt, unlock, { capture: true, once: true, passive: true });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
