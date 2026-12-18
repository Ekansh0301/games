// Vector artwork for the characters and props: the Walker, the nexus core and
// quantum pads. Each function draws with the renderer's context (`r`).

const TAU = Math.PI * 2;

/** Rounded rectangle path with a fallback for browsers without ctx.roundRect. */
function roundedRect(ctx, x, y, w, h, radius) {
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.rect(x, y, w, h);
  }
}

/** Arc-reactor style quantum pad: counter-rotating rings and a glowing core. */
export function drawQuantumPad(r, tile, wp) {
  const { ctx, scale } = r;
  const active = r.game.triggeredSwitches.has(tile.switchId);
  const c = r.pt(wp.x, wp.y + 0.03, wp.z);
  const radius = scale * 0.37;
  const pulse = 0.65 + 0.35 * Math.sin(r.t * 4.5);

  ctx.save();
  ctx.translate(c.sx, c.sy);
  ctx.scale(1, 0.577); // isometric foreshortening of a horizontal disc

  ctx.save();
  ctx.rotate(r.t * (active ? 2.4 : 0.9));
  ctx.strokeStyle = active ? r.pal.padActive : 'rgba(251, 191, 36, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.rotate(-r.t * (active ? 3.2 : 1.5));
  ctx.strokeStyle = active ? r.pal.padActiveBright : '#38bdf8';
  r.glow(active ? r.pal.lockGlow : '#38bdf8', 12 * pulse);
  ctx.lineWidth = 2.6;
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.68, 0, TAU);
  ctx.stroke();
  ctx.restore();

  const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, radius * 0.45);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.45, active ? r.pal.padActiveBright : '#38bdf8');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.45, 0, TAU);
  ctx.fill();
  ctx.restore();
}

const CUBE_EDGES = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7]
];
const cubeOuter = Array.from({ length: 8 }, () => ({ sx: 0, sy: 0 }));
const cubeInner = Array.from({ length: 8 }, () => ({ sx: 0, sy: 0 }));

function fillCube(out, cx, cy, half, rotA, rotB) {
  let i = 0;
  const cosA = Math.cos(rotA), sinA = Math.sin(rotA);
  const cosB = Math.cos(rotB), sinB = Math.sin(rotB);
  for (let xi = -1; xi <= 1; xi += 2) {
    for (let yi = -1; yi <= 1; yi += 2) {
      for (let zi = -1; zi <= 1; zi += 2) {
        const x1 = xi * cosA - zi * sinA;
        const z1 = xi * sinA + zi * cosA;
        const y2 = yi * cosB - z1 * sinB;
        const z2 = yi * sinB + z1 * cosB;
        out[i].sx = cx + x1 * half;
        out[i].sy = cy - y2 * half + z2 * half * 0.22;
        i++;
      }
    }
  }
}

