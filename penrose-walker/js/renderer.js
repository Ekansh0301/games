// Canvas 2D renderer: sky, depth-sorted isometric scene, effects and the
// azimuth compass. Reads game state, never mutates it.

import { angleDelta, normAngle, project } from './geometry.js';
import { drawNexusGoal, drawQuantumPad, drawWalker } from './art.js';

const TAU = Math.PI * 2;
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

const PALETTES = {
  normal: {
    lockRgb: '52, 211, 153', lockCoreRgb: '110, 231, 183', lock: '#34d399', lockGlow: '#10b981',
    padActive: 'rgba(52, 211, 153, 0.92)', padActiveBright: '#6ee7b7',
    hintRgb: '251, 191, 36', hint: '#fbbf24', badRgb: '244, 63, 94'
  },
  colorBlind: {
    lockRgb: '255, 176, 0', lockCoreRgb: '255, 214, 120', lock: '#ffb000', lockGlow: '#ff9f1c',
    padActive: 'rgba(255, 176, 0, 0.92)', padActiveBright: '#ffd37a',
    hintRgb: '255, 255, 255', hint: '#ffffff', badRgb: '255, 105, 180'
  }
};

const DECK_PALETTE = {
  top: '#3c4e6b', px: '#2a3852', nx: '#192338', pz: '#222f46', nz: '#141c2e',
  edge: 'rgba(6, 11, 24, 0.84)'
};
const PILLAR_PALETTE = {
  top: '#243147', px: '#1b263b', nx: '#111829', pz: '#162033', nz: '#0d1322',
  edge: 'rgba(4, 8, 18, 0.82)'
};
const STAIR_PALETTE = { ...DECK_PALETTE, top: '#475b78', px: '#324259', pz: '#29374c' };
const MOTE_COLORS = ['#38bdf8', '#fbbf24', '#10b981'];
const MOTE_ALPHA = [0.42, 0.45, 0.52];

export class Renderer {
  constructor(canvas, compassCanvas, compassViewport, compassReadout, game) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.compassCanvas = compassCanvas;
    this.compassCtx = compassCanvas.getContext('2d');
    this.compassViewport = compassViewport;
    this.compassReadout = compassReadout;
    this.game = game;

    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.scale = 52;
    this.t = 0;
    this.pal = PALETTES.normal;
    this.cam = { cos: 1, sin: 0, cx: 0, cy: 0 };
    this.glowEnabled = true;

    this.pool = [];
    this.poolIdx = 0;
    this.items = [];
    this.hitIds = [];
    this.hitCoords = new Float32Array(8 * 256);
    this.hitCount = 0;
    this.topQuad = [null, null, null, null];

    this.skyCanvas = document.createElement('canvas');
    this.skyDirty = true;
    this.lastReadout = '';

