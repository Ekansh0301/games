// 100% procedural Web Audio: ambience per level, footsteps, entity cues, UI feedback.
// Two buses (music = ambience, sfx = everything else) feed a compressor and the master gain.
import { settings } from './storage.js';

/** Set by main.js so audio never needs to import the HUD (avoids a module cycle). */
export const audioHooks = { caption: () => {} };

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noiseBuf = null;

    this.ambGain = null; this.ambFilter = null; this.ambOsc1 = null; this.ambOsc2 = null;
    this.steamGain = null; this.steamFilter = null;
    this.entGain = null; this.entFilter = null;

    this.paramTimer = 0;
    this.hbTimer = 0;
    this.dripTimer = 2.0;
    this.creakTimer = 7.0;
    this.whisperTimer = 5.0;
  }

  /** Create the context on first user gesture; resume it if the browser suspended it. */
  init() {
    if (this.ready) { this.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 6;
      this.master = this.ctx.createGain();
      this.master.gain.value = settings.masterVolume;
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = settings.musicVolume;
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = settings.sfxVolume;
      this.musicBus.connect(this.master);
      this.sfxBus.connect(this.master);
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      // 2-second pink-ish noise buffer reused by every noise-based sound
      const sr = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, sr * 2, sr);
      const d = this.noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.03;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        d[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.16) * 1.4));
      }

      // Ambient drone (morphs per level)
      this.ambGain = this.ctx.createGain(); this.ambGain.gain.value = 0;
      this.ambFilter = this.ctx.createBiquadFilter();
      this.ambFilter.type = 'lowpass'; this.ambFilter.frequency.value = 340;
      this.ambOsc1 = this.ctx.createOscillator(); this.ambOsc1.type = 'sawtooth'; this.ambOsc1.frequency.value = 60;
      this.ambOsc2 = this.ctx.createOscillator(); this.ambOsc2.type = 'triangle'; this.ambOsc2.frequency.value = 120.3;
      const g1 = this.ctx.createGain(); g1.gain.value = 0.32;
      const g2 = this.ctx.createGain(); g2.gain.value = 0.45;
      this.ambOsc1.connect(g1).connect(this.ambFilter);
      this.ambOsc2.connect(g2).connect(this.ambFilter);
      this.ambFilter.connect(this.ambGain).connect(this.musicBus);
      this.ambOsc1.start();
      this.ambOsc2.start();

      // Looped filtered noise: steam hiss (L2) / airy hall (L37)
      const noiseLoop = this.ctx.createBufferSource();
      noiseLoop.buffer = this.noiseBuf;
      noiseLoop.loop = true;
      this.steamFilter = this.ctx.createBiquadFilter();
      this.steamFilter.type = 'bandpass'; this.steamFilter.frequency.value = 1400; this.steamFilter.Q.value = 1.6;
      this.steamGain = this.ctx.createGain(); this.steamGain.gain.value = 0;
      noiseLoop.connect(this.steamFilter).connect(this.steamGain).connect(this.musicBus);
      noiseLoop.start();

      // Entity proximity drone
      this.entGain = this.ctx.createGain(); this.entGain.gain.value = 0;
      this.entFilter = this.ctx.createBiquadFilter();
      this.entFilter.type = 'bandpass'; this.entFilter.frequency.value = 220; this.entFilter.Q.value = 3.5;
      const entOsc = this.ctx.createOscillator();
      entOsc.type = 'sawtooth'; entOsc.frequency.value = 78;
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = 6.2;
      const lfoG = this.ctx.createGain(); lfoG.gain.value = 16;
      lfo.connect(lfoG).connect(entOsc.frequency);
      entOsc.connect(this.entFilter).connect(this.entGain).connect(this.sfxBus);
      entOsc.start();
      lfo.start();

      this.ctx.addEventListener('statechange', () => {
        // Safari/iOS can move the context to "interrupted"; try to recover when the page is visible.
        if (this.ctx.state !== 'running' && !document.hidden && this.wantRunning) this.resume();
      });
      this.wantRunning = true;
      this.ready = true;
    } catch (err) {
      console.warn('Web Audio unavailable:', err);
    }
  }

  resume() {
    this.wantRunning = true;
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  suspend() {
    this.wantRunning = false;
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  setVolumes() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(settings.masterVolume, t, 0.05);
    this.musicBus.gain.setTargetAtTime(settings.musicVolume, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(settings.sfxVolume, t, 0.05);
  }

  /**
   * Continuous ambience + periodic cues. Parameter automation is throttled to ~10 Hz so
   * the audio timeline does not fill with thousands of scheduled events.
   * @param {{lightsOut:boolean, sanity:number}} env
   */
  updateContinuous(dt, levelIdx, entityDist, entityState, isPlaying, env) {
    if (!this.ready) return;
    this.paramTimer -= dt;
    const doParams = this.paramTimer <= 0;
    if (doParams) this.paramTimer = 0.1;
    const now = this.ctx.currentTime;
    const explore = settings.mode === 'explore';

    if (doParams) {
      let f1 = 60, f2 = 120.2, flt = 340, aGain = 0.065, sGain = 0, sFreq = 1600;
      if (levelIdx === 0) { f1 = 60; f2 = 120.2; flt = 360; aGain = isPlaying ? 0.072 : 0.03; sGain = 0.004; }
      else if (levelIdx === 1) { f1 = 44; f2 = 88.4; flt = 210; aGain = env.lightsOut ? 0.015 : 0.065; sGain = 0.014; sFreq = 320; }
      else if (levelIdx === 2) { f1 = 52; f2 = 104.5; flt = 280; aGain = 0.058; sGain = 0.052; sFreq = 2100; }
      else { f1 = 72; f2 = 108.1; flt = 240; aGain = 0.042; sGain = 0.032; sFreq = 580; }
      if (!isPlaying) { aGain *= 0.45; sGain *= 0.3; }

      this.ambOsc1.frequency.setTargetAtTime(f1, now, 0.25);
      this.ambOsc2.frequency.setTargetAtTime(f2, now, 0.25);
      this.ambFilter.frequency.setTargetAtTime(flt, now, 0.2);
      this.ambGain.gain.setTargetAtTime(aGain, now, 0.12);
      this.steamFilter.frequency.setTargetAtTime(sFreq, now, 0.2);
      this.steamGain.gain.setTargetAtTime(sGain, now, 0.15);

      if (isPlaying && !explore && entityDist < 28) {
        const prox = Math.max(0, 1 - entityDist / 28);
        const boost = entityState === 'HUNT' ? 1.5 : 1.0;
        this.entGain.gain.setTargetAtTime(Math.min(0.24, prox * prox * 0.2 * boost), now, 0.1);
        this.entFilter.frequency.setTargetAtTime(140 + prox * 580, now, 0.1);
      } else {
        this.entGain.gain.setTargetAtTime(0, now, 0.12);
      }
    }

    if (!isPlaying) return;

    // Heartbeat scales with entity proximity or low sanity
    const danger = explore ? 0 : Math.max(0, 1 - entityDist / 20);
    const sanStress = Math.max(0, (38 - env.sanity) / 38) * 0.55;
    const tension = Math.max(danger, sanStress);
    if (tension > 0.12) {
      this.hbTimer -= dt;
      if (this.hbTimer <= 0) {
        this.hbTimer = 60 / (64 + tension * 94);
        this.playHeartbeat(0.11 + tension * 0.28);
      }
    }

    if (levelIdx === 3) {
      this.dripTimer -= dt;
      if (this.dripTimer <= 0) { this.dripTimer = 1.4 + Math.random() * 3.4; this.playWaterDrip(); }
    }
    if (levelIdx === 1 || levelIdx === 2) {
      this.creakTimer -= dt;
      if (this.creakTimer <= 0) { this.creakTimer = 8 + Math.random() * 14; this.playPipeCreak(); }
    }
    if (env.sanity < 35) {
      this.whisperTimer -= dt;
      if (this.whisperTimer <= 0) { this.whisperTimer = 4.2 + Math.random() * 5.0; this.playSanityWhisper(); }
    }
  }

  playHeartbeat(vol) {
    if (!this.ready) return;
    audioHooks.caption('heart', 'Heartbeat pounding', 2, 7);
    const now = this.ctx.currentTime;
    const beat = (off, freq, v) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, now + off);
      o.frequency.exponentialRampToValueAtTime(28, now + off + 0.13);
      g.gain.setValueAtTime(0.0001, now + off);
      g.gain.linearRampToValueAtTime(v, now + off + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + off + 0.15);
      o.connect(g).connect(this.sfxBus);
      o.start(now + off);
      o.stop(now + off + 0.17);
    };
    beat(0, 62, vol);
    beat(0.17, 50, vol * 0.72);
  }

  playFootstep(levelIdx, mode) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const vol = mode === 'sprint' ? 0.26 : (mode === 'crouch' ? 0.06 : 0.14);
    if (levelIdx === 0) {
      this._noiseBurst(now, 0.1, 320 + Math.random() * 90, 1.5, vol);
      this._tone(now, 'sine', 85, 36, 0.08, vol * 0.7);
    } else if (levelIdx === 1) {
      this._noiseBurst(now, 0.065, 950 + Math.random() * 240, 2.2, vol * 0.9);
      this._tone(now, 'triangle', 150, 58, 0.055, vol * 0.65);
    } else if (levelIdx === 2) {
      this._noiseBurst(now, 0.09, 2400 + Math.random() * 600, 3.0, vol * 0.85);
      this._tone(now, 'square', 380 + Math.random() * 60, 140, 0.075, vol * 0.35);
    } else {
      this._noiseBurst(now, 0.19, 1350 + Math.random() * 450, 0.9, vol * 1.05);
      this._tone(now, 'sine', 420, 190, 0.12, vol * 0.25);
    }
  }

  playWaterDrip() {
    if (!this.ready) return;
    audioHooks.caption('drip', 'Water dripping', 1.8, 14);
    const now = this.ctx.currentTime;
    const base = 780 + Math.random() * 620;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(base, now);
    o.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.065);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    o.connect(g).connect(this.sfxBus);
    o.start(now);
    o.stop(now + 0.18);
  }

  playPipeCreak() {
    if (!this.ready) return;
    audioHooks.caption('creak', 'Metal groaning in the distance', 2.4, 8);
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(110 + Math.random() * 45, now);
    o.frequency.linearRampToValueAtTime(84, now + 0.95);
    flt.type = 'bandpass'; flt.frequency.value = 340;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
    o.connect(flt).connect(g).connect(this.sfxBus);
    o.start(now);
    o.stop(now + 1.1);
  }

  playSanityWhisper() {
    if (!this.ready) return;
    audioHooks.caption('whisper', 'Faint whispering', 2.2, 8);
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(1200, now);
    flt.frequency.linearRampToValueAtTime(2200, now + 0.35);
    flt.frequency.linearRampToValueAtTime(900, now + 0.85);
    flt.Q.value = 6.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    src.connect(flt).connect(g).connect(this.sfxBus);
    src.start(now, Math.random(), 0.95);
  }

  playBreath() {
    if (!this.ready) return;
    audioHooks.caption('breath', 'Heavy, ragged breathing', 2.2, 6);
    const now = this.ctx.currentTime;
    this._noiseBurst(now, 0.55, 700, 0.8, 0.2);
    this._noiseBurst(now + 0.7, 0.5, 620, 0.8, 0.15);
  }

  playLightsOutThump(isShutoff) {
    if (!this.ready) return;
    audioHooks.caption('lights', isShutoff ? 'Heavy thunk — the lights die' : 'Power surges back on', 2.8, 2);
    const now = this.ctx.currentTime;
    this._tone(now, 'sawtooth', isShutoff ? 130 : 70, isShutoff ? 24 : 185, 0.55, 0.36);
    this._noiseBurst(now, 0.22, 420, 1.2, 0.25);
  }

  playFlashlight(on) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this._noiseBurst(now, 0.04, on ? 2400 : 1700, 1.4, 0.24);
    this._tone(now, 'square', on ? 1350 : 920, 260, 0.03, 0.12);
  }

  playObjectiveSound(type) {
    if (!this.ready) return;
    audioHooks.caption('objective', 'Loud mechanical clunk', 2.2, 1);
    const now = this.ctx.currentTime;
    if (type === 'breaker') {
      this._tone(now, 'triangle', 170, 44, 0.15, 0.42);
      this._noiseBurst(now + 0.03, 0.26, 2800, 2.0, 0.22);
      this._tone(now + 0.08, 'sawtooth', 95, 220, 0.55, 0.14);
    } else if (type === 'fuse') {
      this._tone(now, 'triangle', 640, 960, 0.14, 0.18);
      this._tone(now + 0.1, 'sine', 960, 1280, 0.18, 0.18);
    } else if (type === 'valve') {
      this._tone(now, 'sawtooth', 260, 190, 0.24, 0.16);
      this._tone(now + 0.18, 'sawtooth', 290, 210, 0.24, 0.16);
      this._noiseBurst(now + 0.25, 0.45, 2400, 1.2, 0.22);
    } else {
      this._tone(now, 'sine', 320, 180, 0.35, 0.22);
      this._noiseBurst(now + 0.05, 0.4, 700, 1.0, 0.24);
    }
  }

  playExitUnlocked() {
    if (!this.ready) return;
    audioHooks.caption('exit', 'Three rising alarm tones — the exit is open', 3, 1);
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) this._tone(now + i * 0.45, 'sawtooth', 330, 290, 0.36, 0.16);
  }

  playAlmondDrink() {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) this._tone(now + i * 0.14, 'sine', 280 + i * 40, 540 + i * 50, 0.1, 0.14);
  }

  playBattery() {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this._tone(now, 'triangle', 760, 900, 0.08, 0.14);
    this._tone(now + 0.08, 'triangle', 1080, 1220, 0.1, 0.14);
  }

  playPaper() {
    if (!this.ready) return;
    this._noiseBurst(this.ctx.currentTime, 0.2, 2400, 1.1, 0.2);
  }

  playEmfBeep(haywire, strength) {
    if (!this.ready) return;
    if (haywire) audioHooks.caption('emf', 'EMF scanner screeching', 1.6, 5);
    const now = this.ctx.currentTime;
    const freq = haywire ? (1900 + Math.random() * 900) : (1050 + strength * 170);
    this._tone(now, haywire ? 'square' : 'sine', freq, freq * 0.92, haywire ? 0.06 : 0.08, haywire ? 0.11 : 0.075);
  }

  playEntityStep(dist) {
    if (!this.ready || dist > 26) return;
    const atten = Math.max(0, 1 - dist / 26);
    const vol = atten * atten * 0.32;
    if (vol < 0.008) return;
    audioHooks.caption('estep', dist < 10 ? 'Heavy footsteps close by' : 'Footsteps approaching', 1.8, 4.5);
    const now = this.ctx.currentTime;
    this._tone(now, 'triangle', 72 + Math.random() * 18, 26, 0.15, vol);
    this._noiseBurst(now, 0.11, 320 + atten * 700, 1.5, vol * 0.5);
  }

  playShriek(isJumpscare) {
    if (!this.ready) return;
    audioHooks.caption('shriek', isJumpscare ? 'Deafening scream' : 'Entity shrieks — it has seen you!', 2.6, 1);
    const now = this.ctx.currentTime;
    const dur = isJumpscare ? 1.3 : 0.78;
    const vol = isJumpscare ? 0.48 : 0.26;
    const c = this.ctx.createOscillator();
    const m = this.ctx.createOscillator();
    const mg = this.ctx.createGain();
    const g = this.ctx.createGain();
    c.type = 'sawtooth';
    c.frequency.setValueAtTime(isJumpscare ? 520 : 380, now);
    c.frequency.exponentialRampToValueAtTime(isJumpscare ? 1320 : 860, now + 0.15);
    c.frequency.exponentialRampToValueAtTime(150, now + dur);
    m.type = 'square';
    m.frequency.value = isJumpscare ? 68 : 42;
    mg.gain.value = isJumpscare ? 460 : 240;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    m.connect(mg).connect(c.frequency);
    c.connect(g).connect(this.sfxBus);
    c.start(now); m.start(now);
    c.stop(now + dur + 0.04); m.stop(now + dur + 0.04);
    this._noiseBurst(now, dur, 1400, 0.8, vol * (isJumpscare ? 0.9 : 0.4));
  }

  playNoclipTransition() {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this._noiseBurst(now, 0.9, 1100, 0.6, 0.26);
    this._tone(now, 'sine', 180, 740, 0.85, 0.2);
  }

  playUiClick() {
    if (!this.ready) return;
    this._tone(this.ctx.currentTime, 'square', 640, 420, 0.04, 0.05);
  }

  _tone(start, type, fStart, fEnd, dur, vol) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, fStart), start);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(vol, start + Math.min(0.02, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(this.sfxBus);
    o.start(start);
    o.stop(start + dur + 0.02);
  }

  _noiseBurst(start, dur, freq, q, vol) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass'; flt.frequency.value = freq; flt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(vol, start + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(flt).connect(g).connect(this.sfxBus);
    // keep offset + duration inside the 2 s buffer so long bursts are not cut short
    src.start(start, Math.random() * Math.max(0, 1.95 - dur), dur + 0.02);
  }
}

export const sound = new SoundEngine();
