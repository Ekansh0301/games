/* global THREE */
// Renderer, camera, lights and the scrolling space backdrop.
import { QUALITY } from './config.js';

const STAR_MAX = 1900;
const STREAK_MAX = 85;

export class World {
  constructor(canvas, assets) {
    this.canvas = canvas;
    this.assets = assets;
    this.quality = QUALITY.high;
    this.streaks = [];

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020512);
    this.scene.fog = new THREE.FogExp2(0x03081c, 0.0028);

    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.2, 900);
    this.camera.position.set(0, 3.6, 11.5);

    this.scene.add(new THREE.HemisphereLight(0x88ccff, 0x160b2e, 0.85));
    const sun = new THREE.DirectionalLight(0xdff4ff, 1.55);
    sun.position.set(45, 60, 40);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x6c2bd9, 0.85);
    rim.position.set(-55, -20, -45);
    this.scene.add(rim);

    this._buildStarfield();
    this._buildBackdrop();
    this._buildStreaks();
    this._buildReticle();
    this.setQuality('high');
    this.resize();
  }

  setQuality(name) {
    this.quality = QUALITY[name] || QUALITY.high;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.starfield.geometry.setDrawRange(0, this.quality.stars);
    this.streaks.forEach((s, i) => { s.visible = i < this.quality.streaks; });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio));
    this.renderer.setSize(w, h);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  _buildStarfield() {
    const positions = new Float32Array(STAR_MAX * 3);
    const colors = new Float32Array(STAR_MAX * 3);
    const palette = [0xffffff, 0xbce7ff, 0x95b8ff, 0xffe9c7, 0xd2b8ff].map((c) => new THREE.Color(c));
    for (let i = 0; i < STAR_MAX; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 420;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 280;
      positions[i * 3 + 2] = -Math.random() * 520 + 40;
      const c = palette[Math.floor(Math.random() * palette.length)];
      const bright = 0.55 + Math.random() * 0.45;
      colors[i * 3] = c.r * bright;
      colors[i * 3 + 1] = c.g * bright;
      colors[i * 3 + 2] = c.b * bright;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.45, map: this.assets.glow.cyan, vertexColors: true, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.starfield = new THREE.Points(geo, mat);
    this.starfield.frustumCulled = false;
    this.scene.add(this.starfield);
  }

  _buildBackdrop() {
    const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
    this.backdrop = new THREE.Group();
    this.scene.add(this.backdrop);

    this.planet = new THREE.Mesh(
      new THREE.SphereGeometry(52, 40, 32),
      new THREE.MeshStandardMaterial({
        map: this.assets.planetTexture, roughness: 0.72, metalness: 0.08,
        emissive: new THREE.Color(0x0b1f45), emissiveIntensity: 0.35
      })
    );
    this.planet.position.set(115, 58, -360);
    this.backdrop.add(this.planet);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.assets.glow.blue, color: 0x38bdf8, opacity: 0.42, ...additive }));
    halo.scale.set(175, 175, 1);
    this.planet.add(halo);

    const rings = new THREE.Mesh(
      new THREE.RingGeometry(64, 108, 64),
      new THREE.MeshBasicMaterial({ color: 0x67d8ff, side: THREE.DoubleSide, opacity: 0.28, ...additive })
    );
    rings.rotation.x = Math.PI * 0.41;
    rings.rotation.y = -0.22;
    this.planet.add(rings);

    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.assets.glow.orange, opacity: 0.75, ...additive }));
    sun.position.set(-165, 92, -430);
    sun.scale.set(110, 110, 1);
    this.backdrop.add(sun);

    [
      { pos: [-110, -45, -340], scale: 280, tex: this.assets.glow.nebulaPurple },
      { pos: [65, -75, -380], scale: 260, tex: this.assets.glow.nebulaCyan },
      { pos: [-30, 85, -420], scale: 320, tex: this.assets.glow.nebulaPurple },
      { pos: [155, 10, -400], scale: 240, tex: this.assets.glow.nebulaCyan }
    ].forEach((cfg) => {
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: cfg.tex, opacity: 0.6, ...additive }));
      spr.position.set(...cfg.pos);
      spr.scale.set(cfg.scale, cfg.scale * 0.7, 1);
      this.backdrop.add(spr);
    });
  }

  _buildStreaks() {
    const geo = new THREE.BoxGeometry(0.08, 0.08, 1);
    const matA = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
    const matB = new THREE.MeshBasicMaterial({ color: 0xcceeff, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false });
    this.streakMats = [matA, matB];
    for (let i = 0; i < STREAK_MAX; i++) {
      const mesh = new THREE.Mesh(geo, i % 3 === 0 ? matA : matB);
      this._resetStreak(mesh, true);
      this.scene.add(mesh);
      this.streaks.push(mesh);
    }
  }

  /** Two counter-rotating aiming rings projected ahead of the ship. */
  _buildReticle() {
    const make = (radius, opacity, z) => {
      const grp = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00f0ff, side: THREE.DoubleSide, transparent: true, opacity,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      grp.add(new THREE.Mesh(new THREE.RingGeometry(radius * 0.84, radius, 24), mat));
      const tickGeo = new THREE.PlaneGeometry(radius * 0.45, radius * 0.12);
      for (let i = 0; i < 4; i++) {
        const tick = new THREE.Mesh(tickGeo, mat);
        const angle = (i * Math.PI) / 2;
        tick.position.set(Math.cos(angle) * radius * 1.28, Math.sin(angle) * radius * 1.28, 0);
        tick.rotation.z = angle;
        grp.add(tick);
      }
      grp.position.set(0, 0, z);
      grp.userData.mat = mat;
      return grp;
    };
    this.reticle = new THREE.Group();
    this.reticle.near = make(1.05, 0.55, -28);
    this.reticle.far = make(1.65, 0.32, -64);
    this.reticle.add(this.reticle.near, this.reticle.far);
    this.reticle.visible = false;
    this.scene.add(this.reticle);
  }

  _resetStreak(mesh, randomZ) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 16 + Math.random() * 44;
    mesh.position.set(
      Math.cos(angle) * radius * 1.35,
      Math.sin(angle) * radius * 0.85,
      randomZ ? -Math.random() * 240 : -190 - Math.random() * 80
    );
    mesh.userData.baseLen = 4 + Math.random() * 8;
  }

  /** Scroll stars and streaks toward the camera and apply backdrop parallax. */
  update(dt, speed, boosting, shipX, shipY) {
    const attr = this.starfield.geometry.attributes.position;
    const arr = attr.array;
    const end = this.quality.stars * 3;
    const dz = speed * 1.45 * dt;
    for (let i = 0; i < end; i += 3) {
      arr[i + 2] += dz;
      if (arr[i + 2] > 42) arr[i + 2] = -480 - Math.random() * 40;
    }
    attr.needsUpdate = true;

    const streakSpeed = speed * (boosting ? 3.3 : 1.9);
    const lenMul = boosting ? 3.2 : 1;
    const opacity = boosting ? 0.62 : 0.18;
    this.streakMats[0].opacity = opacity;
    this.streakMats[1].opacity = opacity;
    for (let i = 0; i < this.quality.streaks; i++) {
      const s = this.streaks[i];
      s.position.z += streakSpeed * dt;
      s.scale.set(1, 1, s.userData.baseLen * lenMul);
      if (s.position.z > 24) this._resetStreak(s, false);
    }

    this.backdrop.position.x = -shipX * 0.35;
    this.backdrop.position.y = -shipY * 0.28;
    this.planet.rotation.y += dt * 0.025;
  }
}
