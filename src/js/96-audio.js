// ---------------------------------------------------------------------------
// Procedural WebAudio: underwater bed, drone, bubbles, boost and chimes
// ---------------------------------------------------------------------------
const AUDIO = { ctx: null, master: null, muted: false, nodes: {}, bubbleTimer: 0, cave: 0, started: false, boostLatch: false };

function initAudio() {
  if (AUDIO.ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try {
    const ctx = new AC();
    AUDIO.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.82;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.05; comp.release.value = 0.3;
    master.connect(comp); comp.connect(ctx.destination);
    AUDIO.master = master;
    AUDIO.nodes.master = master;

    // noise buffer
    const len = ctx.sampleRate * 3;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.03 * w) / 1.03;
      d[i] = last * 3.2 + w * 0.15;
    }
    AUDIO.noiseBuf = buf;

    // muffled bed
    const noise = ctx.createBufferSource();
    noise.buffer = buf; noise.loop = true;
    const bedFilter = ctx.createBiquadFilter();
    bedFilter.type = 'lowpass'; bedFilter.frequency.value = 340; bedFilter.Q.value = 0.5;
    const bedGain = ctx.createGain(); bedGain.gain.value = 0.17;
    noise.connect(bedFilter); bedFilter.connect(bedGain); bedGain.connect(master);
    noise.start();
    // slow swell LFO
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.055;
    lfo.connect(lfoGain); lfoGain.connect(bedGain.gain); lfo.start();

    // low drone pad
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass'; droneFilter.frequency.value = 230; droneFilter.Q.value = 0.7;
    const droneGain = ctx.createGain(); droneGain.gain.value = 0.1;
    droneFilter.connect(droneGain); droneGain.connect(master);
    for (const [freq, type, gain] of [[55, 'sine', 0.5], [82.4, 'triangle', 0.2], [110.3, 'sine', 0.2], [164.8, 'sine', 0.07]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g); g.connect(droneFilter); o.start();
    }
    const dLfo = ctx.createOscillator(); dLfo.frequency.value = 0.045;
    const dLfoG = ctx.createGain(); dLfoG.gain.value = 0.035;
    dLfo.connect(dLfoG); dLfoG.connect(droneGain.gain); dLfo.start();

    // cave shimmer
    const shimmerGain = ctx.createGain(); shimmerGain.gain.value = 0;
    shimmerGain.connect(master);
    for (const [freq, gain, rate] of [[659.25, 0.5, 0.13], [987.77, 0.28, 0.17], [1318.5, 0.12, 0.11], [329.63, 0.4, 0.09]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = gain;
      const l = ctx.createOscillator(); l.frequency.value = rate;
      const lg = ctx.createGain(); lg.gain.value = gain * 0.6;
      l.connect(lg); lg.connect(g.gain); l.start();
      o.connect(g); g.connect(shimmerGain); o.start();
    }
    Object.assign(AUDIO.nodes, { bedFilter, bedGain, droneGain, droneFilter, shimmerGain });
    return true;
  } catch (err) {
    console.warn('Audio unavailable', err);
    AUDIO.ctx = null;
    return false;
  }
}

function startAudio() {
  if (!initAudio()) return;
  AUDIO.started = true;
  if (AUDIO.ctx.state === 'suspended') AUDIO.ctx.resume().catch(() => {});
}

function setAudioCave(amount) {
  AUDIO.cave = amount;
  const ctx = AUDIO.ctx, n = AUDIO.nodes;
  if (!ctx || !n.bedFilter) return;
  const t = ctx.currentTime;
  n.bedFilter.frequency.setTargetAtTime(lerp(340, 170, amount), t, 0.4);
  n.bedGain.gain.setTargetAtTime(lerp(0.17, 0.12, amount), t, 0.4);
  n.droneGain.gain.setTargetAtTime(lerp(0.1, 0.16, amount), t, 0.4);
  n.shimmerGain.gain.setTargetAtTime(0.045 * amount, t, 0.6);
}

function toggleAudio() {
  if (!AUDIO.ctx) { initAudio(); if (!AUDIO.ctx) return; if (DIVE.started) startAudio(); }
  AUDIO.muted = !AUDIO.muted;
  const btn = document.getElementById('btn-audio');
  if (btn) {
    btn.textContent = AUDIO.muted ? 'Sound off' : 'Sound on';
    btn.classList.toggle('is-off', AUDIO.muted);
  }
  try { AUDIO.master.gain.setTargetAtTime(AUDIO.muted ? 0 : 0.82, AUDIO.ctx.currentTime, 0.08); } catch (err) { /* ignore */ }
}

function audioBubble() {
  const ctx = AUDIO.ctx;
  if (!ctx || AUDIO.muted || ctx.state !== 'running') return;
  try {
    const t = ctx.currentTime;
    const n = 1 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      const f0 = 320 + Math.random() * 400, f1 = f0 * (1.7 + Math.random() * 0.8);
      const st = t + i * 0.07 + Math.random() * 0.03;
      o.frequency.setValueAtTime(f0, st);
      o.frequency.exponentialRampToValueAtTime(f1, st + 0.085);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.exponentialRampToValueAtTime(0.028, st + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.12);
      o.connect(g); g.connect(AUDIO.master);
      o.start(st); o.stop(st + 0.14);
    }
  } catch (err) { /* ignore */ }
}

function audioBoost() {
  const ctx = AUDIO.ctx;
  if (!ctx || AUDIO.muted || ctx.state !== 'running') return;
  try {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = AUDIO.noiseBuf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = 'bandpass'; filt.Q.value = 0.9;
    filt.frequency.setValueAtTime(260, t); filt.frequency.exponentialRampToValueAtTime(680, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    src.connect(filt); filt.connect(g); g.connect(AUDIO.master);
    src.start(t); src.stop(t + 0.75);
  } catch (err) { /* ignore */ }
}

function audioChime() {
  const ctx = AUDIO.ctx;
  if (!ctx || AUDIO.muted || ctx.state !== 'running') return;
  try {
    const t = ctx.currentTime;
    [392.0, 523.25, 659.25, 783.99].forEach((f, i) => {
      for (const [mult, gain, type] of [[1, 0.055, 'sine'], [2, 0.018, 'sine'], [3.01, 0.007, 'triangle']]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = f * mult;
        const st = t + i * 0.14;
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(gain, st + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, st + 1.9 + i * 0.2);
        o.connect(g); g.connect(AUDIO.master);
        o.start(st); o.stop(st + 2.4);
      }
    });
  } catch (err) { /* ignore */ }
}

function updateAudio(dt) {
  if (!AUDIO.ctx || !AUDIO.started) return;
  AUDIO.bubbleTimer -= dt;
  if (AUDIO.bubbleTimer <= 0) {
    AUDIO.bubbleTimer = 0.9 + Math.random() * 2.4;
    audioBubble();
  }
}
