// 100% procedural Web Audio horror sound engine (no audio files).

import { settings, player, hooks } from './state.js';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.masterGain = null;
    this.musicBus = null;   // ambience: hum, entity drone, distant noises
    this.sfxBus = null;     // everything else
    this.compressor = null;
    this.noiseBuffer = null;

    // Continuous nodes
    this.humGain = null;
    this.humOsc1 = null;
    this.humOsc2 = null;
    this.humOsc3 = null;
    this.humFilter = null;

    this.entityDroneGain = null;
    this.entityDroneFilter = null;
    this.entityOscA = null;
    this.entityOscB = null;
    this.entityLfo = null;

    this.heartbeatTimer = 0;
    this.breathTimer = 0;
    this.ambientSpookTimer = 14;
    this.entityClickTimer = 0;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Master compressor to prevent clipping during intense horror spikes
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 14;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.18;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = settings.masterVolume;

      this.musicBus = this.ctx.createGain();
      this.sfxBus = this.ctx.createGain();
      this.musicBus.gain.value = settings.musicVolume;
      this.sfxBus.gain.value = settings.sfxVolume;
      this.musicBus.connect(this.masterGain);
      this.sfxBus.connect(this.masterGain);
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Generate reusable 2-second white/pink noise buffer
      const sampleRate = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.18) * 1.4;
      }

      this._setupFluorescentHum();
      this._setupEntityDrone();
      this.initialized = true;
    } catch (err) {
      console.warn('Web Audio initialization skipped:', err);
    }
  }

  // Applies the three volume sliders from the current settings.
  applyVolumes() {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(settings.masterVolume, t, 0.05);
    this.musicBus.gain.setTargetAtTime(settings.musicVolume, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(settings.sfxVolume, t, 0.05);
  }

  // Suspend/resume the whole context (tab hidden, window blurred).
  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  // Iconic 60Hz / 120Hz / 180Hz Backrooms fluorescent buzz
  _setupFluorescentHum() {
    const ctx = this.ctx;
    this.humGain = ctx.createGain();
    this.humGain.gain.value = 0.0;

    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.value = 340;
    this.humFilter.Q.value = 2.5;

    this.humOsc1 = ctx.createOscillator();
    this.humOsc1.type = 'sawtooth';
    this.humOsc1.frequency.value = 60;

    this.humOsc2 = ctx.createOscillator();
    this.humOsc2.type = 'triangle';
    this.humOsc2.frequency.value = 120.2;

    this.humOsc3 = ctx.createOscillator();
    this.humOsc3.type = 'sine';
    this.humOsc3.frequency.value = 180;

    const g1 = ctx.createGain(); g1.gain.value = 0.25;
    const g2 = ctx.createGain(); g2.gain.value = 0.45;
    const g3 = ctx.createGain(); g3.gain.value = 0.18;

    this.humOsc1.connect(g1).connect(this.humFilter);
    this.humOsc2.connect(g2).connect(this.humFilter);
    this.humOsc3.connect(g3).connect(this.humFilter);
    this.humFilter.connect(this.humGain).connect(this.musicBus);

    this.humOsc1.start();
    this.humOsc2.start();
    this.humOsc3.start();
  }

  // Continuous eerie distorted vocal/metallic Entity drone
  _setupEntityDrone() {
    const ctx = this.ctx;
    this.entityDroneGain = ctx.createGain();
    this.entityDroneGain.gain.value = 0.0;

    this.entityDroneFilter = ctx.createBiquadFilter();
    this.entityDroneFilter.type = 'bandpass';
    this.entityDroneFilter.frequency.value = 220;
    this.entityDroneFilter.Q.value = 4.2;

    this.entityOscA = ctx.createOscillator();
    this.entityOscA.type = 'sawtooth';
    this.entityOscA.frequency.value = 74;

    this.entityOscB = ctx.createOscillator();
    this.entityOscB.type = 'square';
    this.entityOscB.frequency.value = 113;

    // Warbling FM LFO for uncanny vocal distortion
    this.entityLfo = ctx.createOscillator();
    this.entityLfo.frequency.value = 5.4;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 18;
    this.entityLfo.connect(lfoGain).connect(this.entityOscA.frequency);

    this.entityOscA.connect(this.entityDroneFilter);
    this.entityOscB.connect(this.entityDroneFilter);
    this.entityDroneFilter.connect(this.entityDroneGain).connect(this.musicBus);

    this.entityOscA.start();
    this.entityOscB.start();
    this.entityLfo.start();
  }

  updateContinuous(dt, lightPresence, flickerSpike, entityDist, entityState, isPlaying) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Fluorescent Ballast Hum modulation
    const baseHum = isPlaying ? (0.048 + lightPresence * 0.042 + flickerSpike * 0.035) : 0.024;
    this.humGain.gain.setTargetAtTime(baseHum, now, 0.08);
    this.humFilter.frequency.setTargetAtTime(290 + flickerSpike * 520, now, 0.04);

    // Entity Spatialized Drone & Organic Clicking
    if (isPlaying && settings.mode === 'survival' && entityDist < 34) {
      const prox = Math.max(0, 1 - entityDist / 34);
      const chaseBoost = entityState === 'HUNT' ? 1.55 : 1.0;
      const targetGain = Math.min(0.28, prox * prox * 0.22 * chaseBoost);
      const targetFreq = 140 + prox * 620 + (entityState === 'HUNT' ? 240 : 0);
      this.entityDroneGain.gain.setTargetAtTime(targetGain, now, 0.1);
      this.entityDroneFilter.frequency.setTargetAtTime(targetFreq, now, 0.1);
      this.entityLfo.frequency.setTargetAtTime(entityState === 'HUNT' ? 11.5 : 4.2, now, 0.15);

      // Eerie metallic/organic clicking bursts when Entity is stalking nearby
      if (entityDist < 22) {
        this.entityClickTimer -= dt;
        if (this.entityClickTimer <= 0) {
          this.entityClickTimer = entityState === 'HUNT'
            ? (0.14 + Math.random() * 0.22)
            : (0.45 + Math.random() * 1.1);
          this.playEntityClick(prox);
        }
      }
    } else {
      this.entityDroneGain.gain.setTargetAtTime(0, now, 0.12);
    }

    // Dynamic Heartbeat & Exhausted Heavy Breathing
    if (isPlaying) {
      const dangerFactor = settings.mode === 'survival'
        ? Math.max(0, 1 - entityDist / 22)
        : 0;
      const sanityFactor = Math.max(0, (45 - player.sanity) / 45) * 0.5;
      const tension = Math.max(dangerFactor, sanityFactor);
      if (tension > 0.12) {
        const bpm = 62 + tension * 98;
        const interval = 60 / bpm;
        this.heartbeatTimer -= dt;
        if (this.heartbeatTimer <= 0) {
          this.heartbeatTimer = interval;
          this.playHeartbeat(0.12 + tension * 0.28);
        }
      }

      // Heavy breathing when player stamina is low
      if (player.stamina < 32) {
        const fatigue = (32 - player.stamina) / 32;
        this.breathTimer -= dt;
        if (this.breathTimer <= 0) {
          this.breathTimer = 1.45 - fatigue * 0.45;
          this.playHeavyBreath(0.06 + fatigue * 0.14);
        }
      }

      // Random distant Backrooms eerie ambient noises
      this.ambientSpookTimer -= dt;
      if (this.ambientSpookTimer <= 0) {
        this.ambientSpookTimer = 17 + Math.random() * 22;
        this.playDistantSpook();
      }
    }
  }

  playHeartbeat(vol) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const pulse = (offset, freq, gainAmt) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.14);
      g.gain.setValueAtTime(0.0001, now + offset);
      g.gain.linearRampToValueAtTime(gainAmt, now + offset + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.16);
      osc.connect(g).connect(this.sfxBus);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    };
    pulse(0, 62, vol);
    pulse(0.18, 52, vol * 0.72);
    hooks.caption('[heartbeat pounding]', 'heart', 8);
  }

  // Exhausted heavy breathing exhale/inhale
  playHeavyBreath(vol) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(480, now);
    flt.frequency.linearRampToValueAtTime(320, now + 0.48);
    flt.Q.value = 1.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
    src.connect(flt).connect(g).connect(this.sfxBus);
    src.start(now, Math.random() * 1.1, 0.55);
  }

  // Damp muffled carpet footstep
  playFootstep(mode = 'walk') {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const vol = mode === 'sprint' ? 0.26 : (mode === 'crouch' ? 0.06 : 0.14);

    // Filtered noise scuff (damp carpet)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = (mode === 'sprint' ? 420 : 290) + Math.random() * 110;
    filter.Q.value = 1.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    src.connect(filter).connect(g).connect(this.sfxBus);
    src.start(now, Math.random() * 1.4, 0.13);

    // Low carpet thud
    const thud = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(88 + Math.random() * 18, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.08);
    tg.gain.setValueAtTime(vol * 0.7, now);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    thud.connect(tg).connect(this.sfxBus);
    thud.start(now);
    thud.stop(now + 0.1);
  }

  // Heavy spatialized Entity footstep
  playEntityStep(dist) {
    if (!this.initialized || dist > 30) return;
    const now = this.ctx.currentTime;
    const atten = Math.max(0, 1 - dist / 30);
    const vol = atten * atten * 0.36;
    if (vol < 0.005) return;
    hooks.caption('[heavy footsteps nearby]', 'estep', 5);

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(75 + Math.random() * 20, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.16);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(g).connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.2);

    // Metallic scrape transient
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 300 + atten * 900;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.55, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    src.connect(flt).connect(ng).connect(this.sfxBus);
    src.start(now, Math.random(), 0.16);
  }

  // Terrifying Chase Shriek
  playEntityShriek(isJumpscare = false) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    hooks.caption(isJumpscare ? '[ENTITY SCREAMS]' : '[ENTITY SHRIEKS — IT SEES YOU]', 'shriek', 2);
    const dur = isJumpscare ? 1.35 : 0.9;
    const vol = isJumpscare ? 0.52 : 0.32;

    // Harsh FM screech
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const g = this.ctx.createGain();
    const flt = this.ctx.createBiquadFilter();

    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(isJumpscare ? 520 : 390, now);
    carrier.frequency.exponentialRampToValueAtTime(isJumpscare ? 1280 : 880, now + 0.15);
    carrier.frequency.exponentialRampToValueAtTime(160, now + dur);

    mod.type = 'square';
    mod.frequency.setValueAtTime(42, now);
    mod.frequency.linearRampToValueAtTime(110, now + dur);
    modGain.gain.value = isJumpscare ? 480 : 280;

    flt.type = 'bandpass';
    flt.frequency.value = isJumpscare ? 1300 : 950;
    flt.Q.value = 1.6;

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    mod.connect(modGain).connect(carrier.frequency);
    carrier.connect(flt).connect(g).connect(this.sfxBus);

    carrier.start(now);
    mod.start(now);
    carrier.stop(now + dur + 0.05);
    mod.stop(now + dur + 0.05);

    // Static burst layered on top
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(vol * (isJumpscare ? 0.95 : 0.45), now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(ng).connect(this.sfxBus);
    src.start(now, 0, dur);
  }

  // Crisp Flashlight Mechanical Click
  playFlashlightClick(on) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'highpass';
    flt.frequency.value = on ? 2200 : 1600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    src.connect(flt).connect(g).connect(this.sfxBus);
    src.start(now, 0.2, 0.05);

    const click = this.ctx.createOscillator();
    const cg = this.ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(on ? 1400 : 950, now);
    click.frequency.exponentialRampToValueAtTime(220, now + 0.025);
    cg.gain.setValueAtTime(0.14, now);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
    click.connect(cg).connect(this.sfxBus);
    click.start(now);
    click.stop(now + 0.035);
  }

  // Heavy Industrial Circuit Breaker Clunk + Power Surge Hum
  playBreakerFlip() {
    if (!this.initialized) return;
    hooks.caption('[BREAKER SURGES — LOUD]', 'breaker', 2);
    const now = this.ctx.currentTime;
    // Heavy mechanical slam
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g).connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.18);

    // Electrical arc crackle
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 3200;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.28, now + 0.03);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
    src.connect(flt).connect(ng).connect(this.sfxBus);
    src.start(now + 0.03, 0.5, 0.35);

    // Rising transformer hum
    const hum = this.ctx.createOscillator();
    const hg = this.ctx.createGain();
    hum.type = 'sawtooth';
    hum.frequency.setValueAtTime(90, now + 0.08);
    hum.frequency.exponentialRampToValueAtTime(240, now + 0.75);
    hg.gain.setValueAtTime(0.001, now + 0.08);
    hg.gain.linearRampToValueAtTime(0.16, now + 0.2);
    hg.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 500;
    hum.connect(lpf).connect(hg).connect(this.sfxBus);
    hum.start(now + 0.08);
    hum.stop(now + 0.88);
  }

  // Distant industrial alarm when all 5 breakers power the Exit Door
  playExitUnlockedAlarm() {
    if (!this.initialized) return;
    hooks.caption('[ALARM BLARES — EXIT POWERED]', 'alarm', 2);
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.72;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const flt = this.ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.linearRampToValueAtTime(295, t + 0.5);
      flt.type = 'lowpass';
      flt.frequency.value = 780;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
      osc.connect(flt).connect(g).connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.64);
    }
  }

  // Almond Water gulp sound
  playDrinkWater() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.17;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260 + i * 35, t);
      osc.frequency.exponentialRampToValueAtTime(520 + i * 40, t + 0.11);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      osc.connect(g).connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.14);
    }
  }

  // Battery Pickup Sound
  playBatteryPickup() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    [780, 1140].forEach((freq, idx) => {
      const t = now + idx * 0.08;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      osc.connect(g).connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

  // EMF Sonar Ping [Q]
  playEmfPing() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 1520 : 1860, now + offset);
      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.14 : 0.07, now + offset + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.24);
      osc.connect(g).connect(this.sfxBus);
      osc.start(now + offset);
      osc.stop(now + offset + 0.26);
    });
  }

  // Escape Noclip Ascent Tone
  playVictoryEscape() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 1.4);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
    osc.connect(g).connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 1.65);
  }

  // Random distant eerie Backrooms creak / thud
  playDistantSpook() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const type = Math.floor(Math.random() * 3);
    const osc = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    flt.type = 'lowpass';
    flt.frequency.value = 340;

    if (type === 0) {
      // Distant hollow thud
      osc.type = 'sine';
      osc.frequency.setValueAtTime(64, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.45);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    } else if (type === 1) {
      // Distant metallic groan
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(118, now);
      osc.frequency.linearRampToValueAtTime(92, now + 1.2);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.055, now + 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.3);
    } else {
      // Distant fluorescent ballast pop
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(60, now + 0.25);
      g.gain.setValueAtTime(0.1, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    }

    osc.connect(flt).connect(g).connect(this.musicBus);
    osc.start(now);
    osc.stop(now + 1.4);
    hooks.caption('[distant thud echoes]', 'spook', 9);
  }

  // Eerie organic/metallic vocal clicking emitted by the Entity
  playEntityClick(prox) {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    hooks.caption('[wet clicking in the dark]', 'click', 6);
    const clicks = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < clicks; i++) {
      const t = now + i * (0.045 + Math.random() * 0.03);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1150 + Math.random() * 900, t);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.025);
      g.gain.setValueAtTime(prox * prox * 0.14, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);
      osc.connect(g).connect(this.sfxBus);
      osc.start(t);
      osc.stop(t + 0.032);
    }
  }

  // Low rising growl: the entity has heard you and is coming to look.
  playEntityAlert() {
    if (!this.initialized) return;
    hooks.caption('[low growl — IT HEARD YOU]', 'alert', 3);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const flt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(52, now);
    osc.frequency.exponentialRampToValueAtTime(96, now + 0.9);
    flt.type = 'lowpass';
    flt.frequency.value = 260;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.2, now + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
    osc.connect(flt).connect(g).connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 1.15);
  }

  // Crisp paper rustle when inspecting a Lore Note
  playPaperRustle() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(1800, now);
    flt.frequency.linearRampToValueAtTime(3200, now + 0.16);
    flt.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    src.connect(flt).connect(g).connect(this.sfxBus);
    src.start(now, Math.random() * 0.8, 0.26);
  }
}

export const sound = new SoundEngine();
