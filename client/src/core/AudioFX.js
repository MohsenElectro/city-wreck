/**
 * Procedural Web Audio API synthesizer for engine, nitro, drift, impacts, and UI cues.
 * Zero external audio assets required.
 */
const ENGINES = {
  speedster: { idle: 48, range: 107, gears: 6, harmonic: 2, filter: 1.3 },
  bruiser: { idle: 40, range: 93, gears: 5, harmonic: 2, filter: 0.94 },
  juggernaut: { idle: 32, range: 74, gears: 4, harmonic: 2, filter: 0.72 }
};

export class AudioFX {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._muted = false;
    this._unlocked = false;

    this._engineOsc1 = null;
    this._engineOsc2 = null;
    this._engineGain = null;
    this._engineFilter = null;

    this._noiseBuffer = null;
    this._driftGain = null;
    this._driftFilter = null;
  }

  /**
   * Unlock and initialize the AudioContext on first user gesture.
   */
  unlock() {
    if (this._unlocked) {
      if (this._ctx && this._ctx.state === 'suspended') {
        this._ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this._ctx = new AudioCtx();
    this._masterGain = this._ctx.createGain();
    this._masterGain.gain.value = this._muted ? 0 : 0.45;
    this._masterGain.connect(this._ctx.destination);

    // Pre-generate white noise buffer for impacts, explosions, and tire screech.
    const length = this._ctx.sampleRate * 1.5;
    this._noiseBuffer = this._ctx.createBuffer(1, length, this._ctx.sampleRate);
    const data = this._noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Dual-oscillator engine hum
    this._engineOsc1 = this._ctx.createOscillator();
    this._engineOsc2 = this._ctx.createOscillator();
    this._engineOsc1.type = 'triangle';
    this._engineOsc2.type = 'sine';
    this._engineOsc1.frequency.value = 55;
    this._engineOsc2.frequency.value = 110;

    this._engineFilter = this._ctx.createBiquadFilter();
    this._engineFilter.type = 'lowpass';
    this._engineFilter.frequency.value = 320;

    this._engineGain = this._ctx.createGain();
    this._engineGain.gain.value = 0.0;

    this._engineOsc1.connect(this._engineFilter);
    const overtone = this._ctx.createGain();
    overtone.gain.value = 0.29;
    this._engineOsc2.connect(overtone);
    overtone.connect(this._engineFilter);
    this._engineFilter.connect(this._engineGain);
    this._engineGain.connect(this._masterGain);

    this._engineOsc1.start();
    this._engineOsc2.start();

    // Continuous filtered noise for tire drift
    const driftSource = this._ctx.createBufferSource();
    driftSource.buffer = this._noiseBuffer;
    driftSource.loop = true;

    this._driftFilter = this._ctx.createBiquadFilter();
    this._driftFilter.type = 'bandpass';
    this._driftFilter.frequency.value = 1100;
    this._driftFilter.Q.value = 2.8;

    this._driftGain = this._ctx.createGain();
    this._driftGain.gain.value = 0;

    driftSource.connect(this._driftFilter);
    this._driftFilter.connect(this._driftGain);
    this._driftGain.connect(this._masterGain);
    driftSource.start();

    this._unlocked = true;
  }

  stopEngine() {
    if (!this._unlocked || !this._driving) return;
    this._driving = false;
    this.gear = 0;
    const now = this._ctx.currentTime;
    for (const node of [this._engineGain, this._driftGain]) {
      node.gain.setTargetAtTime(0, now, 0.015);
    }
  }

  /**
   * Update continuous engine and drift sound parameters.
   * @param {number} speedRatio - 0..1+
   * @param {boolean} nitroActive
   * @param {boolean} drifting
   */
  updateEngine(speedRatio = 0, nitroActive = false, drifting = false, model = 'bruiser') {
    if (!this._unlocked || !this._ctx || !this._engineGain) return;
    const now = this._ctx.currentTime;
    this._driving = true;
    const r = Math.max(0, Math.min(1.4, speedRatio));
    const engine = ENGINES[model] || ENGINES.bruiser;
    const stage = r * engine.gears;
    if (!this.gear || this.model !== model) {
      this.model = model;
      this.gear = Math.min(engine.gears, 1 + Math.floor(stage));
      this.shiftUntil = 0;
    } else if (now >= this.shiftUntil) {
      const up = stage >= this.gear && this.gear < engine.gears;
      const down = stage < this.gear - 1.22 && this.gear > 1;
      if (up || down) {
        this.gear += up ? 1 : -1;
        this.shiftUntil = now + 0.22;
      }
    }
    const rpm = Math.max(0, Math.min(1.15, stage - this.gear + 1));
    const rev = this.gear === 1 ? rpm : 0.7 + 0.3 * rpm;
    const dip = now < this.shiftUntil ? 0.85 : 1;
    const baseFreq = engine.idle + rev * engine.range + (nitroActive ? 12 : 0);

    this._engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.085);
    this._engineOsc2.frequency.setTargetAtTime(baseFreq * engine.harmonic, now, 0.085);
    this._engineFilter.frequency.setTargetAtTime(engine.filter * (280 + rev * 900 + (nitroActive ? 600 : 0)), now, 0.05);
    this._engineGain.gain.setTargetAtTime(dip * (0.05 + r * 0.075 + (nitroActive ? 0.025 : 0)), now, 0.05);

    if (this._driftGain) {
      const targetDrift = drifting && r > 0.12 ? Math.min(0.16, 0.05 + r * 0.08) : 0;
      this._driftGain.gain.setTargetAtTime(targetDrift, now, 0.05);
    }
  }

  /**
   * Play a collision impact sound scaled by severity (0..1+).
   * @param {number} [severity=0.5]
   */
  playImpact(severity = 0.5) {
    if (!this._unlocked || !this._ctx || !this._noiseBuffer) return;
    const s = Math.max(0.15, Math.min(1.5, severity));
    const now = this._ctx.currentTime;

    const src = this._ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = this._ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520 + s * 400, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.22);

    const gain = this._ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.6, 0.18 + s * 0.28), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._masterGain);
    src.start(now);
    src.stop(now + 0.25);
  }

  /**
   * Play a heavy wreck explosion sound.
   */
  playExplosion() {
    if (!this._unlocked || !this._ctx || !this._noiseBuffer) return;
    const now = this._ctx.currentTime;

    const src = this._ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = this._ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 0.75);

    const gain = this._ctx.createGain();
    gain.gain.setValueAtTime(0.75, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._masterGain);
    src.start(now);
    src.stop(now + 0.82);

    const sub = this._ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.55);

    const subGain = this._ctx.createGain();
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    sub.connect(subGain);
    subGain.connect(this._masterGain);
    sub.start(now);
    sub.stop(now + 0.62);
  }

  /**
   * Play race countdown beep.
   * @param {boolean} [isGo=false]
   */
  playCountdown(isGo = false) {
    if (!this._unlocked || !this._ctx) return;
    const now = this._ctx.currentTime;
    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    if (isGo) {
      osc.frequency.exponentialRampToValueAtTime(1174, now + 0.18);
    }

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.36 : 0.18));

    osc.connect(gain);
    gain.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.38 : 0.2));
  }

  /**
   * Play a bright pickup/checkpoint chime.
   */
  playPickup() {
    if (!this._unlocked || !this._ctx) return;
    const now = this._ctx.currentTime;
    const osc = this._ctx.createOscillator();
    const gain = this._ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now);
    osc.frequency.setValueAtTime(783.99, now + 0.07);
    osc.frequency.setValueAtTime(1046.5, now + 0.14);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  /**
   * Mute or unmute all audio output.
   * @param {boolean} muted
   */
  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this._masterGain && this._ctx) {
      this._masterGain.gain.setTargetAtTime(this._muted ? 0 : 0.45, this._ctx.currentTime, 0.02);
    }
  }

  /**
   * Toggle mute state, unlocking AudioContext if needed.
   * @returns {boolean} new muted state
   */
  toggleMute() {
    this.unlock();
    this.setMuted(!this._muted);
    return this._muted;
  }
}
