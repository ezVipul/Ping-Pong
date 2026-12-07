import { SHOT_TYPES } from '../constants.js';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.ambienceNode = null;
    this.ambienceGain = null;
    this.muted = false;
    this.initialized = false;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.82;
    this.masterGain.connect(this.ctx.destination);

    // Pre-generate 2s reusable pink-tinted noise buffer
    const length = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.96300 * b1 + white * 0.2965164;
      b2 = 0.57000 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
    }

    this.startAmbience();
    this.initialized = true;
  }

  startAmbience() {
    if (!this.ctx || !this.noiseBuffer || this.ambienceNode) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.value = 0.032;

    src.connect(filter);
    filter.connect(this.ambienceGain);
    this.ambienceGain.connect(this.masterGain);
    src.start();
    this.ambienceNode = src;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.82, this.ctx.currentTime, 0.03);
    }
  }

  createPanner(panX) {
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, panX * 0.65));
      panner.connect(this.masterGain);
      return panner;
    }
    return this.masterGain;
  }

  playRacketHit(speedMs = 12, shotType = SHOT_TYPES.DRIVE, panX = 0) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const out = this.createPanner(panX);

    const intensity = Math.max(0.25, Math.min(1.2, speedMs / 18));
    const isSmash = shotType === SHOT_TYPES.SMASH;
    const isTopspin = shotType === SHOT_TYPES.TOPSPIN;
    const isChop = shotType === SHOT_TYPES.CHOP;

    // 1. Hollow 5-ply wood + blade resonance knock
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = isSmash ? 1050 : isChop ? 640 : 840;
    osc.frequency.setValueAtTime(baseFreq * (0.95 + Math.random() * 0.1), now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.036);

    gain.gain.setValueAtTime(0.32 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.045);

    // 2. Crisp rubber transient snap / brush
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isTopspin ? 3400 : isSmash ? 2600 : 2100;
      bp.Q.value = isTopspin ? 2.4 : 1.4;

      const nGain = this.ctx.createGain();
      const dur = isTopspin ? 0.065 : 0.032;
      nGain.gain.setValueAtTime((isTopspin ? 0.42 : 0.34) * intensity, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      nSrc.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      nSrc.start(now, Math.random() * 0.8, dur + 0.01);
    }
  }

  playTableBounce(impactSpeed = 4.5, panX = 0, isEdge = false) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const out = this.createPanner(panX);
    const vol = Math.max(0.14, Math.min(0.95, impactSpeed / 6.5));

    // Characteristic ABS 40+ ball "pock" harmonic pair
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'triangle';
    const f1 = isEdge ? 1950 : 1420 + Math.random() * 90;
    const f2 = isEdge ? 3850 : 2920 + Math.random() * 140;

    osc1.frequency.setValueAtTime(f1, now);
    osc1.frequency.exponentialRampToValueAtTime(f1 * 0.72, now + 0.025);
    osc2.frequency.setValueAtTime(f2, now);
    osc2.frequency.exponentialRampToValueAtTime(f2 * 0.65, now + 0.018);

    gain.gain.setValueAtTime(0.28 * vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(out);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.03);
    osc2.stop(now + 0.03);
  }

  playNetClip(intensity = 0.6, panX = 0) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const out = this.createPanner(panX);

    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 2.8;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.25 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      src.start(now, Math.random() * 0.5, 0.08);
    }
  }

  playFloorBounce(impactSpeed = 3.5, panX = 0) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const out = this.createPanner(panX);
    const vol = Math.max(0.06, Math.min(0.4, impactSpeed / 8));

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.045);

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playCrowdReaction(intensity = 0.75) {
    if (!this.initialized || this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const dur = 1.4 + intensity * 1.1;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(950, now);
    bp.frequency.linearRampToValueAtTime(1450, now + 0.3);
    bp.frequency.linearRampToValueAtTime(850, now + dur);
    bp.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22 * intensity, now + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  playPointChime(wonByPlayer1 = true) {
    if (!this.initialized || this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = wonByPlayer1 ? [587.33, 880] : [440, 392];

    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + idx * 0.08;
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  dispose() {
    if (this.ambienceNode) {
      try {
        this.ambienceNode.stop();
      } catch {
        // already stopped
      }
      this.ambienceNode = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      this.ctx.close().catch(() => {});
    }
    this.initialized = false;
  }
}
