// Procedural canvas textures: no external image files, so the world runs fully offline.
import * as THREE from 'three';

let seed = 1337;
export function rand() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
export function rnd(a, b) { return a + rand() * (b - a); }

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Tileable value noise sampled on an integer grid (period = grid size).
function noiseLayer(size, cells, amp, ctx, color) {
  const g = [];
  for (let i = 0; i < cells * cells; i++) g.push(rand());
  const img = ctx.getImageData(0, 0, size, size), d = img.data;
  const s = size / cells;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const gx = x / s, gy = y / s, x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0, x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const v = (g[y0 % cells * cells + x0 % cells] * (1 - sx) + g[y0 % cells * cells + x1] * sx) * (1 - sy)
      + (g[y1 * cells + x0 % cells] * (1 - sx) + g[y1 * cells + x1] * sx) * sy;
    const k = (v - 0.5) * amp, i = (y * size + x) * 4;
    if (color) { d[i] += k * color[0]; d[i + 1] += k * color[1]; d[i + 2] += k * color[2]; }
    else { d[i] += k; d[i + 1] += k; d[i + 2] += k; }
  }
  ctx.putImageData(img, 0, 0);
}

function speckle(ctx, size, n, colors, rmin, rmax, alpha = 1) {
  ctx.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[(rand() * colors.length) | 0];
    const r = rnd(rmin, rmax);
    ctx.fillRect(rand() * size, rand() * size, r, r);
  }
  ctx.globalAlpha = 1;
}

