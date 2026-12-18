/**
 * Procedural Web Audio: a dark Phrygian-minor pad loop plus tactile SFX.
 * Buses: master -> destination, with separate music and sfx gains.
 * The context is created lazily on the first user gesture and is resumed
 * whenever the browser suspends it (autoplay policy, tab switches, iOS).
 */
import { settings } from './storage.js';

const MASTER_SCALE = 0.42;

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.bgmTimer = null;
    this.bgmStep = 0;
  }

  canPlay() {
    return Boolean(this.ctx) && !settings.muted && this.ctx.state === 'running';
  }

  /** Create (first call) or resume the audio context. Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.applyVolumes(true);
      this.startBgm();
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch (e) {
      this.ctx = null;
    }
  }

  /** Pause audio while the tab is hidden. */
  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  resume() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  applyVolumes(immediate = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const targets = [
      [this.master, settings.muted ? 0 : settings.masterVolume * MASTER_SCALE],
      [this.musicBus, settings.musicVolume],
      [this.sfxBus, settings.sfxVolume]
    ];
    for (const [node, value] of targets) {
      if (immediate) node.gain.setValueAtTime(value, t);
      else node.gain.setTargetAtTime(value, t, 0.05);
    }
  }

  startBgm() {
    if (this.bgmTimer) return;
    const chords = [
      [146.83, 174.61, 220.00, 277.18], // Dm(maj7)
      [130.81, 155.56, 196.00, 246.94], // Cm(maj7)
      [116.54, 146.83, 174.61, 220.00], // Bbmaj7
      [110.00, 138.59, 164.81, 220.00]  // A7
    ];
    this.bgmTimer = setInterval(() => {
      if (!this.canPlay() || document.hidden) return;
      const chord = chords[Math.floor(this.bgmStep / 4) % chords.length];
      this.playPad(chord[this.bgmStep % 4], 2.5, 0.055);
      if (this.bgmStep % 4 === 0) this.playPad(chord[0] * 0.5, 3.8, 0.085);
      this.bgmStep++;
    }, 960);
  }

  /** Short UI blip for menu interaction. */
  playClick() {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.06);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Reverse blip for undo. */
  playUndo() {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.16);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playPad(freq, dur, vol) {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + dur * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  playStep(idx = 0) {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const notes = [220, 246.94, 261.63, 293.66, 329.63, 349.23];
    const f = notes[idx % notes.length];
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f * 0.55, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.9, now + 0.07);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(750, now);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  playRotate(dir = 1) {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc2.type = 'triangle';
    const f0 = dir > 0 ? 140 : 270;
    const f1 = dir > 0 ? 295 : 130;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + 0.28);
    osc2.frequency.setValueAtTime(f0 * 1.5, now);
    osc2.frequency.exponentialRampToValueAtTime(f1 * 1.5, now + 0.28);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.36);
    osc2.stop(now + 0.36);
  }

  playSwitch() {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    [329.63, 493.88, 659.25].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + i * 0.045);
      gain.gain.setValueAtTime(0.15, now + i * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.22);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.24);
    });
  }

  playShatter() {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    [980, 740, 520].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, now + i * 0.03);
      osc.frequency.exponentialRampToValueAtTime(f * 0.45, now + i * 0.03 + 0.14);
      gain.gain.setValueAtTime(0.08, now + i * 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.03 + 0.15);
      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now + i * 0.03);
      osc.stop(now + i * 0.03 + 0.16);
    });
  }

  playPortal() {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.26);
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    gain.gain.setValueAtTime(0.17, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  playGravity(inverted) {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(inverted ? 180 : 460, now);
    osc.frequency.exponentialRampToValueAtTime(inverted ? 480 : 160, now + 0.3);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.33);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  playDeny() {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(95, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playWin() {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const notes = [293.66, 369.99, 440.0, 587.33, 880.0];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.17, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

}

export const sound = new SoundEngine();