/** The goal: a rotating hypercube inside orbiting rings and a light column. */
export function drawNexusGoal(r, wp) {
  const { ctx, scale: s, game } = r;
  const base = r.pt(wp.x, wp.y + 0.03, wp.z);
  const baseX = base.sx;
  const baseY = base.sy;
  const bob = Math.sin(r.t * 2.4) * 0.1;
  const core = r.pt(wp.x, wp.y + 1.12 + bob, wp.z);
  const cx = core.sx;
  const cy = core.sy;

  ctx.save();

  ctx.save();
  ctx.translate(baseX, baseY);
  ctx.scale(1, 0.577);
  const pedestal = ctx.createRadialGradient(0, 0, 2, 0, 0, s * 0.48);
  pedestal.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
  pedestal.addColorStop(0.55, 'rgba(16, 185, 129, 0.22)');
  pedestal.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = pedestal;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.48, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.36, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Light column; surges after victory.
  const won = game.levelWon;
  const beamAlpha = won ? Math.min(0.65, 0.2 + game.victoryGlow * 0.5) : 0.16;
  const beamW = s * (won ? 0.48 + game.victoryGlow * 0.26 : 0.34);
  const beam = ctx.createLinearGradient(baseX, baseY, baseX, baseY - s * 5);
  beam.addColorStop(0, `rgba(56, 189, 248, ${beamAlpha})`);
  beam.addColorStop(0.45, `rgba(16, 185, 129, ${beamAlpha * 0.65})`);
  beam.addColorStop(0.8, `rgba(251, 191, 36, ${beamAlpha * 0.35})`);
  beam.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = beam;
  ctx.fillRect(baseX - beamW / 2, baseY - s * 5, beamW, s * 5);

  ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
  r.glow('#10b981', 12);
  ctx.lineWidth = 1.8;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.ellipse(cx, cy, s * 0.52, s * 0.22, r.t * 0.85, 0, TAU);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.82)';
  r.glow('#fbbf24', 10);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(cx, cy, s * 0.44, s * 0.2, -r.t * 1.15 + 1.05, 0.2, Math.PI * 1.55);
  ctx.stroke();

  const rotA = r.t * 1.15;
  const rotB = r.t * 0.72;
  fillCube(cubeOuter, cx, cy, s * 0.25, rotA, rotB);
  fillCube(cubeInner, cx, cy, s * 0.125, rotA, rotB);

  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, s * 0.34);
  halo.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  halo.addColorStop(0.35, 'rgba(56, 189, 248, 0.72)');
  halo.addColorStop(0.75, 'rgba(251, 191, 36, 0.25)');
  halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.34, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    ctx.moveTo(cubeInner[i].sx, cubeInner[i].sy);
    ctx.lineTo(cubeOuter[i].sx, cubeOuter[i].sy);
  }
  ctx.stroke();

  r.glow('#38bdf8', 14);
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = 1.65;
  ctx.beginPath();
  for (const [i, j] of CUBE_EDGES) {
    ctx.moveTo(cubeOuter[i].sx, cubeOuter[i].sy);
    ctx.lineTo(cubeOuter[j].sx, cubeOuter[j].sy);
  }
  ctx.stroke();

  ctx.strokeStyle = '#fde68a';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (const [i, j] of CUBE_EDGES) {
    ctx.moveTo(cubeInner[i].sx, cubeInner[i].sy);
    ctx.lineTo(cubeInner[j].sx, cubeInner[j].sy);
  }
  ctx.stroke();

  ctx.restore();
}

/**
 * The Walker: a hooded armoured wanderer with an emerald cape, steel mask and
 * an orbiting spark. Layers are drawn back to front.
 */