function toTex(c, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const cache = {};
function memo(k, f) { return cache[k] || (cache[k] = f()); }

export const T = {
  plaster: () => memo('plaster', () => {
    const S = 512, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#ecebe6'; x.fillRect(0, 0, S, S);
    noiseLayer(S, 8, 12, x); noiseLayer(S, 32, 6, x); noiseLayer(S, 128, 7, x);
    // monsoon streaks: faint vertical grime
    for (let i = 0; i < 40; i++) {
      const px = rand() * S, h = rnd(40, 260);
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(90,85,75,0.06)'); g.addColorStop(1, 'rgba(90,85,75,0)');
      x.fillStyle = g; x.fillRect(px, rand() * S, rnd(2, 8), h);
    }
    return toTex(c);
  }),
  concrete: () => memo('concrete', () => {
    const S = 512, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#a9a69e'; x.fillRect(0, 0, S, S);
    noiseLayer(S, 8, 40, x); noiseLayer(S, 64, 22, x);
    speckle(x, S, 4000, ['#8d8a83', '#bdb9b0', '#77736b'], 1, 2.5, 0.5);
    return toTex(c);
  }),
  roof: () => memo('roof', () => {
    const S = 512, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#9b978d'; x.fillRect(0, 0, S, S);
    noiseLayer(S, 4, 50, x); noiseLayer(S, 32, 26, x);
    for (let i = 0; i < 30; i++) { // damp patches typical of flat Dhaka roofs
      x.fillStyle = `rgba(60,62,55,${rnd(0.05, 0.18)})`;
      x.beginPath(); x.ellipse(rand() * S, rand() * S, rnd(20, 90), rnd(15, 60), rand() * 3, 0, 7); x.fill();
    }
    return toTex(c);
  }),
  brick: () => memo('brick', () => {
    const W = 512, H = 512, c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#b9b2a4'; x.fillRect(0, 0, W, H); // mortar
    const bw = 64, bh = 21.3;
    for (let r = 0; r < H / bh; r++) for (let k = -1; k < W / bw + 1; k++) {
      const ox = (r % 2) * bw / 2;
      const h = rnd(-12, 12), l = rnd(-10, 10);
      x.fillStyle = `hsl(${10 + h * 0.4},${52 + h}%,${36 + l}%)`;
      x.fillRect(k * bw + ox + 1.5, r * bh + 1.5, bw - 3, bh - 3);
    }
    noiseLayer(W, 16, 22, x);
    return toTex(c);
  }),
  grass: () => memo('grass', () => {
    const S = 512, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#5a7f34'; x.fillRect(0, 0, S, S);
    noiseLayer(S, 4, 40, x, [0.6, 1, 0.4]); noiseLayer(S, 16, 30, x, [0.7, 1, 0.5]);
    for (let i = 0; i < 9000; i++) {
      const px = rand() * S, py = rand() * S, l = rnd(3, 9), a = rnd(-0.5, 0.5);
      x.strokeStyle = `hsla(${rnd(75, 105)},${rnd(35, 60)}%,${rnd(22, 45)}%,0.7)`;
      x.lineWidth = 1; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.sin(a) * l, py - Math.cos(a) * l); x.stroke();
    }
    return toTex(c);
  }),
  dirt: () => memo('dirt', () => {
    const S = 512, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#8f7556'; x.fillRect(0, 0, S, S);
    noiseLayer(S, 8, 40, x); noiseLayer(S, 64, 25, x);
    speckle(x, S, 3000, ['#6e5a42', '#a88d6b', '#5d4b37'], 1, 3, 0.7);
    return toTex(c);
  }),
  paving: () => memo('paving', () => { // 30cm interlocking concrete pavers
    const S = 512, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#8a857b'; x.fillRect(0, 0, S, S);
    const n = 8, s = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const l = rnd(-8, 8);
      x.fillStyle = (i + j) % 2 ? `hsl(30,8%,${62 + l}%)` : `hsl(15,30%,${52 + l}%)`;
      x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
    noiseLayer(S, 8, 30, x); speckle(x, S, 2000, ['#555', '#777'], 1, 2, 0.4);
    return toTex(c);
  }),
  asphalt: () => memo('asphalt', () => {
    const S = 512, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#4a4a4a'; x.fillRect(0, 0, S, S);
    noiseLayer(S, 8, 25, x); speckle(x, S, 12000, ['#3a3a3a', '#5e5e5e', '#6b6760'], 1, 2, 0.8);
    return toTex(c);
  }),
  terrazzo: () => memo('terrazzo', () => { // mosaic floor common in Dhaka schools
    const S = 512, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#c9c2b4'; x.fillRect(0, 0, S, S);
    noiseLayer(S, 8, 18, x);
    speckle(x, S, 9000, ['#8c8579', '#e8e3d9', '#a1958a', '#6f6a62', '#b9a58f'], 1.5, 4, 0.9);
    x.strokeStyle = 'rgba(80,75,65,0.35)'; x.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * S / 4, 0); x.lineTo(i * S / 4, S); x.stroke(); x.beginPath(); x.moveTo(0, i * S / 4); x.lineTo(S, i * S / 4); x.stroke(); }
    return toTex(c);
  }),
  wood: () => memo('wood', () => {
    const S = 256, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#7a4b2a'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 80; i++) {
      x.strokeStyle = `rgba(${rnd(60, 110)},${rnd(35, 60)},${rnd(15, 30)},0.5)`; x.lineWidth = rnd(1, 3);
      const y = rand() * S; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(S / 3, y + rnd(-6, 6), 2 * S / 3, y + rnd(-6, 6), S, y); x.stroke();
    }
    return toTex(c);
  }),
  bark: () => memo('bark', () => {
    const S = 256, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#5b4b3c'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 160; i++) {
      x.strokeStyle = `rgba(${rnd(30, 90)},${rnd(25, 70)},${rnd(20, 50)},0.6)`; x.lineWidth = rnd(1, 4);
      const px = rand() * S; x.beginPath(); x.moveTo(px, 0); x.lineTo(px + rnd(-10, 10), S); x.stroke();
    }
    return toTex(c);
  }),
  leaves: () => memo('leaves', () => { // alpha-tested leaf cluster card
    const S = 256, c = canvas(S, S), x = c.getContext('2d');
    // light, low-saturation leaves: the per-card vertex colour supplies the species' hue
    for (let i = 0; i < 520; i++) {
      const a = rand() * 6.283, rr = S * 0.44 * Math.sqrt(rand());
      const px = S / 2 + Math.cos(a) * rr, py = S / 2 + Math.sin(a) * rr;
      x.fillStyle = `hsl(${rnd(70, 100)},${rnd(15, 35)}%,${rnd(55, 92)}%)`;
      x.beginPath(); x.ellipse(px, py, rnd(6, 12), rnd(2.5, 5), rand() * 3.14, 0, 7); x.fill();
    }
    const t = toTex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  }),
  board: (variant = 0) => memo('board' + variant, () => {
    const W = 512, H = 200, c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = variant % 2 ? '#1f3a2c' : '#223f31'; x.fillRect(0, 0, W, H);
    x.globalAlpha = 0.08; x.fillStyle = '#fff';
    for (let i = 0; i < 25; i++) x.fillRect(rand() * W, rand() * H, rnd(30, 120), rnd(6, 20)); // erased chalk smear
    x.globalAlpha = 0.85; x.fillStyle = '#f2f2ea'; x.font = '22px "Nirmala UI", "Segoe UI", sans-serif';
    const lines = [
      ['তারিখ: ১৯/১২/২০২৬', 'বিষয়: পদার্থবিজ্ঞান', 'F = ma', 'v = u + at'],
      ['Date: 19.12.2026', 'Chemistry — Class X', 'H₂ + O₂ → H₂O', 'pH = −log[H⁺]'],
      ['বাংলা ২য় পত্র', 'সমাস: দ্বন্দ্ব, দ্বিগু', 'কারক ও বিভক্তি', 'H.W: অনুশীলনী ৫'],
      ['Mathematics', 'x² − 5x + 6 = 0', '(x−2)(x−3) = 0', '∴ x = 2, 3'],
    ][variant % 4];
    lines.forEach((l, i) => x.fillText(l, 24 + (i % 2) * 6, 40 + i * 42));
    x.globalAlpha = 1;
    x.strokeStyle = '#8b6b44'; x.lineWidth = 10; x.strokeRect(0, 0, W, H);
    return toTex(c);
  }),
  notice: () => memo('notice', () => {
    const W = 256, H = 160, c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#a0794e'; x.fillRect(0, 0, W, H); noiseLayer(W, 16, 20, x);
    for (let i = 0; i < 9; i++) {
      x.fillStyle = ['#fff', '#fffbe0', '#e8f4ff', '#ffe8e8'][i % 4];
      const px = rnd(8, W - 70), py = rnd(8, H - 60); x.fillRect(px, py, rnd(40, 70), rnd(40, 60));
      x.fillStyle = '#c33'; x.beginPath(); x.arc(px + 20, py + 4, 3, 0, 7); x.fill();
    }
    x.strokeStyle = '#4a3522'; x.lineWidth = 8; x.strokeRect(0, 0, W, H);
    return toTex(c, 1);
  }),
  mural: () => memo('mural', () => { // colourful mosaic band above the entrance
    const W = 1024, H = 128, c = canvas(W, H), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, 0);
    ['#d9a441', '#3d7bbf', '#c4463a', '#6aa84f', '#e7c66b', '#8e5aa8', '#d9a441'].forEach((s, i, a) => g.addColorStop(i / (a.length - 1), s));
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 2500; i++) { x.fillStyle = `hsla(${rand() * 360},60%,${rnd(40, 75)}%,0.55)`; x.fillRect(rand() * W, rand() * H, 6, 6); }
    x.fillStyle = 'rgba(40,30,20,0.6)';
    for (let i = 0; i < 14; i++) { // stylised figures: students, boats, sun
      const px = 40 + i * 70; x.beginPath(); x.arc(px, 40, 12, 0, 7); x.fill(); x.fillRect(px - 10, 54, 20, 50);
    }
    x.fillStyle = '#f4c542'; x.beginPath(); x.arc(W * 0.5, 60, 34, 0, 7); x.fill();
    return toTex(c, 1);
  }),
  lattice: () => memo('lattice', () => { // white concrete jali screen with diamond pattern
    const S = 256, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#f4f2ec'; x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = 'destination-out';
    const n = 4, s = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const cx = i * s + s / 2, cy = j * s + s / 2;
      x.beginPath(); x.moveTo(cx, cy - s * 0.38); x.lineTo(cx + s * 0.38, cy); x.lineTo(cx, cy + s * 0.38); x.lineTo(cx - s * 0.38, cy); x.closePath(); x.fill();
    }
    x.globalCompositeOperation = 'source-over';
    const t = toTex(c); t.repeat.set(1, 1); return t;
  }),
  terracotta: () => memo('terracotta', () => {
    const S = 256, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#b4643c'; x.fillRect(0, 0, S, S); noiseLayer(S, 8, 30, x);
    x.strokeStyle = 'rgba(70,30,15,0.6)'; x.lineWidth = 3;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      x.strokeRect(i * 64 + 6, j * 64 + 6, 52, 52); x.beginPath(); x.arc(i * 64 + 32, j * 64 + 32, 14, 0, 7); x.stroke();
    }
    return toTex(c, 1);
  }),
  sign: (lines, opts = {}) => memo('sign' + lines.join('|'), () => {
    const W = opts.w || 1024, H = opts.h || 160, c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = opts.bg || '#1b4f9c'; x.fillRect(0, 0, W, H);
    x.strokeStyle = opts.border || '#e8eef8'; x.lineWidth = 8; x.strokeRect(6, 6, W - 12, H - 12);
    x.fillStyle = opts.fg || '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const fs = opts.fs || (H * 0.55) / lines.length;
    const avail = W - 60 - (opts.logo ? H * 1.3 : 0);
    lines.forEach((l, i) => {
      let size = i === 0 ? fs : fs * 0.62;
      x.font = `bold ${size}px "Nirmala UI", "Segoe UI", sans-serif`;
      const w = x.measureText(l).width;
      if (w > avail) { size *= avail / w; x.font = `bold ${size}px "Nirmala UI", "Segoe UI", sans-serif`; } // shrink to fit the board
      x.fillText(l, W / 2 + (opts.logo ? H * 0.35 : 0), H / (lines.length + 1) * (i + 1) + (lines.length === 1 ? 4 : 0));
    });
    if (opts.logo) logo(x, H * 0.62, H / 2, H * 0.36);
    return toTex(c, 1);
  }),
  logoTex: () => memo('logo', () => {
    const S = 256, c = canvas(S, S), x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, S); logo(x, S / 2, S / 2, S * 0.46);
    return toTex(c, 1);
  }),
  flagBD: () => memo('flagBD', () => {
    const W = 200, H = 120, c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#006a4e'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#f42a41'; x.beginPath(); x.arc(W * 0.45, H / 2, H * 0.4, 0, 7); x.fill();
    return toTex(c, 1);
  }),
  court: (w, l) => memo('court' + w + 'x' + l, () => { // FIBA lines on teal acrylic
    const ppm = 24, W = Math.round(l * ppm), H = Math.round(w * ppm), c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#2f8f83'; x.fillRect(0, 0, W, H);
    x.globalAlpha = 0.25; speckle(x, Math.max(W, H), 3000, ['#246e65', '#3aa194'], 1, 3); x.globalAlpha = 1;
    x.fillStyle = '#b5553d'; // painted keys
    x.fillRect(0, H / 2 - 2.45 * ppm, 5.8 * ppm, 4.9 * ppm); x.fillRect(W - 5.8 * ppm, H / 2 - 2.45 * ppm, 5.8 * ppm, 4.9 * ppm);
    x.strokeStyle = '#f5f5f0'; x.lineWidth = 0.06 * ppm;
    x.strokeRect(x.lineWidth, x.lineWidth, W - 2 * x.lineWidth, H - 2 * x.lineWidth);
    x.beginPath(); x.moveTo(W / 2, 0); x.lineTo(W / 2, H); x.stroke();
    x.beginPath(); x.arc(W / 2, H / 2, 1.8 * ppm, 0, 7); x.stroke();
    for (const side of [0, 1]) {
      const bx = side ? W - 1.575 * ppm : 1.575 * ppm, dir = side ? -1 : 1;
      x.strokeRect(side ? W - 5.8 * ppm : 0, H / 2 - 2.45 * ppm, 5.8 * ppm, 4.9 * ppm);
      x.beginPath(); x.arc(side ? W - 5.8 * ppm : 5.8 * ppm, H / 2, 1.8 * ppm, 0, 7); x.stroke();
      x.beginPath(); x.arc(bx, H / 2, 6.75 * ppm, -Math.PI / 2 + (side ? Math.PI : 0) + 0.22 * dir, Math.PI / 2 + (side ? Math.PI : 0) - 0.22 * dir, side === 1); x.stroke();
    }
    const t = toTex(c, 1); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  }),
  field: (w, l) => memo('field', () => { // unique worn football/cricket ground
    const ppm = 12, W = Math.round(w * ppm), H = Math.round(l * ppm), c = canvas(W, H), x = c.getContext('2d');
    const gr = T.grass().image;
    for (let i = 0; i < W; i += 256) for (let j = 0; j < H; j += 256) x.drawImage(gr, i, j, 256, 256);
    const wear = (cx, cy, rx, ry, a) => {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
      g.addColorStop(0, `rgba(150,122,86,${a})`); g.addColorStop(1, 'rgba(150,122,86,0)');
      x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill();
    };
    wear(W / 2, H / 2, W * 0.42, H * 0.38, 0.55); // dusty dry-season centre
    wear(W / 2, 4 * ppm, 7 * ppm, 5 * ppm, 0.95); wear(W / 2, H - 4 * ppm, 7 * ppm, 5 * ppm, 0.95); // goalmouths
    for (let i = 0; i < 40; i++) wear(rand() * W, rand() * H, rnd(10, 40), rnd(10, 40), rnd(0.2, 0.5));
    x.fillStyle = '#b89a6a'; x.fillRect(W / 2 - 1.5 * ppm, H / 2 - 10 * ppm, 3 * ppm, 20 * ppm); // cricket pitch
    x.strokeStyle = 'rgba(245,245,235,0.75)'; x.lineWidth = 0.12 * ppm;
    const m = 2 * ppm; x.strokeRect(m, m, W - 2 * m, H - 2 * m);
    x.beginPath(); x.moveTo(m, H / 2); x.lineTo(W - m, H / 2); x.stroke();
    x.beginPath(); x.arc(W / 2, H / 2, 7 * ppm, 0, 7); x.stroke();
    x.strokeRect(W / 2 - 16 * ppm, m, 32 * ppm, 12 * ppm); x.strokeRect(W / 2 - 16 * ppm, H - m - 12 * ppm, 32 * ppm, 12 * ppm);
    x.strokeRect(W / 2 - 7 * ppm, m, 14 * ppm, 4.5 * ppm); x.strokeRect(W / 2 - 7 * ppm, H - m - 4.5 * ppm, 14 * ppm, 4.5 * ppm);
    const t = toTex(c, 1); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  }),
  // same ground as a linear mask over scanned grass: R = chalk lines, G = worn earth, B = cricket pitch
  fieldMask: (w, l) => memo('fieldMask', () => {
    const ppm = 12, W = Math.round(w * ppm), H = Math.round(l * ppm), c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'lighter';
    const wear = (cx, cy, rx, ry, a) => {
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
      g.addColorStop(0, `rgba(0,255,0,${a})`); g.addColorStop(1, 'rgba(0,255,0,0)');
      x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill();
    };
    wear(W / 2, H / 2, W * 0.42, H * 0.38, 0.45);
    wear(W / 2, 4 * ppm, 7 * ppm, 5 * ppm, 0.95); wear(W / 2, H - 4 * ppm, 7 * ppm, 5 * ppm, 0.95);
    for (let i = 0; i < 40; i++) wear(rand() * W, rand() * H, rnd(7, 27), rnd(7, 27), rnd(0.2, 0.5));
    x.fillStyle = '#0000ff'; x.fillRect(W / 2 - 1.5 * ppm, H / 2 - 10 * ppm, 3 * ppm, 20 * ppm);
    x.strokeStyle = 'rgba(255,0,0,0.85)'; x.lineWidth = 0.12 * ppm;
    const m = 2 * ppm; x.strokeRect(m, m, W - 2 * m, H - 2 * m);
    x.beginPath(); x.moveTo(m, H / 2); x.lineTo(W - m, H / 2); x.stroke();
    x.beginPath(); x.arc(W / 2, H / 2, 7 * ppm, 0, 7); x.stroke();
    x.strokeRect(W / 2 - 16 * ppm, m, 32 * ppm, 12 * ppm); x.strokeRect(W / 2 - 16 * ppm, H - m - 12 * ppm, 32 * ppm, 12 * ppm);
    x.strokeRect(W / 2 - 7 * ppm, m, 14 * ppm, 4.5 * ppm); x.strokeRect(W / 2 - 7 * ppm, H - m - 4.5 * ppm, 14 * ppm, 4.5 * ppm);
    const t = toTex(c, 1, false); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  }),
};

