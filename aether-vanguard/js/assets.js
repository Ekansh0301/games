/* global THREE */
// Shared textures, geometries and materials. Everything that never changes per-instance is built
// once here, so spawning an entity allocates only a lightweight Mesh/Group (no GPU uploads).

function createGlowTexture(inner, mid, outer = 'rgba(0,0,0,0)') {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, inner);
  grad.addColorStop(0.32, mid);
  grad.addColorStop(1.0, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

function createPlanetTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#102247');
  grad.addColorStop(0.2, '#1d4c85');
  grad.addColorStop(0.38, '#2889b5');
  grad.addColorStop(0.5, '#133463');
  grad.addColorStop(0.66, '#4c2c7a');
  grad.addColorStop(0.82, '#224f8c');
  grad.addColorStop(1.0, '#0a1630');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 38; i++) {
    const y = Math.random() * 256;
    const h = 3 + Math.random() * 14;
    ctx.fillStyle = i % 2 === 0
      ? `rgba(110, 225, 255, ${0.05 + Math.random() * 0.12})`
      : `rgba(180, 90, 255, ${0.04 + Math.random() * 0.1})`;
    ctx.fillRect(0, y, 512, h);
  }
  return new THREE.CanvasTexture(canvas);
}

/** Craggy asteroid: icosahedron whose shared vertices get identical random displacement. */
function createAsteroidGeometry(detail, jitter) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const offsets = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    let scale = offsets.get(key);
    if (scale === undefined) {
      scale = 1 + (Math.random() * 2 - 1) * jitter;
      offsets.set(key, scale);
    }
    pos.setXYZ(i, x * scale, y * scale, z * scale);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const additive = (props) => ({
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  ...props
});

export class Assets {
  constructor() {
    const glow = (a, b) => createGlowTexture(a, b);
    this.glow = {
      cyan: glow('rgba(255,255,255,1)', 'rgba(0,240,255,0.65)'),
      blue: glow('rgba(210,245,255,1)', 'rgba(30,130,255,0.6)'),
      orange: glow('rgba(255,250,210,1)', 'rgba(255,130,20,0.65)'),
      red: glow('rgba(255,235,235,1)', 'rgba(255,35,65,0.7)'),
      emerald: glow('rgba(220,255,240,1)', 'rgba(16,255,156,0.65)'),
      nebulaPurple: glow('rgba(115,45,220,0.42)', 'rgba(42,18,95,0.18)'),
      nebulaCyan: glow('rgba(0,195,255,0.34)', 'rgba(12,52,115,0.14)')
    };
    this.planetTexture = createPlanetTexture();

    this.asteroidGeos = [];
    for (let i = 0; i < 4; i++) this.asteroidGeos.push(createAsteroidGeometry(1, 0.25 + i * 0.04));

    this._buildLaser();
    this._buildEnemy();
    this._buildRing();
    this._buildPowerups();

    this.shardGeo = new THREE.TetrahedronGeometry(0.32, 0);
    this.waveGeo = new THREE.RingGeometry(0.4, 0.9, 24);
    this._particleMats = new Map();
  }

  _buildLaser() {
    const core = new THREE.CylinderGeometry(0.085, 0.085, 3.8, 6).rotateX(Math.PI / 2);
    const halo = new THREE.CylinderGeometry(0.22, 0.22, 4.1, 6).rotateX(Math.PI / 2);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const kit = (color, tex) => ({
      glowMat: new THREE.MeshBasicMaterial(additive({ color, opacity: 0.72 })),
      flareMat: new THREE.SpriteMaterial(additive({ map: tex, opacity: 0.75 }))
    });
    this.laser = {
      coreGeo: core,
      glowGeo: halo,
      coreMat,
      normal: kit(0x00f5ff, this.glow.cyan),
      triple: kit(0xffc400, this.glow.orange)
    };
  }

  _buildEnemy() {
    this.enemy = {
      coreGeo: new THREE.OctahedronGeometry(1.15, 0),
      eyeGeo: new THREE.SphereGeometry(0.42, 10, 10),
      wingGeo: new THREE.BoxGeometry(2.5, 0.16, 1.25),
      edgeGeo: new THREE.BoxGeometry(2.3, 0.07, 0.12),
      crimsonMat: new THREE.MeshBasicMaterial({ color: 0xff2244 }),
      glowMat: new THREE.SpriteMaterial(additive({ map: this.glow.red, opacity: 0.75 })),
      boltGeo: new THREE.SphereGeometry(0.42, 8, 8),
      boltMat: new THREE.MeshBasicMaterial({ color: 0xff5577 }),
      boltHaloMat: new THREE.SpriteMaterial(additive({ map: this.glow.red, opacity: 0.95 }))
    };
  }

  _buildRing() {
    this.warpRing = {
      torusGeo: new THREE.TorusGeometry(5.4, 0.34, 12, 36),
      outerGeo: new THREE.TorusGeometry(5.95, 0.1, 8, 36),
      portalGeo: new THREE.CircleGeometry(5.15, 32),
      nodeGeo: new THREE.OctahedronGeometry(0.45, 0),
      torusMat: new THREE.MeshBasicMaterial({ color: 0x00f5ff }),
      outerMat: new THREE.MeshBasicMaterial(additive({ color: 0xff2e93, opacity: 0.75 })),
      portalMat: new THREE.MeshBasicMaterial(additive({ color: 0x00e5ff, side: THREE.DoubleSide, opacity: 0.13 })),
      nodeMat: new THREE.MeshBasicMaterial({ color: 0xffffff })
    };
  }

  _buildPowerups() {
    const gyro = new THREE.TorusGeometry(1.65, 0.08, 8, 24);
    const make = (color, tex, coreGeo) => ({
      color,
      coreGeo,
      gyroGeo: gyro,
      coreMat: new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: 0.85, metalness: 0.3, roughness: 0.2
      }),
      ringMat: new THREE.MeshBasicMaterial(additive({ color, opacity: 0.78 })),
      haloMat: new THREE.SpriteMaterial(additive({ map: tex, opacity: 0.85 }))
    });
    this.powerup = {
      shield: make(0x10ff9c, this.glow.emerald, new THREE.OctahedronGeometry(1.05, 0)),
      triple: make(0xffb800, this.glow.orange, new THREE.TetrahedronGeometry(1.15, 0))
    };
  }

  /** Shared additive material per colour, used by explosion debris. */
  particleMaterial(hex) {
    let mat = this._particleMats.get(hex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial(additive({ color: hex }));
      this._particleMats.set(hex, mat);
    }
    return mat;
  }

  /** Per-instance asteroid material (emissive flashes on hit, so it cannot be shared). */
  createAsteroidMaterial(isLarge) {
    return new THREE.MeshStandardMaterial({
      color: 0x3b4459 + Math.floor(Math.random() * 0x161616),
      roughness: 0.88,
      metalness: 0.16,
      flatShading: true,
      emissive: isLarge ? 0x26120a : 0x0a0d18,
      emissiveIntensity: 0.35
    });
  }

  createEnemyMaterial() {
    return new THREE.MeshStandardMaterial({
      color: 0x1a1624, metalness: 0.82, roughness: 0.28, emissive: 0x240410, emissiveIntensity: 0.35
    });
  }
}

/** Remove an entity from the scene and free the GPU resources it owns (`ownMaterials`). */
export function releaseEntity(scene, entity) {
  scene.remove(entity.mesh);
  if (entity.ownMaterials) for (const m of entity.ownMaterials) m.dispose();
}
