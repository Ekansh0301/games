// Procedural canvas texture bank (zero external assets). Textures are built once and shared
// by every level; they are cached here and intentionally NOT disposed on level change.
// Floor / ceiling textures are created with repeat 1: the level builder sets the tiling
// (one tile per grid cell) because the grid size differs per level.
import { THREE } from './three.js';

export const TexBank = {};

/** Re-applies anisotropic filtering to every cached texture (quality setting). */
export function setTextureAnisotropy(level) {
  const apply = (t) => {
    if (t && t.isTexture && t.anisotropy !== level) { t.anisotropy = level; t.needsUpdate = true; }
  };
  Object.values(TexBank).forEach((v) => (Array.isArray(v) ? v.forEach(apply) : apply(v)));
}

export function buildAllTextures(maxAniso) {
  const makeTex = (canvas, rx = 1, ry = 1) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = Math.min(8, maxAniso || 4);
    t.encoding = THREE.sRGBEncoding;
    return t;
  };

  const addNoise = (ctx, w, h, amp) => {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * amp;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  };

  // --- A. ICONIC LEVEL 0 DAMP YELLOW WALLPAPER (512x512) ---
  {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');

    // Base sickly mono-yellow
    ctx.fillStyle = '#c8b96a';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle vertical stripes
    for (let x = 0; x < 512; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? 'rgba(155, 138, 62, 0.14)' : 'rgba(222, 210, 128, 0.10)';
      ctx.fillRect(x, 0, 16, 512);
    }

    // Classic Backrooms repeating vertical chevron/arrow damask motif
    ctx.strokeStyle = 'rgba(132, 114, 46, 0.28)';
    ctx.lineWidth = 2;
    for (let col = 0; col < 8; col++) {
      const cx = col * 64 + 32;
      for (let row = 0; row < 10; row++) {
        const cy = row * 52 + ((col % 2) * 26);
        // Stylized arrow/chevron diamond
        ctx.beginPath();
        ctx.moveTo(cx, cy - 16);
        ctx.lineTo(cx + 12, cy - 2);
        ctx.lineTo(cx + 6, cy - 2);
        ctx.lineTo(cx + 6, cy + 12);
        ctx.lineTo(cx - 6, cy + 12);
        ctx.lineTo(cx - 6, cy - 2);
        ctx.lineTo(cx - 12, cy - 2);
        ctx.closePath();
        ctx.stroke();

        // Inner vertical dot accents
        ctx.fillStyle = 'rgba(120, 102, 40, 0.24)';
        ctx.fillRect(cx - 1.5, cy - 4, 3, 10);
      }
    }

    // Grime mottling patches
    for (let i = 0; i < 48; i++) {
      const gx = Math.random() * 512;
      const gy = Math.random() * 480;
      const gr = 18 + Math.random() * 55;
      const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
      grad.addColorStop(0, `rgba(92, 80, 32, ${0.06 + Math.random() * 0.1})`);
      grad.addColorStop(1, 'rgba(92, 80, 32, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }

    // Creeping damp water stains rising from bottom
    for (let i = 0; i < 16; i++) {
      const wx = Math.random() * 512;
      const wh = 70 + Math.random() * 145;
      const ww = 35 + Math.random() * 75;
      const wGrad = ctx.createLinearGradient(0, 512, 0, 512 - wh);
      wGrad.addColorStop(0, 'rgba(66, 56, 22, 0.56)');
      wGrad.addColorStop(0.5, 'rgba(84, 72, 28, 0.25)');
      wGrad.addColorStop(1, 'rgba(84, 72, 28, 0)');
      ctx.fillStyle = wGrad;
      ctx.beginPath();
      ctx.ellipse(wx, 495, ww, wh, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }

    // Vertical wallpaper seam lines
    for (let sx = 128; sx < 512; sx += 128) {
      ctx.fillStyle = 'rgba(62, 52, 20, 0.28)';
      ctx.fillRect(sx, 0, 2, 476);
      ctx.fillStyle = 'rgba(235, 224, 150, 0.14)';
      ctx.fillRect(sx + 2, 0, 1, 476);
    }

    // Subtle top ceiling shadow line
    const topGrad = ctx.createLinearGradient(0, 0, 0, 36);
    topGrad.addColorStop(0, 'rgba(35, 30, 12, 0.45)');
    topGrad.addColorStop(1, 'rgba(35, 30, 12, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, 512, 36);

    // Dark brown wooden baseboard trim at bottom
    ctx.fillStyle = '#4a3a21';
    ctx.fillRect(0, 476, 512, 36);
    ctx.fillStyle = '#624d2d';
    ctx.fillRect(0, 476, 512, 4);
    ctx.fillStyle = '#2d2212';
    ctx.fillRect(0, 480, 512, 2);
    ctx.fillRect(0, 506, 512, 6);

    // Fine paper noise
    const imgData = ctx.getImageData(0, 0, 512, 512);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 14;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(imgData, 0, 0);

    TexBank.l0Wall = makeTex(c, 1, 1);

    // Generate matching monochrome bump texture for wallpaper seams & relief
    const bCan = document.createElement('canvas');
    bCan.width = 512; bCan.height = 512;
    const bCtx = bCan.getContext('2d');
    bCtx.drawImage(c, 0, 0);
    const bImg = bCtx.getImageData(0, 0, 512, 512);
    const bd = bImg.data;
    for (let i = 0; i < bd.length; i += 4) {
      const lum = bd[i] * 0.3 + bd[i + 1] * 0.59 + bd[i + 2] * 0.11;
      bd[i] = bd[i + 1] = bd[i + 2] = lum;
    }
    bCtx.putImageData(bImg, 0, 0);
    TexBank.l0WallBump = makeTex(bCan, 1, 1);
  }

  // --- B. MOIST BEIGE-OCHRE OFFICE CARPET (512x512) ---
  {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#9c8a52';
    ctx.fillRect(0, 0, 512, 512);

    // Woven carpet fiber noise
    const imgData = ctx.getImageData(0, 0, 512, 512);
    const d = imgData.data;
    for (let y = 0; y < 512; y++) {
      for (let x = 0; x < 512; x++) {
        const idx = (y * 512 + x) * 4;
        const weave = ((x % 4 === 0 ? 6 : -3) + (y % 4 === 0 ? 5 : -2));
        const grain = (Math.random() - 0.5) * 28;
        d[idx] = Math.max(0, Math.min(255, 152 + weave + grain));
        d[idx + 1] = Math.max(0, Math.min(255, 134 + weave + grain * 0.9));
        d[idx + 2] = Math.max(0, Math.min(255, 76 + weave * 0.7 + grain * 0.7));
      }
    }
    ctx.putImageData(imgData, 0, 0);

    // Damp dark stains & worn footsteps
    for (let i = 0; i < 24; i++) {
      const px = Math.random() * 512;
      const py = Math.random() * 512;
      const pr = 22 + Math.random() * 70;
      const grad = ctx.createRadialGradient(px, py, 4, px, py, pr);
      grad.addColorStop(0, `rgba(62, 52, 24, ${0.18 + Math.random() * 0.18})`);
      grad.addColorStop(1, 'rgba(62, 52, 24, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }

    // Subtle carpet tile seam lines
    ctx.strokeStyle = 'rgba(65, 56, 26, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 510, 510);

    TexBank.l0Floor = makeTex(c, 1, 1);

    // Carpet loop-pile bump map
    const cbCan = document.createElement('canvas');
    cbCan.width = 512; cbCan.height = 512;
    const cbCtx = cbCan.getContext('2d');
    cbCtx.drawImage(c, 0, 0);
    const cbImg = cbCtx.getImageData(0, 0, 512, 512);
    const cbd = cbImg.data;
    for (let i = 0; i < cbd.length; i += 4) {
      const lum = cbd[i] * 0.3 + cbd[i + 1] * 0.59 + cbd[i + 2] * 0.11;
      cbd[i] = cbd[i + 1] = cbd[i + 2] = lum;
    }
    cbCtx.putImageData(cbImg, 0, 0);
    TexBank.l0FloorBump = makeTex(cbCan, 1, 1);
  }

  // --- C. ACOUSTIC DROP CEILING TILE GRID (512x512) ---
  {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#bfb88e';
    ctx.fillRect(0, 0, 512, 512);

    // Acoustic pinholes / speckles
    for (let i = 0; i < 3800; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const s = Math.random() < 0.7 ? 1.5 : 2.6;
      ctx.fillStyle = Math.random() < 0.65 ? 'rgba(80, 76, 52, 0.34)' : 'rgba(230, 224, 185, 0.25)';
      ctx.fillRect(x, y, s, s);
    }

    // Occasional subtle ceiling water stain
    const st = ctx.createRadialGradient(140, 140, 8, 140, 140, 95);
    st.addColorStop(0, 'rgba(112, 96, 54, 0.25)');
    st.addColorStop(1, 'rgba(112, 96, 54, 0)');
    ctx.fillStyle = st;
    ctx.fillRect(40, 40, 200, 200);

    // Metallic T-bar drop-ceiling grid (2x2 tiles per cell)
    ctx.fillStyle = '#8b8568';
    ctx.fillRect(0, 0, 512, 10);
    ctx.fillRect(0, 251, 512, 10);
    ctx.fillRect(0, 502, 512, 10);
    ctx.fillRect(0, 0, 10, 512);
    ctx.fillRect(251, 0, 10, 512);
    ctx.fillRect(502, 0, 10, 512);

    ctx.strokeStyle = 'rgba(42, 40, 28, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, 241, 241);
    ctx.strokeRect(261, 10, 241, 241);
    ctx.strokeRect(10, 261, 241, 241);
    ctx.strokeRect(261, 261, 241, 241);

    TexBank.l0Ceil = makeTex(c, 1, 1);
    TexBank.l0Tile = makeTex(c, 1, 1);
  }

  // --- D. FLUORESCENT LIGHT PANEL DIFFUSER ---
  {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff9d6';
    ctx.fillRect(0, 0, 256, 128);

    // Subtle diffuser grid lines
    ctx.strokeStyle = 'rgba(180, 170, 120, 0.35)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 256; x += 8) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 128); ctx.stroke();
    }
    for (let y = 0; y < 128; y += 8) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }
    // Inner fluorescent tube glow bars
    const g1 = ctx.createLinearGradient(0, 20, 0, 56);
    g1.addColorStop(0, 'rgba(255,255,245,0)');
    g1.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    g1.addColorStop(1, 'rgba(255,255,245,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(8, 20, 240, 36);
    ctx.fillRect(8, 72, 240, 36);

    // Metal trim border
    ctx.strokeStyle = '#6c6852';
    ctx.lineWidth = 10;
    ctx.strokeRect(0, 0, 256, 128);

    TexBank.lightPanel = makeTex(c, 1, 1);
  }

  // --- F. WALL VENT DECAL ---
  {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#736d53';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#211f17';
    for (let y = 14; y < 114; y += 14) {
      ctx.fillRect(12, y, 104, 7);
    }
    ctx.strokeStyle = '#474331';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 122, 122);
    TexBank.vent = makeTex(c, 1, 1);
  }

  // --- G. CRYPTIC WALL SCRAWL DECALS ---
  const scrawls = [
    "DON'T MOVE",
    "TURN OFF LIGHT",
    "IT HEARS",
    "LEVEL 0\nEXIT --->",
    "NO WAY OUT\n|||| |||| |||",
    "DON'T RUN"
  ];
  TexBank.graffiti = scrawls.map((text) => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 256);

    ctx.save();
    ctx.translate(256, 128);
    ctx.rotate((Math.random() - 0.5) * 0.12);
    ctx.font = 'bold 44px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = text.split('\n');
    lines.forEach((line, idx) => {
      const yOff = (idx - (lines.length - 1) / 2) * 56;
      // Jagged distressed marker/charcoal look
      ctx.fillStyle = 'rgba(24, 20, 15, 0.82)';
      ctx.fillText(line, 0, yOff);
      ctx.strokeStyle = 'rgba(18, 14, 10, 0.65)';
      ctx.lineWidth = 2;
      ctx.strokeText(line, 2, yOff + 1);
    });
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  });

  // --- LEVEL 1: CONCRETE WALL WITH YELLOW/BLACK HAZARD STRIPES ---
  {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#6f7375'; ctx.fillRect(0, 0, 512, 512);
    // Concrete formwork seams & moisture patches
    for (let i = 0; i < 42; i++) {
      const x = Math.random() * 512, y = Math.random() * 512, r = 24 + Math.random() * 72;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, 'rgba(38,40,42,0.28)'); g.addColorStop(1, 'rgba(38,40,42,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.strokeStyle = 'rgba(32,34,36,0.45)'; ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 508, 254); ctx.strokeRect(2, 256, 508, 254);
    // Hazard stripe band near bottom
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 392, 512, 52); ctx.clip();
    ctx.fillStyle = '#cca426'; ctx.fillRect(0, 392, 512, 52);
    ctx.fillStyle = '#1b1d1e';
    for (let sx = -64; sx < 576; sx += 44) {
      ctx.beginPath();
      ctx.moveTo(sx, 444); ctx.lineTo(sx + 22, 444);
      ctx.lineTo(sx + 48, 392); ctx.lineTo(sx + 26, 392);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    addNoise(ctx, 512, 512, 26);
    TexBank.l1Wall = makeTex(c, 1, 1);
  }

  // --- LEVEL 1: OIL-STAINED CONCRETE FLOOR & CEILING + CRATE ---
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#55595c'; ctx.fillRect(0, 0, 256, 256);
    addNoise(ctx, 256, 256, 30);
    ctx.strokeStyle = 'rgba(28,30,32,0.45)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, 254, 254);
    TexBank.l1Floor = makeTex(c, 1, 1);
    TexBank.l1Ceil = makeTex(c, 1, 1);
  }
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8b6e46'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#4e3b22'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, 242, 242);
    ctx.lineWidth = 6;
    for (let y = 50; y < 220; y += 50) { ctx.beginPath(); ctx.moveTo(14, y); ctx.lineTo(242, y); ctx.stroke(); }
    ctx.fillStyle = '#241d12'; ctx.font = 'bold 34px monospace'; ctx.textAlign = 'center';
    ctx.fillText('M.E.G.', 128, 138);
    addNoise(ctx, 256, 256, 18);
    TexBank.crate = makeTex(c, 1, 1);
  }

  // --- LEVEL 2: GRIMY DARK BRICK/CONCRETE WALL & METAL GRATE FLOOR ---
  {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#3d3632'; ctx.fillRect(0, 0, 512, 512);
    // Industrial cinderblock / grimy brick rows
    const bh = 32, bw = 64;
    for (let y = 0; y < 512; y += bh) {
      const off = ((y / bh) % 2) * (bw / 2);
      for (let x = -bw; x < 512 + bw; x += bw) {
        const shade = 52 + Math.floor(Math.random() * 24);
        ctx.fillStyle = `rgb(${shade + 8}, ${shade}, ${shade - 4})`;
        ctx.fillRect(x + off + 2, y + 2, bw - 4, bh - 4);
      }
    }
    // Rust & soot streaks
    for (let i = 0; i < 24; i++) {
      const rx = Math.random() * 512;
      const g = ctx.createLinearGradient(0, 0, 0, 240 + Math.random() * 260);
      g.addColorStop(0, 'rgba(84,36,16,0.38)'); g.addColorStop(1, 'rgba(18,14,12,0)');
      ctx.fillStyle = g; ctx.fillRect(rx, 0, 18 + Math.random() * 32, 512);
    }
    addNoise(ctx, 512, 512, 24);
    TexBank.l2Wall = makeTex(c, 1, 1);
  }
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1b1c1d'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#5a5d60'; ctx.lineWidth = 4;
    for (let i = 0; i <= 256; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
    }
    ctx.strokeStyle = '#735036'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 250, 250);
    TexBank.l2Floor = makeTex(c, 1, 1);
  }

  // --- LEVEL 37: GLOSSY WHITE CERAMIC TILE GRID & WATER CAUSTICS ---
  {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e7f2f2'; ctx.fillRect(0, 0, 512, 512);
    const step = 64;
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += step) {
        const v = 232 + Math.floor(Math.random() * 16);
        ctx.fillStyle = `rgb(${v - 6}, ${v + 4}, ${v + 6})`;
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
        // Subtle ceramic highlight
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(x + 4, y + 4, step - 8, 6);
      }
    }
    ctx.strokeStyle = '#8faeb3'; ctx.lineWidth = 3;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    // Turquoise waterline tint along bottom
    const wg = ctx.createLinearGradient(0, 512, 0, 420);
    wg.addColorStop(0, 'rgba(32,165,180,0.45)'); wg.addColorStop(1, 'rgba(32,165,180,0)');
    ctx.fillStyle = wg; ctx.fillRect(0, 420, 512, 92);
    TexBank.l37Wall = makeTex(c, 1, 1);
    TexBank.l37Floor = makeTex(c, 1, 1);
  }
  {
    // Shimmering water caustics texture
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#2da8b8'; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(180, 252, 255, 0.42)'; ctx.lineWidth = 3;
    for (let i = 0; i < 28; i++) {
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, 14 + Math.random() * 34, 0, Math.PI * 2);
      ctx.stroke();
    }
    TexBank.water = makeTex(c, 1, 1);
  }

  // --- SHARED EXIT DOORS & SIGNS ---
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#474d4a'; ctx.fillRect(0, 0, 256, 512);
    ctx.strokeStyle = '#222624'; ctx.lineWidth = 14; ctx.strokeRect(7, 7, 242, 498);
    ctx.fillStyle = '#141918'; ctx.fillRect(96, 58, 64, 120);
    ctx.fillStyle = '#8b928d'; ctx.fillRect(24, 258, 208, 28);
    ctx.fillStyle = '#d4dcd6'; ctx.font = 'bold 22px monospace'; ctx.textAlign = 'center';
    ctx.fillText('EXIT ACCESS', 128, 226);
    TexBank.exitDoor = makeTex(c, 1, 1);
  }
  const makeSign = (bg, fg) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#181816'; ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = bg; ctx.fillRect(10, 10, 236, 76);
    ctx.fillStyle = fg; ctx.font = 'bold 52px monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', 128, 50);
    return makeTex(c, 1, 1);
  };
  TexBank.signLocked = makeSign('#3c1010', '#ff5448');
  TexBank.signUnlocked = makeSign('#0e3e1c', '#76ff9a');
}