// RUMC-style emblem: blue ring with an open book and torch (stylised, not a copy of the official crest).
function logo(x, cx, cy, r) {
  x.save();
  x.fillStyle = '#ffffff'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
  x.strokeStyle = '#1b4f9c'; x.lineWidth = r * 0.14; x.beginPath(); x.arc(cx, cy, r * 0.88, 0, 7); x.stroke();
  x.fillStyle = '#1b4f9c';
  x.beginPath(); x.moveTo(cx - r * 0.5, cy + r * 0.05); x.quadraticCurveTo(cx - r * 0.25, cy - r * 0.08, cx, cy + r * 0.08);
  x.quadraticCurveTo(cx + r * 0.25, cy - r * 0.08, cx + r * 0.5, cy + r * 0.05); x.lineTo(cx + r * 0.5, cy + r * 0.4);
  x.quadraticCurveTo(cx + r * 0.25, cy + r * 0.28, cx, cy + r * 0.42); x.quadraticCurveTo(cx - r * 0.25, cy + r * 0.28, cx - r * 0.5, cy + r * 0.4); x.fill();
  x.fillStyle = '#e04a2f'; x.beginPath(); x.moveTo(cx, cy - r * 0.62); x.quadraticCurveTo(cx + r * 0.16, cy - r * 0.35, cx, cy - r * 0.12); x.quadraticCurveTo(cx - r * 0.16, cy - r * 0.35, cx, cy - r * 0.62); x.fill();
  x.restore();
}
