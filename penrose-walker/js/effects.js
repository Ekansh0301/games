// Purely visual state: starfield, drifting motes, tap ripples and sparks.

const MAX_SPARKS = 220;

export class Effects {
  constructor() {
    this.stars = [];
    this.motes = [];
    this.ripples = [];
    this.sparks = [];
  }

  /** (Re)build the background layers for a quality preset. */
  configure(quality) {
    this.stars = [];
    for (let i = 0; i < quality.stars; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        r: 0.6 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
        tint: i % 5 === 0 ? '#bae6fd' : i % 7 === 0 ? '#fde68a' : '#e2e8f0'
      });
    }
    this.motes = [];
    for (let i = 0; i < quality.motes; i++) {
      this.motes.push({
        x: Math.random(),
        y: Math.random(),
        size: 1.4 + Math.random() * 2.1,
        vx: (Math.random() - 0.5) * 0.015,
        vy: -(0.012 + Math.random() * 0.03),
        phase: Math.random() * Math.PI * 2,
        kind: i % 3
      });
    }
  }

  clearTransient() {
    this.ripples.length = 0;
    this.sparks.length = 0;
  }

  addRipple(x, y, z, reachable) {
    this.ripples.push({ x, y: y + 0.04, z, age: 0, maxAge: 0.55, reachable });
  }

  /** Burst of sparks at a world position. `calm` spawns fewer for reduced motion. */
  burst(pos, count, spread = 0.36, calm = false) {
    const n = calm ? Math.ceil(count / 3) : count;
    for (let i = 0; i < n; i++) {
      if (this.sparks.length >= MAX_SPARKS) this.sparks.shift();
      this.sparks.push({
        x: pos.x + (Math.random() - 0.5) * spread,
        y: pos.y + 0.1,
        z: pos.z + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * 1.0,
        vy: 0.9 + Math.random() * 1.4,
        vz: (Math.random() - 0.5) * 1.0,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.35,
        isCyan: i % 2 === 0
      });
    }
  }

  update(dt, time, reducedMotion) {
    if (!reducedMotion) {
      for (const m of this.motes) {
        m.x += (m.vx + Math.sin(time * 0.9 + m.phase) * 0.006) * dt;
        m.y += m.vy * dt;
        if (m.y < -0.04) { m.y = 1.04; m.x = Math.random(); }
        if (m.x < -0.04) m.x = 1.04;
        if (m.x > 1.04) m.x = -0.04;
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age >= r.maxAge) this.ripples.splice(i, 1);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.age += dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
      sp.vy -= 2.4 * dt;
      if (sp.age >= sp.maxAge) this.sparks.splice(i, 1);
    }
  }
}
