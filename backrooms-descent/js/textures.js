// Procedural canvas texture bank (zero external assets). Textures are built once and shared
// by every level; they are cached here and intentionally NOT disposed on level change.
import { THREE } from './three.js';
import { GRID_SIZE } from './config.js';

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

  // --- LEVEL 0: YELLOW CHEVRON WALLPAPER + BASEBOARD ---
  {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#cab96b';
    ctx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? 'rgba(148,130,56,0.16)' : 'rgba(226,214,132,0.12)';
      ctx.fillRect(x, 0, 16, 512);
    }
    ctx.strokeStyle = 'rgba(130,112,44,0.32)';
    ctx.lineWidth = 2;
    for (let col = 0; col < 8; col++) {
      const cx = col * 64 + 32;
      for (let row = 0; row < 10; row++) {
        const cy = row * 52 + (col % 2) * 26;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 15); ctx.lineTo(cx + 11, cy - 2); ctx.lineTo(cx + 5, cy - 2);
        ctx.lineTo(cx + 5, cy + 11); ctx.lineTo(cx - 5, cy + 11); ctx.lineTo(cx - 5, cy - 2);
        ctx.lineTo(cx - 11, cy - 2); ctx.closePath(); ctx.stroke();
      }
    }
    // Damp stains near bottom
    for (let i = 0; i < 16; i++) {
      const wx = Math.random() * 512, wh = 65 + Math.random() * 130;
      const g = ctx.createLinearGradient(0, 512, 0, 512 - wh);
      g.addColorStop(0, 'rgba(64,54,20,0.58)');
      g.addColorStop(1, 'rgba(64,54,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(wx, 495, 40 + Math.random() * 55, wh, 0, Math.PI, Math.PI * 2); ctx.fill();
    }
    // Baseboard
    ctx.fillStyle = '#4c3b22'; ctx.fillRect(0, 476, 512, 36);
    ctx.fillStyle = '#685230'; ctx.fillRect(0, 476, 512, 4);
    addNoise(ctx, 512, 512, 16);
    TexBank.l0Wall = makeTex(c, 1, 1);
  }

  // --- LEVEL 0: MOIST BEIGE CARPET ---
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#9c8a52'; ctx.fillRect(0, 0, 256, 256);
    addNoise(ctx, 256, 256, 36);
    for (let i = 0; i < 12; i++) {
      const px = Math.random() * 256, py = Math.random() * 256, r = 18 + Math.random() * 44;
      const g = ctx.createRadialGradient(px, py, 2, px, py, r);
      g.addColorStop(0, 'rgba(58,48,20,0.28)'); g.addColorStop(1, 'rgba(58,48,20,0)');
      ctx.fillStyle = g; ctx.fillRect(px - r, py - r, r * 2, r * 2);
    }
    TexBank.l0Floor = makeTex(c, GRID_SIZE, GRID_SIZE);
  }

  // --- LEVEL 0: SPECKLED ACOUSTIC CEILING ---
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#c1ba90'; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = Math.random() < 0.65 ? 'rgba(72,68,46,0.34)' : 'rgba(235,230,192,0.24)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    ctx.fillStyle = '#8a8466';
    ctx.fillRect(0, 0, 256, 6); ctx.fillRect(0, 125, 256, 6); ctx.fillRect(0, 250, 256, 6);
    ctx.fillRect(0, 0, 6, 256); ctx.fillRect(125, 0, 6, 256); ctx.fillRect(250, 0, 6, 256);
    TexBank.l0Ceil = makeTex(c, GRID_SIZE, GRID_SIZE);
    TexBank.l0Tile = makeTex(c, 1, 1);
  }

  // --- LEVEL 0: FLUORESCENT PANEL & GRAFFITI ---
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff9d8'; ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = 'rgba(170,160,115,0.4)';
    for (let x = 0; x < 256; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 128); ctx.stroke(); }
    ctx.strokeStyle = '#6c6852'; ctx.lineWidth = 10; ctx.strokeRect(0, 0, 256, 128);
    TexBank.lightPanel = makeTex(c, 1, 1);
  }
  {
    const labels = ['EXIT --->', 'DON\'T RUN', 'TURN OFF LIGHT', 'IT HEARS'];
    TexBank.graffiti = labels.map((txt) => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 192;
      const ctx = c.getContext('2d');
      ctx.font = 'bold 52px "Courier New", monospace';
      ctx.fillStyle = 'rgba(24, 20, 14, 0.85)';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, 256, 96);
      const t = new THREE.CanvasTexture(c);
      t.encoding = THREE.sRGBEncoding;
      return t;
    });
  }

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
    TexBank.l1Floor = makeTex(c, GRID_SIZE, GRID_SIZE);
    TexBank.l1Ceil = makeTex(c, GRID_SIZE, GRID_SIZE);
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
    TexBank.l2Floor = makeTex(c, GRID_SIZE * 2, GRID_SIZE * 2);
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
    TexBank.l37Floor = makeTex(c, GRID_SIZE, GRID_SIZE);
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
    TexBank.water = makeTex(c, GRID_SIZE * 1.5, GRID_SIZE * 1.5);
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