export function drawWalker(r) {
  const { ctx, scale: s, game } = r;
  const pos = game.walkerPos;
  const walking = game.walking;
  const stepPhase = walking ? game.walkT * TAU : 0;
  const bob = walking ? Math.abs(Math.sin(stepPhase)) * 0.085 : Math.sin(r.t * 2.4) * 0.015;
  const body = r.pt(pos.x, pos.y + bob, pos.z);
  const p = { sx: body.sx, sy: body.sy };
  const footPt = r.pt(pos.x, pos.y + 0.02, pos.z);
  const foot = { sx: footPt.sx, sy: footPt.sy };

  const facing = game.walkerFacing;
  const relScreenX = Math.sin(facing) * r.cam.sin - Math.cos(facing) * r.cam.cos;
  const faceDir = relScreenX >= -0.05 ? 1 : -1;

  const swayAmp = (walking ? 0.14 : 0.045) + game.capeFlutter * 0.24;
  const capeSway = Math.sin(r.t * (walking ? 9.5 : 3.2)) * s * swayAmp;
  const capeLift = game.capeFlutter * s * 0.18;

  ctx.save();

  // 1. Floor aura and contact shadow
  const aura = ctx.createRadialGradient(foot.sx, foot.sy, 1, foot.sx, foot.sy, s * 0.46);
  aura.addColorStop(0, 'rgba(16, 185, 129, 0.44)');
  aura.addColorStop(0.55, 'rgba(16, 185, 129, 0.14)');
  aura.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.ellipse(foot.sx, foot.sy, s * 0.46, s * 0.24, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(4, 8, 16, 0.62)';
  ctx.beginPath();
  ctx.ellipse(foot.sx, foot.sy, s * 0.23, s * 0.11, 0, 0, TAU);
  ctx.fill();

  // 2. Cape
  const capeGrad = ctx.createLinearGradient(p.sx, p.sy - s * 0.88, p.sx - faceDir * s * 0.35, p.sy);
  capeGrad.addColorStop(0, '#0b5c3d');
  capeGrad.addColorStop(0.55, '#064e3b');
  capeGrad.addColorStop(1, '#022c22');
  ctx.beginPath();
  ctx.moveTo(p.sx - s * 0.17, p.sy - s * 0.78);
  ctx.lineTo(p.sx + s * 0.17, p.sy - s * 0.78);
  ctx.quadraticCurveTo(
    p.sx + s * 0.3 + capeSway * 0.55, p.sy - s * 0.38 - capeLift * 0.4,
    p.sx + s * 0.33 + capeSway - faceDir * s * 0.06, p.sy - s * 0.05 - capeLift
  );
  ctx.quadraticCurveTo(
    p.sx + capeSway * 0.4, p.sy + s * 0.04 - capeLift * 0.4,
    p.sx - s * 0.33 + capeSway - faceDir * s * 0.08, p.sy - s * 0.05 - capeLift * 0.7
  );
  ctx.quadraticCurveTo(
    p.sx - s * 0.3 + capeSway * 0.4, p.sy - s * 0.38,
    p.sx - s * 0.17, p.sy - s * 0.78
  );
  ctx.closePath();
  ctx.fillStyle = capeGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // 3. Boots
  const stride = walking ? Math.sin(stepPhase) * s * 0.065 : 0;
  const drawBoot = (bx, by) => {
    ctx.fillStyle = '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    roundedRect(ctx, bx - s * 0.06, by - s * 0.18, s * 0.12, s * 0.19, s * 0.03);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(bx - s * 0.03, by - s * 0.15, s * 0.035, s * 0.11);
  };
  drawBoot(p.sx - s * 0.085, p.sy + stride * 0.4);
  drawBoot(p.sx + s * 0.085, p.sy - stride * 0.4);

  // 4. Tunic skirt, chestplate and belt
  ctx.beginPath();
  ctx.moveTo(p.sx - s * 0.15, p.sy - s * 0.42);
  ctx.lineTo(p.sx + s * 0.15, p.sy - s * 0.42);
  ctx.lineTo(p.sx + s * 0.21 + capeSway * 0.2, p.sy - s * 0.1);
  ctx.lineTo(p.sx - s * 0.21 + capeSway * 0.2, p.sy - s * 0.1);
  ctx.closePath();
  ctx.fillStyle = '#065f46';
  ctx.fill();
  ctx.strokeStyle = '#022c22';
  ctx.lineWidth = 1;
  ctx.stroke();

  const armor = ctx.createLinearGradient(p.sx - s * 0.19, p.sy - s * 0.78, p.sx + s * 0.19, p.sy - s * 0.42);
  armor.addColorStop(0, '#94a3b8');
  armor.addColorStop(0.45, '#475569');
  armor.addColorStop(1, '#1e293b');
  ctx.beginPath();
  ctx.moveTo(p.sx - s * 0.19, p.sy - s * 0.77);
  ctx.lineTo(p.sx + s * 0.19, p.sy - s * 0.77);
  ctx.lineTo(p.sx + s * 0.15, p.sy - s * 0.41);
  ctx.lineTo(p.sx - s * 0.15, p.sy - s * 0.41);
  ctx.closePath();
  ctx.fillStyle = armor;
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(203, 213, 225, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.sx - s * 0.12, p.sy - s * 0.68);
  ctx.lineTo(p.sx, p.sy - s * 0.56);
  ctx.lineTo(p.sx + s * 0.12, p.sy - s * 0.68);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(p.sx - s * 0.155, p.sy - s * 0.45, s * 0.31, s * 0.06);
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(p.sx - s * 0.045, p.sy - s * 0.455, s * 0.09, s * 0.07);

  // 5. Shoulders and gauntlets
  const drawArm = (side) => {
    const ax = p.sx + side * s * 0.21;
    const ay = p.sy - s * 0.73;
    const swing = walking ? side * Math.sin(stepPhase) * s * 0.04 : 0;
    ctx.fillStyle = side < 0 ? '#64748b' : '#475569';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(ax, ay, s * 0.095, s * 0.075, side * 0.25, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    roundedRect(ctx, ax - s * 0.055, ay + s * 0.04 + swing, s * 0.11, s * 0.26, s * 0.04);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(ax - s * 0.035, ay + s * 0.2 + swing, s * 0.07, s * 0.05);
  };
  drawArm(-1);
  drawArm(1);

  // 6. Mantle and gold clasps
  ctx.fillStyle = '#047857';
  ctx.beginPath();
  ctx.moveTo(p.sx - s * 0.22, p.sy - s * 0.78);
  ctx.quadraticCurveTo(p.sx, p.sy - s * 0.67, p.sx + s * 0.22, p.sy - s * 0.78);
  ctx.lineTo(p.sx + s * 0.18, p.sy - s * 0.85);
  ctx.lineTo(p.sx - s * 0.18, p.sy - s * 0.85);
  ctx.closePath();
  ctx.fill();

  const claspR = Math.max(2.6, s * 0.062);
  const drawClasp = (x, y) => {
    const cg = ctx.createRadialGradient(x - 1, y - 1, 0.5, x, y, claspR);
    cg.addColorStop(0, '#fef3c7');
    cg.addColorStop(0.55, '#fbbf24');
    cg.addColorStop(1, '#92400e');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(x, y, claspR, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  };
  drawClasp(p.sx - s * 0.145, p.sy - s * 0.755);
  drawClasp(p.sx + s * 0.145, p.sy - s * 0.755);

  // 7. Hood
  const headY = p.sy - s * 0.96;
  const hood = ctx.createLinearGradient(p.sx - s * 0.22, headY - s * 0.26, p.sx + s * 0.22, headY + s * 0.18);
  hood.addColorStop(0, '#10b981');
  hood.addColorStop(0.35, '#047857');
  hood.addColorStop(1, '#022c22');
  ctx.beginPath();
  ctx.moveTo(p.sx, headY - s * 0.29);
  ctx.quadraticCurveTo(p.sx + s * 0.24, headY - s * 0.21, p.sx + s * 0.21, headY + s * 0.14);
  ctx.quadraticCurveTo(p.sx, headY + s * 0.22, p.sx - s * 0.21, headY + s * 0.14);
  ctx.quadraticCurveTo(p.sx - s * 0.24, headY - s * 0.21, p.sx, headY - s * 0.29);
  ctx.closePath();
  ctx.fillStyle = hood;
  ctx.fill();
  ctx.strokeStyle = '#022c22';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#04120e';
  ctx.beginPath();
  ctx.ellipse(p.sx + faceDir * s * 0.015, headY - s * 0.01, s * 0.145, s * 0.165, 0, 0, TAU);
  ctx.fill();

  // 8. Steel mask
  const mx = p.sx + faceDir * s * 0.022;
  const my = headY;
  const mw = s * 0.125;
  const mh = s * 0.15;
  const mask = ctx.createLinearGradient(mx - mw, my - mh, mx + mw, my + mh);
  mask.addColorStop(0, '#e2e8f0');
  mask.addColorStop(0.38, '#94a3b8');
  mask.addColorStop(0.72, '#475569');
  mask.addColorStop(1, '#334155');
  ctx.beginPath();
  ctx.moveTo(mx - mw * 0.88, my - mh * 0.72);
  ctx.lineTo(mx, my - mh * 0.94);
  ctx.lineTo(mx + mw * 0.88, my - mh * 0.72);
  ctx.lineTo(mx + mw * 0.95, my + mh * 0.12);
  ctx.lineTo(mx + mw * 0.56, my + mh * 0.86);
  ctx.lineTo(mx, my + mh * 0.96);
  ctx.lineTo(mx - mw * 0.56, my + mh * 0.86);
  ctx.lineTo(mx - mw * 0.95, my + mh * 0.12);
  ctx.closePath();
  ctx.fillStyle = mask;
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.75)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(mx - mw * 0.72, my - mh * 0.42);
  ctx.lineTo(mx, my - mh * 0.25);
  ctx.lineTo(mx + mw * 0.72, my - mh * 0.42);
  ctx.stroke();

  ctx.fillStyle = 'rgba(241, 245, 249, 0.34)';
  ctx.beginPath();
  ctx.moveTo(mx - mw * 0.75, my + mh * 0.05);
  ctx.lineTo(mx - mw * 0.24, my + mh * 0.15);
  ctx.lineTo(mx - mw * 0.48, my + mh * 0.48);
  ctx.closePath();
  ctx.moveTo(mx + mw * 0.75, my + mh * 0.05);
  ctx.lineTo(mx + mw * 0.24, my + mh * 0.15);
  ctx.lineTo(mx + mw * 0.48, my + mh * 0.48);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(mx - mw * 0.52, my + mh * 0.34, mw * 1.04, mh * 0.38);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  for (let g = 0; g < 3; g++) {
    const gy = my + mh * (0.42 + g * 0.11);
    ctx.moveTo(mx - mw * 0.46, gy);
    ctx.lineTo(mx + mw * 0.46, gy);
  }
  ctx.stroke();

  // Glowing eyes
  ctx.save();
  r.glow('#10b981', 10);
  ctx.fillStyle = '#6ee7b7';
  ctx.beginPath();
  ctx.moveTo(mx - mw * 0.65, my - mh * 0.22);
  ctx.lineTo(mx - mw * 0.16, my - mh * 0.11);
  ctx.lineTo(mx - mw * 0.24, my - mh * 0.01);
  ctx.lineTo(mx - mw * 0.62, my - mh * 0.09);
  ctx.closePath();
  ctx.moveTo(mx + mw * 0.65, my - mh * 0.22);
  ctx.lineTo(mx + mw * 0.16, my - mh * 0.11);
  ctx.lineTo(mx + mw * 0.24, my - mh * 0.01);
  ctx.lineTo(mx + mw * 0.62, my - mh * 0.09);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 9. Orbiting spark beside the gauntlet
  const handX = p.sx + faceDir * s * 0.3;
  const handY = p.sy - s * 0.46 + Math.sin(r.t * 4.2) * 1.8;
  const orbitR = s * 0.13;
  const orbit = r.t * 3.8;
  const sparkX = handX + Math.cos(orbit) * orbitR;
  const sparkY = handY + Math.sin(orbit) * orbitR * 0.58;

  ctx.save();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.ellipse(handX, handY, orbitR, orbitR * 0.58, 0.35, 0, TAU);
  ctx.stroke();
  r.glow('#10b981', 14);
  ctx.fillStyle = '#a7f3d0';
  ctx.beginPath();
  ctx.arc(sparkX, sparkY, Math.max(2.3, s * 0.052), 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.arc(handX - Math.cos(orbit) * orbitR, handY - Math.sin(orbit) * orbitR * 0.58, Math.max(1.4, s * 0.03), 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}
