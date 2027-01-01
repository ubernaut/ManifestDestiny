// Lightweight procedural WebAudio synth (zero external audio files).
// Gracefully degrades to silent no-op if AudioContext is unavailable or muted.

export function createAudioSynth() {
  let ctx = null;
  let muted = false;
  let miningOsc = null;
  let miningGain = null;
  let thrustOsc = null;
  let thrustFilter = null;
  let thrustGain = null;
  let windSource = null;
  let windFilter = null;
  let windGain = null;

  function resetNodes() {
    miningOsc = null;
    miningGain = null;
    thrustOsc = null;
    thrustFilter = null;
    thrustGain = null;
    windSource = null;
    windFilter = null;
    windGain = null;
  }

  function ensureCtx() {
    if (muted || typeof window === 'undefined') return null;
    if (ctx && ctx.state === 'closed') {
      ctx = null;
      resetNodes();
    }
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freqStart, freqEnd, durationS, gainPeak = 0.08, type = 'sine') {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + durationS);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durationS);
    osc.connect(g).connect(c.destination);
    osc.start(now);
    osc.stop(now + durationS + 0.02);
  }

  function setMiningHum(active) {
    if (!active || muted) {
      if (miningGain && ctx) {
        miningGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06);
      }
      return;
    }
    const c = ensureCtx();
    if (!c) return;
    if (!miningOsc) {
      miningOsc = c.createOscillator();
      miningGain = c.createGain();
      miningOsc.type = 'sawtooth';
      miningOsc.frequency.value = 92;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      miningGain.gain.value = 0.0001;
      miningOsc.connect(filter).connect(miningGain).connect(c.destination);
      miningOsc.start();
    }
    miningGain.gain.setTargetAtTime(0.032, c.currentTime, 0.08);
  }

  function setThrustRumble(intensity, { nuclear = false } = {}) {
    const level = typeof intensity === 'boolean'
      ? (intensity ? 0.7 : 0)
      : Math.max(0, Math.min(1, Number(intensity) || 0));
    if (level <= 0.02 || muted) {
      if (thrustGain && ctx) {
        thrustGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
      }
      return;
    }
    const c = ensureCtx();
    if (!c) return;
    if (!thrustOsc) {
      thrustOsc = c.createOscillator();
      thrustFilter = c.createBiquadFilter();
      thrustGain = c.createGain();
      thrustOsc.type = 'triangle';
      thrustOsc.frequency.value = 54;
      thrustFilter.type = 'lowpass';
      thrustFilter.frequency.value = 140;
      thrustGain.gain.value = 0.0001;
      thrustOsc.connect(thrustFilter).connect(thrustGain).connect(c.destination);
      thrustOsc.start();
    }
    thrustOsc.frequency.setTargetAtTime(nuclear ? (64 + level * 38) : (46 + level * 26), c.currentTime, 0.08);
    thrustFilter.frequency.setTargetAtTime(nuclear ? (190 + level * 140) : (120 + level * 80), c.currentTime, 0.08);
    thrustGain.gain.setTargetAtTime(0.012 + level * 0.032, c.currentTime, 0.07);
  }

  function setWindAmbience(windSpeedMS = 0, rhoKgM3 = 0) {
    const spd = Number(windSpeedMS) || 0;
    const rho = Number(rhoKgM3) || 0;
    if (muted || spd <= 0.5 || rho <= 0.005) {
      if (windGain && ctx) {
        windGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
      }
      return;
    }
    const c = ensureCtx();
    if (!c) return;
    try {
      if (!windSource) {
        const len = Math.max(1024, Math.floor(c.sampleRate * 2));
        const buf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i += 1) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.04 * white) / 1.04;
          data[i] = last * 3.0;
        }
        windSource = c.createBufferSource();
        windSource.buffer = buf;
        windSource.loop = true;
        windFilter = c.createBiquadFilter();
        windFilter.type = 'bandpass';
        windFilter.Q.value = 1.4;
        windGain = c.createGain();
        windGain.gain.value = 0.0001;
        windSource.connect(windFilter).connect(windGain).connect(c.destination);
        windSource.start();
      }
      const cutoff = 160 + Math.min(26, spd) * 18;
      const gain = Math.min(0.026, 0.004 + Math.log10(1 + rho) * 0.011 + spd * 0.00035);
      windFilter.frequency.setTargetAtTime(cutoff, c.currentTime, 0.15);
      windGain.gain.setTargetAtTime(gain, c.currentTime, 0.18);
    } catch {
      /* ignore WebAudio buffer errors in restricted environments */
    }
  }

  return Object.freeze({
    playBigBangPulse: () => tone(110, 38, 0.65, 0.07, 'triangle'),
    playMoteSelectPing: () => tone(620, 880, 0.14, 0.045, 'sine'),
    playWarpWhoosh: () => tone(240, 85, 0.42, 0.048, 'triangle'),
    playNebulaSettleChime: () => {
      tone(330, 440, 0.35, 0.05, 'sine');
      setTimeout(() => tone(495, 660, 0.45, 0.04, 'sine'), 110);
    },
    playBuildSuccess: () => {
      tone(440, 587, 0.16, 0.055, 'triangle');
      setTimeout(() => tone(659, 880, 0.22, 0.045, 'triangle'), 90);
    },
    playBuildBlocked: () => tone(190, 125, 0.22, 0.06, 'sawtooth'),
    setMiningHum,
    setThrustRumble,
    setWindAmbience,
    setMuted(next) {
      muted = Boolean(next);
      if (muted) {
        setMiningHum(false);
        setThrustRumble(false);
        setWindAmbience(0, 0);
      }
    },
    isMuted: () => muted,
    dispose() {
      muted = true;
      for (const node of [miningOsc, thrustOsc, windSource]) {
        if (!node) continue;
        try { node.stop?.(); } catch { /* ignore */ }
        try { node.disconnect?.(); } catch { /* ignore */ }
      }
      if (ctx) {
        try { ctx.close?.().catch?.(() => {}); } catch { /* ignore */ }
        ctx = null;
      }
      resetNodes();
    }
  });
}
