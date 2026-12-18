// Procedural Web Audio: footsteps, seam chimes, switch hum, fanfare and a soft
// ambient pad. No audio files are loaded, so everything works offline.
//
// Bus layout:  sfx ─┐
//              music ┴─> master ─> destination

const CHORDS = [
  [110.0, 164.81, 246.94, 329.63],   // Am(add9)-ish
  [87.31, 130.81, 220.0, 329.63],    // Fmaj7
  [130.81, 196.0, 293.66, 329.63],   // Cmaj9
  [98.0, 146.83, 246.94, 293.66]     // Gsus-ish
];
const CHORD_SECONDS = 8;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.music = null;
    this.volumes = { master: 0.8, music: 0.5, sfx: 0.9, muted: false };
    this.padVoices = [];
    this.padTimer = null;
    this.chordIndex = 0;
    this.wantsContext = false;
  }

  /** Create/resume the context. Safe to call on every user gesture. */
  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.sfx = this.ctx.createGain();
        this.music = this.ctx.createGain();
        this.sfx.connect(this.master);
        this.music.connect(this.master);
        this.master.connect(this.ctx.destination);
        this.applyVolumes(true);
        this.startPad();
      }
      this.wantsContext = true;
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch (err) {
      // Audio is optional; fail silently.
    }
  }

  /** Called when the tab is hidden/shown so audio never plays in the background. */
  setBackgrounded(hidden) {
    if (!this.ctx) return;
    try {
      if (hidden) {
        this.ctx.suspend().catch(() => {});
      } else if (this.wantsContext) {
        this.ctx.resume().catch(() => {});
      }
    } catch (err) {
      // ignore
    }
  }

  setVolumes(volumes) {
    Object.assign(this.volumes, volumes);
    this.applyVolumes(false);
  }

  get muted() {
    return this.volumes.muted;
  }

  applyVolumes(immediate) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = this.volumes;
    const set = (node, value) => {
      if (immediate) node.gain.setValueAtTime(value, t);
      else node.gain.setTargetAtTime(value, t, 0.04);
    };
    set(this.master, v.muted ? 0 : v.master * 0.85);
    set(this.sfx, v.sfx);
    set(this.music, v.music * 0.55);
  }

  get ready() {
    return !!this.ctx && !this.volumes.muted && this.ctx.state === 'running';
  }

  /* ----------------------------- ambient pad ----------------------------- */

  startPad() {
    const ctx = this.ctx;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    lp.Q.value = 0.4;
    lp.connect(this.music);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain);
    lfoGain.connect(lp.frequency);
    lfo.start();

    const chord = CHORDS[0];
    chord.forEach((freq, i) => {
      for (const detune of [-6, 7]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i % 2 ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        osc.detune.value = detune;
        g.gain.value = 0.11;
        osc.connect(g);
        g.connect(lp);
        osc.start();
        this.padVoices.push({ osc, slot: i });
      }
    });

    this.padTimer = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      this.chordIndex = (this.chordIndex + 1) % CHORDS.length;
      const next = CHORDS[this.chordIndex];
      const now = this.ctx.currentTime;
      for (const v of this.padVoices) {
        v.osc.frequency.setTargetAtTime(next[v.slot], now, 1.6);
      }
    }, CHORD_SECONDS * 1000);
  }

  /* -------------------------------- effects ------------------------------ */

  /** Short tick for menu buttons. */
  playUiTick(pitch = 1) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(900 * pitch, now + 0.05);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.08);
    osc.connect(g);
    g.connect(this.sfx);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Boot thump plus a bright plate clink. */
  playFootstep(isStair, isSeam) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const base = isSeam ? 310 : isStair ? 210 + Math.random() * 25 : 155 + Math.random() * 22;
    osc.type = isSeam ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 0.42, now + 0.068);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isSeam ? 0.13 : 0.1, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
    osc.connect(gain);
    gain.connect(this.sfx);
    osc.start(now);
    osc.stop(now + 0.09);

    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.024));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = isSeam ? 2600 : isStair ? 2100 : 1650;
    bp.Q.value = 3;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.055, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.sfx);
    src.start(now);
  }

  /** Crystalline chord when an optical seam locks flush. */
  playSeamLock() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [659.25, 987.77, 1479.98, 1661.22].forEach((f, idx) => {
      const t0 = now + idx * 0.03;
      const osc = ctx.createOscillator();
      const over = ctx.createOscillator();
      const gain = ctx.createGain();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      over.type = 'triangle';
      over.frequency.setValueAtTime(f * 1.5, t0);
      og.gain.value = 0.14;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.088 / (1 + idx * 0.24), t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0004, t0 + 1.15);
      osc.connect(gain);
      over.connect(og);
      og.connect(gain);
      gain.connect(this.sfx);
      osc.start(t0);
      over.start(t0);
      osc.stop(t0 + 1.2);
      over.stop(t0 + 1.2);
    });
  }

  /** Charge-up sweep, sub rumble and lock snap for a quantum pad. */
  playQuantumSwitch(duration = 1.35) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const arc = ctx.createOscillator();
    const arcGain = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    arc.type = 'sawtooth';
    arc.frequency.setValueAtTime(110, now);
    arc.frequency.exponentialRampToValueAtTime(440, now + 0.35);
    arc.frequency.exponentialRampToValueAtTime(220, now + duration);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(280, now + duration);
    arcGain.gain.setValueAtTime(0.001, now);
    arcGain.gain.linearRampToValueAtTime(0.11, now + 0.06);
    arcGain.gain.setValueAtTime(0.085, now + duration * 0.72);
    arcGain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    arc.connect(lp);
    lp.connect(arcGain);
    arcGain.connect(this.sfx);
    arc.start(now);
    arc.stop(now + duration + 0.05);

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(64, now);
    sub.frequency.linearRampToValueAtTime(86, now + duration * 0.5);
    sub.frequency.linearRampToValueAtTime(48, now + duration);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.2, now + 0.14);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    sub.connect(subGain);
    subGain.connect(this.sfx);
    sub.start(now);
    sub.stop(now + duration + 0.05);

    const tEnd = now + duration * 0.92;
    const ping = ctx.createOscillator();
    const pg = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(880, tEnd);
    ping.frequency.exponentialRampToValueAtTime(1318.51, tEnd + 0.12);
    pg.gain.setValueAtTime(0.09, tEnd);
    pg.gain.exponentialRampToValueAtTime(0.0006, tEnd + 0.45);
    ping.connect(pg);
    pg.connect(this.sfx);
    ping.start(tEnd);
    ping.stop(tEnd + 0.48);
  }

  /** Damped tap for tiles you cannot reach. */
  playUnreachable() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.09);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.1);
    osc.connect(g);
    g.connect(this.sfx);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  /** Rising ping used when a star is awarded on the result screen. */
  playStar(index) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const freq = [783.99, 987.77, 1318.51][Math.min(index, 2)];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.1, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.7);
    osc.connect(g);
    g.connect(this.sfx);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  playVictoryChord() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [164.81, 246.94, 329.63, 392.0, 493.88, 659.25, 830.61, 987.77].forEach((f, idx) => {
      const t0 = now + idx * 0.078;
      const brass = ctx.createOscillator();
      const bell = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const bg = ctx.createGain();
      brass.type = 'sawtooth';
      brass.frequency.setValueAtTime(f, t0);
      bell.type = 'sine';
      bell.frequency.setValueAtTime(f * 2, t0);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, t0);
      lp.frequency.exponentialRampToValueAtTime(420, t0 + 2.4);
      bg.gain.value = 0.24;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.092, t0 + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0004, t0 + 2.5);
      brass.connect(lp);
      lp.connect(gain);
      bell.connect(bg);
      bg.connect(gain);
      gain.connect(this.sfx);
      brass.start(t0);
      bell.start(t0);
      brass.stop(t0 + 2.6);
      bell.stop(t0 + 2.6);
    });
  }
}
