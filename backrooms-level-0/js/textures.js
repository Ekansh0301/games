// Procedural canvas textures (wallpaper, carpet, ceiling, signs, graffiti).

import { GRID_SIZE } from './config.js';

export const Textures = {};

export function createProceduralTextures(maxAniso) {
  const setupTex = (canvas, repeatX = 1, repeatY = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, maxAniso);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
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

    Textures.wallpaper = setupTex(c, 1, 1);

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
    Textures.wallpaperBump = setupTex(bCan, 1, 1);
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

    Textures.carpet = setupTex(c, GRID_SIZE, GRID_SIZE);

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
    Textures.carpetBump = setupTex(cbCan, GRID_SIZE, GRID_SIZE);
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

    Textures.ceiling = setupTex(c, GRID_SIZE, GRID_SIZE);
    Textures.singleCeilingTile = setupTex(c, 1, 1);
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

    Textures.lightPanel = setupTex(c, 1, 1);
  }

  // --- E. INDUSTRIAL METAL EMERGENCY EXIT DOOR ---
  {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#4e544d';
    ctx.fillRect(0, 0, 256, 512);

    // Metallic scratches & rust grime
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(42, 34, 24, ${0.12 + Math.random() * 0.16})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 512, 18 + Math.random() * 45, 4 + Math.random() * 14);
    }

    // Heavy frame border
    ctx.strokeStyle = '#292d28';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 242, 498);

    // Reinforced vertical glass slit
    ctx.fillStyle = '#181c19';
    ctx.fillRect(102, 54, 52, 124);
    ctx.strokeStyle = '#6d756b';
    ctx.lineWidth = 4;
    ctx.strokeRect(102, 54, 52, 124);

    // Push bar across middle
    ctx.fillStyle = '#8b9288';
    ctx.fillRect(24, 256, 208, 28);
    ctx.fillStyle = '#393e38';
    ctx.fillRect(24, 280, 208, 6);

    // Hazard stripes near bottom
    ctx.save();
    ctx.beginPath();
    ctx.rect(16, 420, 224, 42);
    ctx.clip();
    ctx.fillStyle = '#c4a62f';
    ctx.fillRect(16, 420, 224, 42);
    ctx.fillStyle = '#20211c';
    for (let sx = -40; sx < 280; sx += 32) {
      ctx.beginPath();
      ctx.moveTo(sx, 462);
      ctx.lineTo(sx + 16, 462);
      ctx.lineTo(sx + 34, 420);
      ctx.lineTo(sx + 18, 420);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Stencil text
    ctx.fillStyle = '#d7dfd2';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('EMERGENCY EXIT', 128, 228);

    Textures.exitDoor = setupTex(c, 1, 1);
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
    Textures.vent = setupTex(c, 1, 1);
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
  Textures.graffiti = scrawls.map((text) => {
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

  // --- H. EXIT SIGN TEXTURES (LOCKED RED / UNLOCKED GREEN) ---
  const makeExitSign = (bg, fg, glow) => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#181816';
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = bg;
    ctx.fillRect(10, 10, 236, 76);
    ctx.shadowColor = glow;
    ctx.shadowBlur = 16;
    ctx.fillStyle = fg;
    ctx.font = 'bold 54px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', 128, 50);
    return setupTex(c, 1, 1);
  };
  Textures.exitSignLocked = makeExitSign('#3b1111', '#ff544a', '#ff2211');
  Textures.exitSignUnlocked = makeExitSign('#0f3d1d', '#7dff9f', '#22ff66');

  // --- I. SOFT RADIAL GLOW (sprite halo for breaker LEDs and the exit beacon) ---
  {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    Textures.glow = new THREE.CanvasTexture(c);
  }
}