    this.resize();
    if (typeof ResizeObserver === 'function') {
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(canvas);
      this.observer.observe(compassViewport);
    } else {
      window.addEventListener('resize', () => this.resize());
    }
    game.events.on('levelLoaded', () => this.frameLevel());
    game.events.on('phase', () => this.frameLevel());
    this.appliedQuality = game.settings.quality;
    game.events.on('settings', () => {
      if (this.appliedQuality === game.settings.quality) return;
      this.appliedQuality = game.settings.quality;
      this.resize();
    });
  }

  /* ------------------------------ sizing -------------------------------- */

  targetDpr() {
    const cap = this.game.quality.dprCap;
    return Math.max(1, Math.min(window.devicePixelRatio || 1, cap));
  }

  resize() {
    this.dpr = this.targetDpr();
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);

    const cw = this.compassViewport.clientWidth;
    const ch = this.compassViewport.clientHeight;
    if (cw > 0 && ch > 0) {
      this.compassCanvas.width = Math.floor(cw * this.dpr);
      this.compassCanvas.height = Math.floor(ch * this.dpr);
    }
    this.skyDirty = true;
    this.frameLevel();
  }

  /** Pick a zoom that fits the whole level at every view angle, leaving room for the HUD. */
  frameLevel() {
    const g = this.game;
    if (!g.level) return;
    const { width: w, height: h } = this;
    const narrow = w < 760;
    const top = narrow ? 96 : 112;
    const bottom = narrow ? 128 : 150;
    const usableH = Math.max(140, h - top - bottom);
    const menuShift = g.phase === 'menu' && w >= 900 && h >= 600;
    const usableW = menuShift ? w * 0.5 : w * 0.92;
    const { u, v } = g.extent;
    this.scale = Math.max(18, Math.min(68, Math.min(usableW / (u * 2), usableH / (v * 2))));
    // Behind the wide title menu the level sits to the right of the panel.
    this.cam.cx = menuShift ? w * 0.7 : w / 2;
    this.cam.cy = top + usableH / 2;
  }

  /* ----------------------------- helpers -------------------------------- */

  /** Projects a world point to the screen using a pooled object (valid until the next frame). */
  pt(x, y, z) {
    const g = this.game;
    const c = this.cam;
    let o = this.pool[this.poolIdx++];
    if (!o) {
      o = { sx: 0, sy: 0, depth: 0, u: 0, v: 0 };
      this.pool.push(o);
    }
    project(x - g.center.x, y - g.center.y, z - g.center.z, c.cos, c.sin, o);
    o.sx = c.cx + o.u * this.scale;
    o.sy = c.cy - o.v * this.scale;
    return o;
  }

  glow(color, blur) {
    this.ctx.shadowColor = color;
    this.ctx.shadowBlur = this.glowEnabled ? blur : 0;
  }

  quad(a, b, c, d, fill, stroke, lineWidth) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.lineTo(c.sx, c.sy);
    ctx.lineTo(d.sx, d.sy);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  recordHit(id, a, b, c, d) {
    const i = this.hitCount * 8;
    if (i + 8 > this.hitCoords.length) {
      const grown = new Float32Array(this.hitCoords.length * 2);
      grown.set(this.hitCoords);
      this.hitCoords = grown;
    }
    const k = this.hitCoords;
    k[i] = a.sx; k[i + 1] = a.sy; k[i + 2] = b.sx; k[i + 3] = b.sy;
    k[i + 4] = c.sx; k[i + 5] = c.sy; k[i + 6] = d.sx; k[i + 7] = d.sy;
    this.hitIds[this.hitCount++] = id;
  }

  recordRectHit(id, x, y, half) {
    const i = this.hitCount * 8;
    if (i + 8 > this.hitCoords.length) {
      const grown = new Float32Array(this.hitCoords.length * 2);
      grown.set(this.hitCoords);
      this.hitCoords = grown;
    }
    const k = this.hitCoords;
    k[i] = x - half; k[i + 1] = y - half; k[i + 2] = x + half; k[i + 3] = y - half;
    k[i + 4] = x + half; k[i + 5] = y + half; k[i + 6] = x - half; k[i + 7] = y + half;
    this.hitIds[this.hitCount++] = id;
  }

  /* ------------------------------- picking ------------------------------ */

  pick(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const k = this.hitCoords;
    for (let n = this.hitCount - 1; n >= 0; n--) {
      const i = n * 8;
      let inside = false;
      for (let a = 0, b = 3; a < 4; b = a++) {
        const xi = k[i + a * 2], yi = k[i + a * 2 + 1];
        const xj = k[i + b * 2], yj = k[i + b * 2 + 1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) inside = !inside;
      }
      if (inside) return this.hitIds[n];
    }
    return null;
  }

  /* -------------------------------- sky --------------------------------- */

  /** Static parts of the backdrop are rendered once per size/quality change. */
  rebuildSky() {
    const { width: w, height: h, dpr } = this;
    const sc = this.skyCanvas;
    sc.width = Math.floor(w * dpr);
    sc.height = Math.floor(h * dpr);
    const ctx = sc.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#040714');
    sky.addColorStop(0.42, '#0c1230');
    sky.addColorStop(0.76, '#1a1438');
    sky.addColorStop(1, '#0c192c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.36;
    const ringR = Math.min(w, h) * 0.25;
    if (this.game.quality.nebula) {
      const neb = ctx.createRadialGradient(cx, cy, ringR * 0.35, cx, cy, ringR * 1.85);
      neb.addColorStop(0, 'rgba(16, 185, 129, 0.14)');
      neb.addColorStop(0.42, 'rgba(56, 189, 248, 0.14)');
      neb.addColorStop(0.72, 'rgba(139, 92, 246, 0.11)');
      neb.addColorStop(1, 'rgba(4, 7, 20, 0)');
      ctx.fillStyle = neb;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR * 1.85, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(5, 8, 22, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, ringR * 0.78, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR * 0.79, 0, TAU);
    ctx.stroke();
    this.skyDirty = false;
  }

  drawSky() {
    const { ctx, width: w, height: h, game } = this;
    if (this.skyDirty) this.rebuildSky();
    ctx.drawImage(this.skyCanvas, 0, 0, w, h);

    const reduced = game.reducedMotion;
    for (const st of game.effects.stars) {
      ctx.globalAlpha = (reduced ? 0.55 : 0.35 + 0.65 * Math.sin(this.t * 1.8 + st.phase)) * 0.72;
      ctx.fillStyle = st.tint;
      ctx.beginPath();
      ctx.arc(st.x * w, st.y * h, st.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const cx = w * 0.5;
    const cy = h * 0.36;
    const ringR = Math.min(w, h) * 0.25;
    const pulse = 1 + 0.03 * Math.sin(this.t * 1.2);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.t * 0.11);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (const [a0, a1] of [[0.1, 1.35], [1.65, 2.75], [3.1, 4.45], [4.85, 5.9]]) {
      ctx.moveTo(Math.cos(a0) * ringR * pulse, Math.sin(a0) * ringR * pulse);
      ctx.arc(0, 0, ringR * pulse, a0, a1);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-this.t * 0.16);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.48)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([28, 12, 8, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, ringR * 0.86, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  drawMotes() {
    const { ctx, width: w, height: h, game } = this;
    if (game.reducedMotion) return;
    for (const m of game.effects.motes) {
      ctx.globalAlpha = MOTE_ALPHA[m.kind] * (0.4 + 0.6 * Math.sin(this.t * 3.8 + m.phase));
      ctx.fillStyle = MOTE_COLORS[m.kind];
      ctx.beginPath();
      ctx.arc(m.x * w, m.y * h, m.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ----------------------------- 3D primitives -------------------------- */

  conduit(a, b, c, d, color) {
    const ctx = this.ctx;
    // Tech seam at 78% height, gold tick near the bottom
    const lx = a.sx + (d.sx - a.sx) * 0.78, ly = a.sy + (d.sy - a.sy) * 0.78;
    const rx = b.sx + (c.sx - b.sx) * 0.78, ry = b.sy + (c.sy - b.sy) * 0.78;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    const l2x = a.sx + (d.sx - a.sx) * 0.24, l2y = a.sy + (d.sy - a.sy) * 0.24;
    const r2x = b.sx + (c.sx - b.sx) * 0.24, r2y = b.sy + (c.sy - b.sy) * 0.24;
    ctx.beginPath();
    ctx.moveTo(l2x + (r2x - l2x) * 0.22, l2y + (r2y - l2y) * 0.22);
    ctx.lineTo(l2x + (r2x - l2x) * 0.78, l2y + (r2y - l2y) * 0.78);
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  /**
   * Draws the camera-facing sides and top of a box. Returns the top face as
   * this.topQuad (pooled points).
   */
  box(x0, x1, y0, y1, z0, z1, colors, opts) {
    const { cos, sin } = this.cam;
    const outline = colors.edge;
    const p = (x, y, z) => this.pt(x, y, z);

    if (cos > 0.001) {
      const a = p(x1, y0, z0), b = p(x1, y0, z1), c = p(x1, y1, z1), d = p(x1, y1, z0);
      this.quad(a, b, c, d, colors.px, outline, 1);
      if (opts.conduit) this.conduit(a, b, c, d, 'rgba(56, 189, 248, 0.34)');
    } else if (cos < -0.001) {
      const a = p(x0, y0, z1), b = p(x0, y0, z0), c = p(x0, y1, z0), d = p(x0, y1, z1);
      this.quad(a, b, c, d, colors.nx, outline, 1);
      if (opts.conduit) this.conduit(a, b, c, d, 'rgba(56, 189, 248, 0.24)');
    }

    if (sin > 0.001) {
      const a = p(x0, y0, z1), b = p(x1, y0, z1), c = p(x1, y1, z1), d = p(x0, y1, z1);
      this.quad(a, b, c, d, colors.pz, outline, 1);
      if (opts.conduit) this.conduit(a, b, c, d, 'rgba(56, 189, 248, 0.30)');
    } else if (sin < -0.001) {
      const a = p(x1, y0, z0), b = p(x0, y0, z0), c = p(x0, y1, z0), d = p(x1, y1, z0);
      this.quad(a, b, c, d, colors.nz, outline, 1);
      if (opts.conduit) this.conduit(a, b, c, d, 'rgba(56, 189, 248, 0.22)');
    }

    const t0 = p(x0, y1, z0), t1 = p(x1, y1, z0), t2 = p(x1, y1, z1), t3 = p(x0, y1, z1);
    this.quad(t0, t1, t2, t3, colors.top, outline, 1);

    if (opts.bevel) {
      const ins = 0.08;
      this.quad(
        p(x0 + ins, y1, z0 + ins), p(x1 - ins, y1, z0 + ins),
        p(x1 - ins, y1, z1 - ins), p(x0 + ins, y1, z1 - ins),
        'rgba(148, 184, 224, 0.08)', 'rgba(251, 191, 36, 0.28)', 0.9
      );
      const ctx = this.ctx;
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + Math.PI / 6;
        const hp = p(mx + Math.cos(a) * 0.23, y1, mz + Math.sin(a) * 0.23);
        if (i === 0) ctx.moveTo(hp.sx, hp.sy); else ctx.lineTo(hp.sx, hp.sy);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }

    const q = this.topQuad;
    q[0] = t0; q[1] = t1; q[2] = t2; q[3] = t3;
  }

  /** A four-step staircase on a solid base, steps sorted back to front. */
  stair(tile, wp, tileId) {
    this.box(wp.x - 0.5, wp.x + 0.5, wp.y - 1, wp.y, wp.z - 0.5, wp.z + 0.5, DECK_PALETTE, { conduit: true });

    const steps = [];
    const N = 4;
    const { cos, sin } = this.cam;
    const g = this.game;
    const scratch = { u: 0, v: 0, depth: 0 };
    for (let i = 0; i < N; i++) {
      const f0 = i / N;
      const f1 = (i + 1) / N;
      const h = (i + 1) / N;
      let x0 = wp.x - 0.5, x1 = wp.x + 0.5, z0 = wp.z - 0.5, z1 = wp.z + 0.5;
      if (tile.dir === 'px') { x0 = wp.x - 0.5 + f0; x1 = wp.x - 0.5 + f1; }
      else if (tile.dir === 'nx') { x0 = wp.x + 0.5 - f1; x1 = wp.x + 0.5 - f0; }
      else if (tile.dir === 'pz') { z0 = wp.z - 0.5 + f0; z1 = wp.z - 0.5 + f1; }
      else if (tile.dir === 'nz') { z0 = wp.z + 0.5 - f1; z1 = wp.z + 0.5 - f0; }
      project((x0 + x1) / 2 - g.center.x, wp.y + h / 2 - g.center.y, (z0 + z1) / 2 - g.center.z, cos, sin, scratch);
      steps.push({ x0, x1, y1: wp.y + h, z0, z1, depth: scratch.depth });
    }
    steps.sort((a, b) => a.depth - b.depth);

    for (const st of steps) {
      this.box(st.x0, st.x1, wp.y, st.y1, st.z0, st.z1, STAIR_PALETTE, {});
      const [a, b, c, d] = this.topQuad;
      this.quad(a, b, c, d, 'rgba(56, 189, 248, 0.08)', 'rgba(125, 211, 252, 0.36)', 0.9);
      this.recordHit(tileId, a, b, c, d);
    }
  }

  /* ------------------------------ scene passes -------------------------- */

  drawSeamPulses() {
    const g = this.game;
    if (g.activeOpticalIds.size === 0) return;
    const { ctx, pal } = this;
    const pulse = 0.65 + 0.35 * Math.sin(this.t * 6.5);

    ctx.save();
    for (const oe of g.level.opticalEdges) {
      if (!g.activeOpticalIds.has(oe.id)) continue;
      const anchor = g.tileById.get(oe.k > 0 ? oe.to : oe.from);
      const dir = oe.k > 0 ? oe.oppDir : oe.stepDir;
      const mid = g.tileBoundaryPos(anchor, dir);
      const isX = dir === 'px' || dir === 'nx';
      const p1 = this.pt(mid.x + (isX ? 0 : -0.49), mid.y + 0.03, mid.z + (isX ? -0.49 : 0));
      const x1 = p1.sx, y1 = p1.sy;
      const p2 = this.pt(mid.x + (isX ? 0 : 0.49), mid.y + 0.03, mid.z + (isX ? 0.49 : 0));
      const x2 = p2.sx, y2 = p2.sy;
      const pm = this.pt(mid.x, mid.y + 0.04, mid.z);

      this.glow('#38bdf8', 18);
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.78 * pulse})`;
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      this.glow(pal.lockGlow, 12);
      ctx.strokeStyle = `rgba(${pal.lockCoreRgb}, ${0.95 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const r = 4.5 + pulse * 1.8;
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.moveTo(pm.sx, pm.sy - r);
      ctx.lineTo(pm.sx + r, pm.sy);
      ctx.lineTo(pm.sx, pm.sy + r);
      ctx.lineTo(pm.sx - r, pm.sy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawBreadcrumbs() {
    const g = this.game;
    if (!g.walking || g.walkQueue.length === 0) return;
    const ctx = this.ctx;
    const pal = this.pal;
    ctx.save();
    for (let i = g.walkStepIdx; i < g.walkQueue.length; i++) {
      const st = g.walkQueue[i];
      const pt = this.pt(st.endPos.x, st.endPos.y + 0.05, st.endPos.z);
      const isGoal = i === g.walkQueue.length - 1;
      const pulse = 0.7 + 0.3 * Math.sin(this.t * 8 - i * 0.8);

      this.glow(st.isOptical ? pal.lockGlow : '#38bdf8', 12);
      ctx.fillStyle = isGoal
        ? `rgba(251, 191, 36, ${0.95 * pulse})`
        : st.isOptical
          ? `rgba(${pal.lockRgb}, ${0.9 * pulse})`
          : `rgba(125, 211, 252, ${0.85 * pulse})`;
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, isGoal ? 4.8 : 3.2, 0, TAU);
      ctx.fill();

      if (isGoal) {
        ctx.strokeStyle = 'rgba(253, 230, 138, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(pt.sx, pt.sy, 10, 6, 0, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawRipplesAndSparks() {
    const { ctx, game, pal } = this;
    for (const rip of game.effects.ripples) {
      const t = rip.age / rip.maxAge;
      const pt = this.pt(rip.x, rip.y, rip.z);
      const rx = this.scale * (0.14 + t * 0.42);
      const ry = rx * 0.56;
      ctx.lineWidth = 2;
      if (rip.reachable) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - t) * 0.92})`;
        ctx.beginPath();
        ctx.ellipse(pt.sx, pt.sy, rx, ry, 0, 0, TAU);
        ctx.stroke();
      } else {
        // Unreachable taps get a dashed ring and a cross, so the cue never relies on colour.
        ctx.strokeStyle = `rgba(${pal.badRgb}, ${(1 - t) * 0.9})`;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.ellipse(pt.sx, pt.sy, rx, ry, 0, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        const c = this.scale * 0.1;
        ctx.beginPath();
        ctx.moveTo(pt.sx - c, pt.sy - c * 0.6);
        ctx.lineTo(pt.sx + c, pt.sy + c * 0.6);
        ctx.moveTo(pt.sx + c, pt.sy - c * 0.6);
        ctx.lineTo(pt.sx - c, pt.sy + c * 0.6);
        ctx.stroke();
      }
    }

    for (const sp of game.effects.sparks) {
      const t = sp.age / sp.maxAge;
      const pt = this.pt(sp.x, sp.y, sp.z);
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = sp.isCyan ? '#7dd3fc' : pal.lock;
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, 2.3 * (1 - t * 0.45), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ------------------------------- main frame --------------------------- */

  frame() {
    const g = this.game;
    const ctx = this.ctx;
    if (!g.level) return;

    if (Math.abs(this.targetDpr() - this.dpr) > 0.01) this.resize();
    this.glowEnabled = g.quality.glow;
    this.pal = g.settings.colorBlind ? PALETTES.colorBlind : PALETTES.normal;
    this.t = g.elapsed * (g.reducedMotion ? 0.25 : 1);
    this.poolIdx = 0;
    this.hitCount = 0;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSky();

    ctx.save();
    if (g.shakeTimer > 0 && !g.reducedMotion) {
      const mag = g.shakePower * Math.min(1, g.shakeTimer);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    const rad = (g.azimuth * Math.PI) / 180;
    this.cam.cos = Math.cos(rad);
    this.cam.sin = Math.sin(rad);
    const { cos, sin } = this.cam;
    const center = g.center;

    const items = this.items;
    items.length = 0;
    const scratch = { u: 0, v: 0, depth: 0 };
    const depthOf = (x, y, z) => project(x - center.x, y - center.y, z - center.z, cos, sin, scratch).depth;

    for (const pil of g.level.pillars) {
      const off = g.groupOffsets.get(pil.group);
      const x = pil.x + off.x, y = pil.y + off.y, z = pil.z + off.z;
      items.push({ kind: 0, pil, x, y, z, depth: depthOf(x, y - 0.5, z) - 0.01 });
    }
    for (const tile of g.level.tiles) {
      const wp = g.tileWorldPos(tile);
      const sortY = tile.type === 'stair' ? wp.y + 0.15 : wp.y - 0.5;
      items.push({ kind: 1, tile, wp, depth: depthOf(wp.x, sortY, wp.z) });
      if (tile.type === 'goal') {
        items.push({ kind: 2, tile, wp, depth: depthOf(wp.x, wp.y + 0.55, wp.z) + 0.05 });
      }
    }
    const wpos = g.walkerPos;
    items.push({ kind: 3, depth: depthOf(wpos.x, wpos.y + 0.35, wpos.z) + 0.04 });
    items.sort((a, b) => a.depth - b.depth);

    const hintOn = g.hintTimer > 0 && g.phase === 'playing';
    for (const item of items) {
      if (item.kind === 0) {
        const r = item.pil.isTip ? 0.22 : 0.34;
        this.box(item.x - r, item.x + r, item.y - 1, item.y, item.z - r, item.z + r, PILLAR_PALETTE, { conduit: !item.pil.isTip });
      } else if (item.kind === 1) {
        this.drawTile(item.tile, item.wp, hintOn);
      } else if (item.kind === 2) {
        drawNexusGoal(this, item.wp);
        const gp = this.pt(item.wp.x, item.wp.y + 1.08, item.wp.z);
        this.recordRectHit(item.tile.id, gp.sx, gp.sy, this.scale * 0.45);
      } else {
        drawWalker(this);
      }
    }

    this.drawSeamPulses();
    this.drawBreadcrumbs();
    this.drawRipplesAndSparks();

    ctx.restore();
    this.drawMotes();
    this.drawCompass();
  }

  drawTile(tile, wp, hintOn) {
    if (tile.type === 'stair') {
      this.stair(tile, wp, tile.id);
      return;
    }
    const g = this.game;
    this.box(wp.x - 0.5, wp.x + 0.5, wp.y - 1, wp.y, wp.z - 0.5, wp.z + 0.5, DECK_PALETTE, { bevel: true, conduit: true });
    const [a, b, c, d] = this.topQuad;
    this.recordHit(tile.id, a, b, c, d);

    const isHint = hintOn && g.hintTileId === tile.id;
    const isHover = g.hoverTileId === tile.id && g.phase === 'playing';
    if (isHint || isHover) {
      const alpha = isHint ? 0.28 + 0.28 * Math.sin(this.t * 7) : 0.22;
      this.quad(
        a, b, c, d,
        isHint ? `rgba(${this.pal.hintRgb}, ${alpha})` : `rgba(56, 189, 248, ${alpha})`,
        isHint ? `rgba(${this.pal.hintRgb}, 0.95)` : 'rgba(125, 211, 252, 0.78)',
        isHint ? 2 : 1.2
      );
    }
    if (tile.type === 'switch') drawQuantumPad(this, tile, wp);
  }

  /* -------------------------------- compass ----------------------------- */

  drawCompass() {
    const canvas = this.compassCanvas;
    const w = canvas.width;
    const h = canvas.height;
    if (w < 2 || h < 2 || !this.compassViewport.offsetParent) return;
    const ctx = this.compassCtx;
    const g = this.game;
    const dpr = this.dpr;
    ctx.clearRect(0, 0, w, h);

    const pxPerDeg = 2.35 * dpr;
    const cx = w / 2;
    const az = g.azimuth;
    const span = Math.ceil(w / 2 / pxPerDeg) + 10;
    const startDeg = Math.floor((az - span) / 5) * 5;
    const endDeg = Math.ceil((az + span) / 5) * 5;

    ctx.textAlign = 'center';
    ctx.font = `700 ${8.5 * dpr}px ${MONO}`;
    for (let deg = startDeg; deg <= endDeg; deg += 5) {
      const x = cx + (deg - az) * pxPerDeg;
      const norm = normAngle(deg);
      const isCard = norm % 90 === 0;
      const isIso = norm % 45 === 0 && !isCard;
      const tickH = isCard ? 13 * dpr : isIso ? 11 * dpr : 6 * dpr;
      ctx.beginPath();
      ctx.moveTo(x, 4 * dpr);
      ctx.lineTo(x, 4 * dpr + tickH);
      ctx.strokeStyle = isIso ? 'rgba(56, 189, 248, 0.78)' : isCard ? 'rgba(241, 245, 249, 0.55)' : 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = (isCard || isIso ? 1.4 : 1) * dpr;
      ctx.stroke();
      if (isIso) {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
        ctx.fillText(`${norm}°`, x, 26 * dpr);
      }
    }

    // Diamonds mark this level's seam angles on the dial.
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 6.5);
    const hintOn = g.hintTimer > 0;
    for (const oe of g.level.opticalEdges) {
      const unlocked = g.hasAllSwitches(oe.requiresSwitches);
      const x = cx + angleDelta(az, oe.lockAngle) * pxPerDeg;
      if (x < -16 || x > w + 16) continue;
      const aligned = g.activeOpticalIds.has(oe.id);
      const hinted = hintOn && g.hintAngle === oe.lockAngle;
      const r = (aligned || hinted ? 5.2 : 3.9) * dpr;

      ctx.save();
      ctx.translate(x, 16 * dpr);
      ctx.rotate(Math.PI / 4);
      if (aligned || hinted) {
        ctx.shadowColor = aligned ? this.pal.lockGlow : this.pal.hint;
        ctx.shadowBlur = this.glowEnabled ? (10 + pulse * 8) * dpr : 0;
      }
      ctx.fillStyle = !unlocked
        ? 'rgba(148, 163, 184, 0.28)'
        : aligned
          ? this.pal.lock
          : hinted
            ? `rgba(${this.pal.hintRgb}, ${0.7 + pulse * 0.3})`
            : '#38bdf8';
      ctx.fillRect(-r * 0.65, -r * 0.65, r * 1.3, r * 1.3);
      if (aligned) {
        // Ring around locked diamonds: a shape cue in addition to colour.
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2 * dpr;
        ctx.strokeRect(-r * 0.95, -r * 0.95, r * 1.9, r * 1.9);
      }
      ctx.restore();
    }

    const text = `${Math.round(normAngle(az)) % 360}°`;
    if (text !== this.lastReadout) {
      this.lastReadout = text;
      this.compassReadout.textContent = text;
    }
  }
}
