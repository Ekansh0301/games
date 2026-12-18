/* global THREE */
// Explosion debris and shockwave rings. Debris share materials and geometry; only the shockwave
// ring owns a material (its opacity animates), which is disposed when it expires.
const MAX_PARTICLES = 320;

export class Effects {
  constructor(scene, assets, camera) {
    this.scene = scene;
    this.assets = assets;
    this.camera = camera;
    this.particles = [];
    this.shockwaves = [];
    this.density = 1;
  }

  explode(pos, colorHex, scale = 1, count = 20) {
    const assets = this.assets;
    const waveMat = new THREE.MeshBasicMaterial({
      color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const wave = new THREE.Mesh(assets.waveGeo, waveMat);
    wave.position.copy(pos);
    wave.lookAt(this.camera.position);
    this.scene.add(wave);
    this.shockwaves.push({ mesh: wave, life: 0.42, maxLife: 0.42, targetScale: 5.5 * scale });

    const total = Math.max(2, Math.round(count * this.density));
    for (let i = 0; i < total && this.particles.length < MAX_PARTICLES; i++) {
      const mat = assets.particleMaterial(i % 2 === 0 ? colorHex : 0xffd580);
      const mesh = new THREE.Mesh(assets.shardGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(scale);
      const speed = (10 + Math.random() * 28) * scale;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        baseScale: scale,
        vel: new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.sin(phi) * Math.sin(theta) * speed,
          Math.cos(phi) * speed
        ),
        spin: (Math.random() - 0.5) * 10,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9
      });
    }
  }

  update(dt) {
    const drag = Math.pow(0.96, dt * 60);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(drag);
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      } else {
        p.mesh.scale.setScalar(Math.max(0.01, (p.life / p.maxLife) * p.baseScale));
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const w = this.shockwaves[i];
      w.life -= dt;
      if (w.life <= 0) {
        this.remove(w);
        this.shockwaves.splice(i, 1);
        continue;
      }
      const t = 1 - w.life / w.maxLife;
      w.mesh.scale.setScalar(1 + t * w.targetScale);
      w.mesh.material.opacity = (1 - t) * 0.85;
      w.mesh.lookAt(this.camera.position);
    }
  }

  remove(wave) {
    this.scene.remove(wave.mesh);
    wave.mesh.material.dispose();
  }

  clear() {
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles.length = 0;
    for (const w of this.shockwaves) this.remove(w);
    this.shockwaves.length = 0;
  }
}
