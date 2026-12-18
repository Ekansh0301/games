// Procedural Web Audio: sound effects plus a light generative music bed. No audio files.

const MUSIC_BPM = 84;
const STEP_SECONDS = 60 / MUSIC_BPM / 2; // eighth notes
// A minor, F, C, G: pad chord tones + bass root (Hz)
const PROGRESSION = [
  { root: 110.0, chord: [220.0, 261.63, 329.63] },
  { root: 87.31, chord: [174.61, 220.0, 261.63] },
  { root: 130.81, chord: [261.63, 329.63, 392.0] },
  { root: 98.0, chord: [196.0, 246.94, 293.66] }
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.music = null;
    this.noiseBuffer = null;
    this.volumes = { master: 0.8, music: 0.5, sfx: 0.9 };
    this.muted = false;

    this.boostNode = null;
    this.boostGain = null;
    this.boostStopTimer = 0;

    this.musicTimer = 0;
    this.musicStep = 0;
    this.nextStepTime = 0;
    this.intensity = 0;
    this.ducked = false;
    this.lastExplosion = 0;
  }

  /** Create or resume the context. Must be called from a user gesture at least once. */
  unlock() {
    if (!this.ctx) {
      try {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.sfx = this.ctx.createGain();
        this.music = this.ctx.createGain();
        this.sfx.connect(this.master);
        this.music.connect(this.master);
        this.master.connect(this.ctx.destination);
        this._createNoiseBuffer();
        this._applyVolumes(true);
        this._startMusicScheduler();
      } catch (err) {
        console.warn('Web Audio unavailable:', err);
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolumes({ master, music, sfx, muted }) {
    this.volumes = { master, music, sfx };
    this.muted = !!muted;
    this._applyVolumes(false);
  }

  _applyVolumes(immediate) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (param, value) => {
      if (immediate) param.setValueAtTime(value, t);
      else param.setTargetAtTime(value, t, 0.03);
    };
    set(this.master.gain, this.muted ? 0 : this.volumes.master);
    set(this.sfx.gain, this.volumes.sfx);
    set(this.music.gain, this.volumes.music * (this.ducked ? 0.35 : 1) * 0.55);
  }

  /** Lower the music (pause menu) without stopping it. */
  duckMusic(on) {
    this.ducked = on;
    this._applyVolumes(false);
  }

  setIntensity(value) {
    this.intensity = Math.max(0, Math.min(1, value));
  }

  _createNoiseBuffer() {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * 1.5);
    const buffer = this.ctx.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  // ---------------------------------------------------------------------------
  // Building blocks
  // ---------------------------------------------------------------------------
  _tone({ type = 'sine', from, to = null, delay = 0, dur, vol, attack = 0, filter = null, dest = this.sfx }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);

    if (attack > 0) {
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + attack);
    } else {
      gain.gain.setValueAtTime(vol, t);
    }
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    let head = osc;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter.type;
      f.frequency.value = filter.freq;
      f.Q.value = filter.q || 1;
      osc.connect(f);
      head = f;
    }
    head.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  _noise({ filterType, from, to, q = 1, delay = 0, dur, vol, attack = 0, loop = false, dest = this.sfx }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = loop;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const gain = ctx.createGain();
    if (attack > 0) {
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(vol, t + attack);
    } else {
      gain.gain.setValueAtTime(vol, t);
    }
    if (!loop) gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t);
    if (!loop) src.stop(t + dur + 0.03);
    return { src, gain };
  }

  // ---------------------------------------------------------------------------
  // Sound effects
  // ---------------------------------------------------------------------------
  playLaser(isTriple = false) {
    if (!this.ready) return;
    this._tone({
      type: isTriple ? 'sawtooth' : 'triangle',
      from: isTriple ? 1120 : 880,
      to: 160,
      dur: 0.14,
      vol: isTriple ? 0.13 : 0.11,
      filter: { type: 'bandpass', freq: 1800, q: 1.6 }
    });
  }

  playEnemyLaser() {
    if (!this.ready) return;
    this._tone({ type: 'sawtooth', from: 420, to: 110, dur: 0.17, vol: 0.06 });
  }

  playExplosion(scale = 1) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (now - this.lastExplosion < 0.035) return; // avoid stacking dozens of voices in one frame
    this.lastExplosion = now;
    const dur = Math.min(0.75, 0.32 + scale * 0.18);
    this._noise({ filterType: 'lowpass', from: 950, to: 75, dur, vol: Math.min(0.26, 0.16 * scale) });
    this._tone({ from: 125, to: 28, dur: dur * 0.9, vol: Math.min(0.28, 0.18 * scale) });
  }

  playRing(combo = 1) {
    if (!this.ready) return;
    const pitch = Math.min(1.6, 1 + (combo - 1) * 0.08);
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this._tone({ from: freq * pitch, delay: i * 0.045, dur: 0.28, vol: 0.11, attack: 0.015 });
    });
  }

  playPowerup() {
    if (!this.ready) return;
    [440, 554.37, 659.25, 880, 1108.73].forEach((freq, i) => {
      this._tone({ type: 'triangle', from: freq, delay: i * 0.04, dur: 0.22, vol: 0.1 });
    });
  }

  playHit() {
    if (!this.ready) return;
    this.playExplosion(0.85);
    [0, 0.11].forEach((delay) => {
      this._tone({ type: 'square', from: 290, to: 190, delay, dur: 0.1, vol: 0.075 });
    });
  }

  /** Quick confirm tick when a player bolt lands. */
  playTick() {
    if (!this.ready) return;
    this._tone({ type: 'square', from: 1500, to: 900, dur: 0.04, vol: 0.035 });
  }

  /** Low-shield alarm beep. */
  playWarning() {
    if (!this.ready) return;
    this._tone({ type: 'square', from: 520, dur: 0.12, vol: 0.05 });
    this._tone({ type: 'square', from: 520, delay: 0.16, dur: 0.12, vol: 0.05 });
  }

  playCloseCall() {
    if (!this.ready) return;
    this._noise({ filterType: 'highpass', from: 1200, to: 3200, dur: 0.18, vol: 0.07, attack: 0.04 });
  }

  playRoll() {
    if (!this.ready) return;
    this._noise({ filterType: 'bandpass', from: 240, to: 1450, q: 3.2, dur: 0.18, vol: 0.16, attack: 0.12 });
    this._noise({ filterType: 'bandpass', from: 1450, to: 220, q: 3.2, delay: 0.18, dur: 0.26, vol: 0.09 });
  }

  playSectorUp() {
    if (!this.ready) return;
    [261.63, 392.0, 523.25, 659.25].forEach((freq, i) => {
      this._tone({ type: 'triangle', from: freq, delay: i * 0.06, dur: 0.55, vol: 0.08 });
    });
  }

  startBoostLoop() {
    if (!this.ready || this.boostNode) return;
    clearTimeout(this.boostStopTimer);
    const { src, gain } = this._noise({
      filterType: 'bandpass', from: 340, to: 760, q: 2, dur: 0.35, vol: 0.11, attack: 0.18, loop: true
    });
    this.boostNode = src;
    this.boostGain = gain;
  }

  stopBoostLoop() {
    if (!this.boostNode || !this.ctx) return;
    const node = this.boostNode;
    const gain = this.boostGain;
    this.boostNode = null;
    this.boostGain = null;
    try {
      const now = this.ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      node.stop(now + 0.14);
    } catch (_) {
      /* node already stopped */
    }
  }

  // ---------------------------------------------------------------------------
  // Generative music: slow pads, a bass pulse, and sparse arpeggios.
  // Scheduled ahead of time from a timer so it survives frame hitches.
  // ---------------------------------------------------------------------------
  _startMusicScheduler() {
    this.nextStepTime = this.ctx.currentTime + 0.1;
    this.musicStep = 0;
    this.musicTimer = setInterval(() => this._scheduleMusic(), 200);
  }

  _scheduleMusic() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    while (this.nextStepTime < this.ctx.currentTime + 0.6) {
      this._scheduleStep(this.musicStep, this.nextStepTime);
      this.nextStepTime += STEP_SECONDS;
      this.musicStep++;
    }
  }

  _scheduleStep(step, when) {
    const bar = Math.floor(step / 8) % PROGRESSION.length;
    const inBar = step % 8;
    const { root, chord } = PROGRESSION[bar];
    const ctx = this.ctx;
    const delay = Math.max(0, when - ctx.currentTime);

    if (inBar === 0) {
      chord.forEach((freq) => {
        this._tone({
          type: 'triangle', from: freq, delay, dur: STEP_SECONDS * 8, vol: 0.05, attack: 0.9,
          filter: { type: 'lowpass', freq: 900, q: 0.7 }, dest: this.music
        });
      });
    }

    const bassHit = inBar === 0 || inBar === 4 || (this.intensity > 0.35 && inBar % 2 === 0);
    if (bassHit) {
      this._tone({ from: root, delay, dur: STEP_SECONDS * 1.6, vol: 0.12, attack: 0.01, dest: this.music });
    }

    if (Math.random() < 0.22 + this.intensity * 0.4) {
      const note = chord[Math.floor(Math.random() * chord.length)] * (Math.random() < 0.5 ? 2 : 4);
      this._tone({ type: 'sine', from: note, delay, dur: 0.6, vol: 0.035, attack: 0.01, dest: this.music });
    }
  }
}
