(() => {
'use strict';

// ---------------------------------------------------------------- helpers
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = id => document.getElementById(id);

const canvas = $('tank');
const ctx = canvas.getContext('2d');
let W = 0, H = 0;

const sandH = () => Math.max(50, H * 0.12);
const unit = () => clamp(Math.min(W, H) / 700, 0.55, 1.6); // size multiplier for the scene

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- settings (style and cursor)
// Tests set window.AKVARIUM_STORAGE_PREFIX so that they never touch the real saved data.
const STORAGE_PREFIX = window.AKVARIUM_STORAGE_PREFIX || 'akvarium.';
const SETTINGS_KEY = STORAGE_PREFIX + 'settings.v2';   // v2: defaults changed, earlier saved choices are dropped
const settings = { style: 'real', cursor: 'cat' };   // style: cartoon | real, cursor: default | cat
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch { /* keep defaults */ }
function applySettings() {
  for (const seg of document.querySelectorAll('.seg')) {
    for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', settings[seg.dataset.key] === b.dataset.val);
  }
  canvas.classList.toggle('nocursor', settings.cursor === 'cat');
}
for (const seg of document.querySelectorAll('.seg')) {
  seg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    settings[seg.dataset.key] = b.dataset.val;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* not critical */ }
    applySettings();
  });
}
applySettings();
const isReal = () => settings.style === 'real';

// colour helpers: shade('#rrggbb', f) mixes with black (f < 0) or white (f > 0)
const shadeCache = new Map();
function rgb(hex) { const v = parseInt(hex.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
function shade(hex, f) {
  const key = hex + (Math.round(f * 20) / 20);
  let out = shadeCache.get(key);
  if (!out) {
    const t = f < 0 ? 0 : 255, a = Math.abs(f);
    out = 'rgb(' + rgb(hex).map(c => Math.round(c + (t - c) * a)).join(',') + ')';
    shadeCache.set(key, out);
  }
  return out;
}
const rgba = (hex, a) => 'rgba(' + rgb(hex).join(',') + ',' + a + ')';

// ---------------------------------------------------------------- seaweed
// Positions are stored as fractions of the screen so that resizing keeps the scene.
const GREENS = ['#1f8a4c', '#2aa35a', '#167a3e', '#3cb371', '#0f6b46', '#58b84a'];
const plants = [];
(function makePlants() {
  const n = 9;
  for (let i = 0; i < n; i++) {
    const fx = (i + rand(0.15, 0.85)) / n;
    const leafy = Math.random() < 0.35;
    const blades = [];
    const count = leafy ? 2 : Math.floor(rand(3, 7));
    for (let b = 0; b < count; b++) {
      blades.push({
        dx: rand(-22, 22), fh: rand(0.22, 0.62), w: rand(9, 17),
        phase: rand(0, 6.28), speed: rand(0.7, 1.3), lean: rand(-0.08, 0.08),
        color: pick(GREENS), leafy,
      });
    }
    plants.push({ fx, depth: rand(0.25, 0.85), front: Math.random() < 0.35, blades });
  }
})();

function bladeSpine(bx, by, h, b, t) {
  const n = 16, pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const sway = Math.sin(t * b.speed + b.phase - u * 2.6) * h * 0.11 * Math.pow(u, 1.4)
               + Math.sin(t * b.speed * 0.37 + b.phase * 2) * h * 0.06 * u;
    pts.push([bx + sway + b.lean * h * u, by - h * u, u]);
  }
  return pts;
}

function drawBlade(bx, by, h, b, t, k) {
  const pts = bladeSpine(bx, by, h, b, t), real = isReal();
  ctx.fillStyle = b.color;
  if (b.leafy) {
    // thin stalk with leaves on alternating sides
    ctx.strokeStyle = real ? shade(b.color, -0.35) : b.color; ctx.lineWidth = 3 * k; ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
    for (let i = 2; i < pts.length; i++) {
      const [x, y, u] = pts[i], [px, py] = pts[i - 1];
      const side = i % 2 ? 1 : -1;
      const ang = Math.atan2(y - py, x - px) + side * (0.9 + 0.15 * Math.sin(t * 1.5 + i));
      const len = b.w * 1.9 * k * (1 - u * 0.5);
      if (real) ctx.fillStyle = shade(b.color, -0.45 + 0.7 * u);
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.beginPath(); ctx.ellipse(len / 2, 0, len / 2, len / 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    return;
  }
  // ribbon: tapered shape around the spine (with wavy edges in the realistic style)
  const half = u => b.w * k * (1 - u * 0.9) / 2 * (real ? 1 + 0.2 * Math.sin(u * 15 + b.phase) : 1);
  if (real) {
    const g = ctx.createLinearGradient(0, by, 0, by - h);
    g.addColorStop(0, shade(b.color, -0.6)); g.addColorStop(0.6, b.color); g.addColorStop(1, shade(b.color, 0.3));
    ctx.fillStyle = g;
  }
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const [x, y, u] = pts[i];
    i ? ctx.lineTo(x - half(u), y) : ctx.moveTo(x - half(u), y);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const [x, y, u] = pts[i];
    ctx.lineTo(x + half(u), y);
  }
  ctx.closePath(); ctx.fill();
  if (real) {   // midrib
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke();
  }
}

function drawPlants(t, front) {
  const k = unit();
  for (const p of plants) {
    if (p.front !== front) continue;
    const by = H - sandH() * p.depth;
    ctx.globalAlpha = front ? 1 : (isReal() ? 0.55 : 0.8);
    for (const b of p.blades) drawBlade(p.fx * W + b.dx * k, by, b.fh * H, b, t, k);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- background
const stones = Array.from({ length: 7 }, () => ({
  fx: rand(0.03, 0.97), depth: rand(0.2, 0.7), rx: rand(18, 55), ry: rand(12, 28),
  color: pick(['#6d7780', '#8a8f8c', '#59636b', '#9a8f80']),
}));
const sandDots = Array.from({ length: 140 }, () => ({ fx: Math.random(), fy: rand(0.12, 0.95), r: rand(0.8, 2.2) }));

function sandY(x) {   // height of the sand surface at x
  const sh = sandH();
  return H - sh + Math.sin(x * 0.011) * sh * 0.12 + Math.sin(x * 0.031 + 2) * sh * 0.05;
}
function sandPath() {
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, sandY(0));
  for (let x = 0; x <= W + 40; x += 40) ctx.lineTo(x, sandY(x));
  ctx.lineTo(W, H); ctx.closePath();
}

function drawBackground(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#3fc1e8'); g.addColorStop(0.45, '#1787b8'); g.addColorStop(1, '#06314f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // light rays
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const x = W * (0.08 + i * 0.17) + Math.sin(t * 0.25 + i * 1.7) * 40;
    const w = 50 + 30 * Math.sin(t * 0.4 + i);
    const rg = ctx.createLinearGradient(0, 0, 0, H * 0.85);
    rg.addColorStop(0, 'rgba(255,255,255,0.13)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x + w, 0); ctx.lineTo(x + w * 2.4 - 120, H * 0.85); ctx.lineTo(x - 120 - w, H * 0.85);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  // sand
  const sh = sandH(), top = H - sh;
  sandPath();
  const sg = ctx.createLinearGradient(0, top, 0, H);
  sg.addColorStop(0, '#e6cf96'); sg.addColorStop(1, '#a98c56');
  ctx.fillStyle = sg; ctx.fill();
  ctx.fillStyle = 'rgba(120,95,50,0.35)';
  for (const d of sandDots) { ctx.beginPath(); ctx.arc(d.fx * W, top + d.fy * sh, d.r, 0, 6.3); ctx.fill(); }

  const k = unit();
  for (const s of stones) {
    ctx.fillStyle = s.color;
    ctx.beginPath(); ctx.ellipse(s.fx * W, H - sh * s.depth, s.rx * k, s.ry * k, 0, Math.PI, 0); ctx.fill();
  }
}

// ---------------------------------------------------------------- realistic style: water, sand, light
function makeTile(size, pixel) {   // pixel(x, y) -> [r, g, b, a]
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), id = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) id.data.set(pixel(x, y), (y * size + x) * 4);
  g.putImageData(id, 0, 0);
  return ctx.createPattern(c, 'repeat');
}
// seamless network of bright lines, like sunlight focused by waves
const causticPat = makeTile(256, (x, y) => {
  const X = x / 256 * Math.PI * 2, Y = y / 256 * Math.PI * 2;
  const v = Math.sin(X * 3 + 1.7 * Math.sin(Y * 2)) + Math.sin(Y * 4 + 1.5 * Math.sin(X * 3 + 1))
          + Math.sin((X + Y) * 2 + 1.2 * Math.sin(X * 2 - Y * 3));
  return [255, 255, 255, 255 * Math.pow(Math.max(0, 1 - Math.abs(v) / 1.1), 3)];
});
const grainPat = makeTile(128, () => {
  const v = Math.random();
  return v < 0.5 ? [60, 40, 15, v * 140] : [255, 245, 215, (v - 0.5) * 120];
});
function fillPattern(pat, ox, oy, scale, x, y, w, h) {   // pattern shifted by (ox, oy) and scaled
  ctx.save(); ctx.translate(ox, oy); ctx.scale(scale, scale); ctx.fillStyle = pat;
  ctx.fillRect((x - ox) / scale, (y - oy) / scale, w / scale, h / scale);
  ctx.restore();
}
// Additive full-area fills are the most expensive thing in a frame, so the faint shimmer over
// the water uses one layer; the sand gets two crossing layers.
function drawCaustics(t, alpha, scale, y0, layers) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
  fillPattern(causticPat, t * 14, t * 5, scale, 0, y0, W, H - y0);
  if (layers > 1) fillPattern(causticPat, -t * 9 + 70, t * 8 + 40, scale * 1.6, 0, y0, W, H - y0);
  ctx.restore();
}

function drawBackgroundReal(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#9fe3ee'); g.addColorStop(0.07, '#46abc8'); g.addColorStop(0.45, '#14607f'); g.addColorStop(1, '#03202f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // soft sun shafts
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 11; i++) {
    const x = W * (i / 10 * 1.2 - 0.05) + Math.sin(t * 0.2 + i * 2.1) * 50;
    const w = 55 + 35 * Math.sin(t * 0.33 + i * 1.3);
    const a = 0.05 + 0.035 * Math.sin(t * 0.5 + i * 2.7);
    const slant = H * 0.3;
    for (const [k, m] of [[1, 1], [0.45, 1.6]]) {   // wide faint shaft plus a brighter core
      const rg = ctx.createLinearGradient(0, 0, 0, H * 0.92);
      rg.addColorStop(0, `rgba(210,245,255,${a * m})`); rg.addColorStop(1, 'rgba(210,245,255,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(x - w * k, 0); ctx.lineTo(x + w * k, 0);
      ctx.lineTo(x + w * k * 2.2 - slant, H * 0.92); ctx.lineTo(x - w * k * 2.2 - slant, H * 0.92);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();

  // sand: gradient, grain, moving caustics
  const sh = sandH(), top = H - sh, k = unit();
  ctx.save();
  sandPath();
  const sg = ctx.createLinearGradient(0, top - sh * 0.15, 0, H);
  sg.addColorStop(0, '#b9a577'); sg.addColorStop(0.5, '#8f7a4f'); sg.addColorStop(1, '#4f4128');
  ctx.fillStyle = sg; ctx.fill();
  ctx.clip();
  ctx.globalAlpha = 0.55; fillPattern(grainPat, 0, 0, 1, 0, top - sh * 0.2, W, sh * 1.2); ctx.globalAlpha = 1;
  drawCaustics(t, 0.3, 1.3 * k, top - sh * 0.2, 2);
  ctx.restore();

  for (const s of stones) {
    const x = s.fx * W, y = H - sh * s.depth, rx = s.rx * k, ry = s.ry * k * 1.2;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(x + rx * 0.1, y + 2, rx * 1.1, ry * 0.3, 0, 0, 6.3); ctx.fill();
    const rg = ctx.createRadialGradient(x - rx * 0.3, y - ry * 0.75, 1, x, y - ry * 0.2, rx * 1.1);
    rg.addColorStop(0, shade(s.color, 0.35)); rg.addColorStop(0.6, shade(s.color, -0.25)); rg.addColorStop(1, shade(s.color, -0.65));
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, Math.PI, 0); ctx.ellipse(x, y, rx, ry * 0.25, 0, 0, Math.PI); ctx.fill();
  }
}

// tiny specks drifting in the water
const specks = Array.from({ length: 80 }, () => ({ fx: Math.random(), fy: Math.random(), r: rand(0.5, 1.8), ph: rand(0, 6.28), v: rand(0.004, 0.014) }));
function drawSpecks(dt, t) {
  ctx.fillStyle = 'rgba(225,245,255,0.28)';
  for (const p of specks) {
    p.fy -= p.v * dt; if (p.fy < -0.02) p.fy = 1.02;
    ctx.beginPath(); ctx.arc(p.fx * W + Math.sin(t * 0.6 + p.ph) * 14, p.fy * H, p.r, 0, 6.3); ctx.fill();
  }
}
function drawVignette() {
  const g = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
  g.addColorStop(0, 'rgba(0,12,24,0)'); g.addColorStop(1, 'rgba(0,12,24,0.6)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

// ---------------------------------------------------------------- kinds of fish
// Proportions shared by both drawing styles. w: how common; len/ratio: body length and
// height-to-length ranges; tail*/dorsal/anal/pelvic: fin sizes relative to the classic fish;
// sweep: fins swept back; body: share of the realistic picture taken by the body (rest is tail);
// notch: depth of the tail fork; nose/round: body outline; eye: eye size.
const SPECIES = {
  classic: { w: 4,   len: [55, 120], ratio: [0.42, 0.62], speed: 1,    tailL: 1,   tailH: 1,    dorsal: 1,    anal: 1,    pelvic: 1,   sweep: 0, body: 0.72, notch: 0.5,  nose: 0.6,  round: 0.8,  eye: 1,    patterns: ['bands', 'stripe', 'plain'] },
  angel:   { w: 2,   len: [60, 90],  ratio: [0.85, 1.0],  speed: 0.7,  tailL: 0.8, tailH: 0.9,  dorsal: 2.2,  anal: 2.2,  pelvic: 2.6, sweep: 1, body: 0.7,  notch: 0.3,  nose: 0.7,  round: 0.7,  eye: 1,    patterns: ['bands'] },
  slender: { w: 3,   len: [75, 125], ratio: [0.2, 0.27],  speed: 1.5,  tailL: 0.7, tailH: 0.6,  dorsal: 0.5,  anal: 0.5,  pelvic: 0.5, sweep: 0, body: 0.8,  notch: 0.6,  nose: 0.6,  round: 0.8,  eye: 0.85, patterns: ['stripe'] },
  puffer:  { w: 1.5, len: [55, 85],  ratio: [0.78, 0.9],  speed: 0.6,  tailL: 0.6, tailH: 0.55, dorsal: 0.45, anal: 0.45, pelvic: 0,   sweep: 0, body: 0.82, notch: 0.2,  nose: 0.8,  round: 0.6,  eye: 1.5,  patterns: ['spots'] },
  veil:    { w: 2,   len: [70, 105], ratio: [0.5, 0.62],  speed: 0.75, tailL: 1.9, tailH: 1.7,  dorsal: 1.6,  anal: 1.3,  pelvic: 1.4, sweep: 0, body: 0.5,  notch: 0.15, nose: 0.6,  round: 0.8,  eye: 1.1,  patterns: ['plain', 'stripe'] },
};
function pickSpecies() {
  const names = Object.keys(SPECIES);
  let r = Math.random() * names.reduce((sum, n) => sum + SPECIES[n].w, 0);
  for (const n of names) { r -= SPECIES[n].w; if (r <= 0) return n; }
  return names[0];
}
// fixed pseudo-random spots inside a unit circle, used for spotted fish in both styles
const SPOTS = Array.from({ length: 34 }, (_, i) => {
  const a = i * 2.399963, d = Math.sqrt((i + 0.5) / 34);
  return [Math.cos(a) * d, Math.sin(a) * d, 0.6 + ((i * 7) % 5) / 5];
});

// ---------------------------------------------------------------- realistic style: fish sprites
// A detailed fish is painted once into its own canvas (nose to the right) and then animated
// the same way as a photographed one.
const REAL_PALETTE = [   // same order as PALETTE: dark back, flank, belly side, fins
  { dark: '#8c3a12', main: '#ee7b22', light: '#ffd08a', fin: '#f59a45' },
  { dark: '#8a6a05', main: '#f0c21c', light: '#fff2a8', fin: '#f2d250' },
  { dark: '#6e1d2c', main: '#cf4a5c', light: '#f6c0b2', fin: '#e0707c' },
  { dark: '#173a66', main: '#3d82c6', light: '#c4e0f0', fin: '#6aa5d8' },
  { dark: '#3d2466', main: '#8a63c9', light: '#dccdf2', fin: '#a98ad8' },
  { dark: '#3f4f33', main: '#93a274', light: '#e6e9d2', fin: '#a9b58a' },
];
function makeFishSprite(fish) {
  const pal = REAL_PALETTE[fish.kind], S = fish.sp;
  const Wc = 420, B = Wc * S.body, Hb = B * fish.ratio / 2;     // body length and half-height
  const ped = B * 0.05;                                         // half-height of the tail root
  const TH = B * 0.26 * S.tailH, dh = B * 0.2 * S.dorsal, ah = B * 0.13 * S.anal, pl = B * 0.12 * S.pelvic, sw = S.sweep;
  const halfH = Math.max(Hb + dh * 1.05, Hb + ah * 1.25, Hb + pl * 1.3, TH) + 6;
  const c = document.createElement('canvas'); c.width = Wc; c.height = Math.ceil(halfH * 2);
  const g = c.getContext('2d'), cy = c.height / 2, x1 = Wc * 0.975, x0 = x1 - B;
  const X = u => x1 - u * B;                                    // u: 0 nose .. 1 tail root
  const hf = u => Math.max(Hb * Math.pow(Math.sin(Math.PI * Math.pow(u, S.nose)), S.round), u > 0.7 ? ped : 0);
  const top = u => [X(u), cy - hf(u)], bot = u => [X(u), cy + hf(u) * 0.92];
  const bodyPath = () => {
    g.beginPath(); g.moveTo(x1, cy);
    for (let i = 1; i <= 40; i++) g.lineTo(...top(i / 40));
    for (let i = 40; i >= 1; i--) g.lineTo(...bot(i / 40));
    g.closePath();
  };
  // translucent fin with rays; path() builds the outline, rays = [[x0, y0, x1, y1], ...]
  const fin = (path, rays, alpha) => {
    g.save(); g.beginPath(); path();
    const fg = g.createLinearGradient(0, cy - halfH, 0, cy + halfH);
    fg.addColorStop(0, rgba(pal.fin, alpha * 0.55)); fg.addColorStop(0.5, rgba(pal.fin, alpha)); fg.addColorStop(1, rgba(pal.fin, alpha * 0.55));
    g.fillStyle = fg; g.fill(); g.clip();
    g.strokeStyle = rgba(pal.dark, 0.35); g.lineWidth = 1.1;
    g.beginPath(); for (const [a, b, p, q] of rays) { g.moveTo(a, b); g.lineTo(p, q); } g.stroke();
    g.restore();
  };
  const span = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));

  // tail
  const tx = Wc * 0.02, nx = tx + (x0 - tx) * S.notch;
  fin(() => {
    g.moveTo(x0 + 6, cy - ped);
    g.quadraticCurveTo(x0 * 0.7, cy - TH * 0.4, tx, cy - TH);
    g.quadraticCurveTo(nx, cy - TH * 0.3, nx, cy);
    g.quadraticCurveTo(nx, cy + TH * 0.3, tx, cy + TH);
    g.quadraticCurveTo(x0 * 0.7, cy + TH * 0.4, x0 + 6, cy + ped);
  }, span(18, v => [x0 + 6, cy + (v - 0.5) * ped * 1.8, tx, cy + (v - 0.5) * TH * 2.1]), 0.85);
  // dorsal, anal and pelvic fins (their inner edges are covered by the body)
  fin(() => {
    g.moveTo(...top(0.26));
    g.quadraticCurveTo(X(0.33 + sw * 0.15), cy - Hb - dh, X(0.52 + sw * 0.3), cy - Hb - dh * (0.62 + sw * 0.35));
    g.quadraticCurveTo(X(0.66 + sw * 0.05), cy - Hb - dh * 0.38, ...top(0.72));
  }, span(14, v => [X(0.26 + v * 0.46), cy - Hb * 0.5, X(0.33 + v * 0.46 + sw * 0.25), cy - halfH]), 0.8);
  fin(() => {
    g.moveTo(...bot(0.6 - sw * 0.2));
    g.quadraticCurveTo(X(0.68 + sw * 0.05), cy + Hb * 0.9 + ah * 1.2, X(0.82 + sw * 0.12), cy + Hb * 0.5 + ah * 0.9);
    g.lineTo(...bot(0.88));
  }, span(10, v => [X(0.4 + v * 0.48), cy + Hb * 0.3, X(0.5 + v * 0.44 + sw * 0.1), cy + halfH]), 0.8);
  if (pl > 0) fin(() => {
    g.moveTo(...bot(0.38));
    g.quadraticCurveTo(X(0.46), cy + Hb * 0.9 + pl * 1.25, X(0.56 - sw * 0.04), cy + Hb * 0.8 + pl);
    g.lineTo(...bot(0.5 - sw * 0.06));
  }, span(7, v => [X(0.38 + v * 0.12), cy + Hb * 0.6, X(0.46 + v * 0.12), cy + halfH]), 0.75);

  // body: dark back, coloured flank, pale belly
  bodyPath();
  const bg = g.createLinearGradient(0, cy - Hb, 0, cy + Hb);
  bg.addColorStop(0, pal.dark); bg.addColorStop(0.32, pal.main); bg.addColorStop(0.66, pal.light); bg.addColorStop(1, '#fbfaf3');
  g.fillStyle = bg; g.fill();
  g.save(); g.clip();
  if (fish.pattern === 'bands') {           // dark bands fading towards the belly
    const bold = fish.type === 'angel';
    const sg = g.createLinearGradient(0, cy - Hb, 0, cy + Hb * (bold ? 1 : 0.6));
    sg.addColorStop(0, rgba(pal.dark, bold ? 0.85 : 0.7)); sg.addColorStop(1, rgba(pal.dark, bold ? 0.45 : 0));
    g.fillStyle = sg;
    for (const u of bold ? [0.07, 0.36, 0.66] : [0.3, 0.44, 0.58, 0.72, 0.86]) {
      const wd = bold ? 0.1 : 0.07;
      g.beginPath(); g.moveTo(X(u), cy - Hb); g.lineTo(X(u + wd), cy - Hb);
      g.lineTo(X(u + wd - 0.02), cy + Hb); g.lineTo(X(u + 0.01), cy + Hb); g.fill();
    }
  } else if (fish.pattern === 'stripe') {   // shiny stripe along the side
    const sg = g.createLinearGradient(0, cy - Hb * 0.3, 0, cy + Hb * 0.15);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.45)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sg; g.fillRect(x0, cy - Hb * 0.3, B * 0.78, Hb * 0.45);
  } else if (fish.pattern === 'spots') {    // dark spots on the back and sides
    g.fillStyle = rgba(pal.dark, 0.6);
    for (const [sx, sy, sr] of SPOTS) {
      if (sy > 0.35) continue;
      g.beginPath(); g.arc(X(0.5) + sx * B * 0.46, cy + sy * Hb * 0.95, B * 0.016 * sr, 0, 6.3); g.fill();
    }
  }
  // scales (not on the head, and not on smooth-skinned spotted fish)
  if (fish.pattern !== 'spots') {
    const sc = Math.min(Hb * 0.17, B * 0.05);
    g.strokeStyle = 'rgba(0,0,0,0.14)'; g.lineWidth = 1;
    g.beginPath();
    for (let row = 0, y = cy - Hb; y < cy + Hb; row++, y += sc * 0.75) {
      for (let x = x0 - sc + (row % 2) * sc / 2; x < X(0.25); x += sc) {
        g.moveTo(x + Math.cos(Math.PI * 0.55) * sc * 0.6, y + Math.sin(Math.PI * 0.55) * sc * 0.6);
        g.arc(x, y, sc * 0.6, Math.PI * 0.55, Math.PI * 1.45);
      }
    }
    g.stroke();
  }
  // volume: shadow below and above, soft highlight on the upper flank
  const vg = g.createLinearGradient(0, cy - Hb, 0, cy + Hb);
  vg.addColorStop(0, 'rgba(0,0,0,0.3)'); vg.addColorStop(0.25, 'rgba(0,0,0,0)');
  vg.addColorStop(0.7, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,20,30,0.38)');
  g.fillStyle = vg; g.fillRect(0, 0, Wc, c.height);
  g.save(); g.translate(X(0.42), cy - Hb * 0.42); g.scale(1, Math.max(0.2, fish.ratio * 0.4));
  const hg = g.createRadialGradient(0, 0, 0, 0, 0, B * 0.4);
  hg.addColorStop(0, 'rgba(255,255,255,0.55)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hg; g.fillRect(-B, -B, B * 2, B * 2); g.restore();
  // gill cover and lateral line
  g.lineWidth = 2; g.strokeStyle = rgba(pal.dark, 0.5);
  g.beginPath(); g.arc(X(0.1), cy, B * 0.15, Math.PI * 0.62, Math.PI * 1.38); g.stroke();
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.3)';
  g.beginPath(); g.arc(X(0.1) + 2.5, cy, B * 0.15, Math.PI * 0.66, Math.PI * 1.34); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.18)';
  g.beginPath(); g.moveTo(X(0.26), cy - Hb * 0.12); g.quadraticCurveTo(X(0.6), cy - Hb * 0.2, x0, cy); g.stroke();
  g.restore();
  bodyPath(); g.strokeStyle = rgba(pal.dark, 0.45); g.lineWidth = 1; g.stroke();

  // pectoral fin over the body
  const px = X(0.3), py = cy + Hb * 0.22, pf = Math.min(Hb, B * 0.3);
  fin(() => {
    g.moveTo(px, py);
    g.quadraticCurveTo(px - B * 0.1, py - pf * 0.12, px - B * 0.21, py + pf * 0.3);
    g.quadraticCurveTo(px - B * 0.08, py + pf * 0.34, px, py);
  }, span(7, v => [px, py, px - B * 0.24, py - pf * 0.1 + v * pf * 0.5]), 0.6);

  // eye and mouth
  const eu = fish.type === 'puffer' ? 0.16 : 0.1;
  const er = Math.min(B * 0.045 * S.eye, hf(eu) * 0.5), ex = X(eu), ey = cy - Math.min(Hb * 0.16, hf(eu) - er * 1.3);
  const eg = g.createRadialGradient(ex, ey, er * 0.4, ex, ey, er);
  eg.addColorStop(0, '#fff6cf'); eg.addColorStop(1, '#b98d1f');
  g.fillStyle = eg; g.beginPath(); g.arc(ex, ey, er, 0, 6.3); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1; g.stroke();
  g.fillStyle = '#0b0b0b'; g.beginPath(); g.arc(ex + er * 0.05, ey, er * 0.58, 0, 6.3); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(ex + er * 0.28, ey - er * 0.26, er * 0.17, 0, 6.3); g.fill();
  g.strokeStyle = rgba(pal.dark, 0.7); g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(x1 - 1, cy + hf(0.02) * 0.3); g.lineTo(X(0.05), cy + hf(0.05) * 0.35); g.stroke();
  return c;
}

// ---------------------------------------------------------------- cat cursor
function drawCat(t) {
  if (settings.cursor !== 'cat' || !pointer.active || !$('modal').hidden) return;
  const r = 36 * unit(), open = (Math.sin(t * 5) + 1) / 2;      // open: 0 closed .. 1 wide
  const fur = '#ffbe73', furSoft = '#ffd9a8', mark = '#f3a04a', ink = '#5b4038';
  ctx.save();
  ctx.translate(pointer.x, pointer.y);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // ears: rounded triangles (the thick same-colour outline rounds the tips)
  for (const s of [-1, 1]) {
    ctx.fillStyle = ctx.strokeStyle = fur; ctx.lineWidth = r * 0.16;
    ctx.beginPath(); ctx.moveTo(s * r * 0.86, -r * 0.3); ctx.lineTo(s * r * 0.8, -r * 0.98); ctx.lineTo(s * r * 0.3, -r * 0.7); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle = '#ffb3c1'; ctx.lineWidth = r * 0.08;
    ctx.beginPath(); ctx.moveTo(s * r * 0.74, -r * 0.5); ctx.lineTo(s * r * 0.72, -r * 0.84); ctx.lineTo(s * r * 0.48, -r * 0.7); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  // head: wide and round, stretches a little when the mouth opens
  const hy = r * (0.84 + open * 0.05);
  ctx.fillStyle = fur;
  ctx.beginPath(); ctx.ellipse(0, r * open * 0.04, r * 1.06, hy, 0, 0, 6.3); ctx.fill();
  ctx.fillStyle = furSoft;   // pale muzzle
  ctx.beginPath(); ctx.ellipse(0, r * 0.36, r * 0.5, r * 0.36, 0, 0, 6.3); ctx.fill();
  ctx.strokeStyle = mark; ctx.lineWidth = r * 0.07;   // soft forehead stripes
  ctx.beginPath();
  for (const x of [-0.17, 0, 0.17]) { ctx.moveTo(x * r, -r * 0.7); ctx.lineTo(x * r * 0.85, -r * 0.5); }
  ctx.stroke();
  // blush
  ctx.fillStyle = 'rgba(255,130,150,0.45)';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * r * 0.66, r * 0.2, r * 0.17, r * 0.1, 0, 0, 6.3); ctx.fill(); }
  // eyes: big and shiny, happily squinting while the mouth is wide open
  for (const s of [-1, 1]) {
    const ex = s * r * 0.42, ey = -r * 0.08;
    if (open > 0.75) {
      ctx.strokeStyle = ink; ctx.lineWidth = r * 0.07;
      ctx.beginPath(); ctx.arc(ex, ey + r * 0.07, r * 0.17, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    } else {
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(ex, ey, r * 0.19, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex - r * 0.06, ey - r * 0.07, r * 0.07, 0, 6.3); ctx.fill();
      ctx.beginPath(); ctx.arc(ex + r * 0.07, ey + r * 0.06, r * 0.035, 0, 6.3); ctx.fill();
    }
  }
  // little mouth that opens into a small "o" with a tongue; no teeth
  if (open > 0.08) {
    const mh = open * r * 0.2;
    ctx.fillStyle = '#b8475c';
    ctx.beginPath(); ctx.ellipse(0, r * 0.33 + mh * 0.8, r * (0.1 + open * 0.06), mh, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#ff9aa8';
    ctx.beginPath(); ctx.ellipse(0, r * 0.33 + mh * 1.25, r * (0.07 + open * 0.04), mh * 0.5, 0, 0, 6.3); ctx.fill();
  }
  ctx.strokeStyle = ink; ctx.lineWidth = r * 0.045;   // "w"-shaped upper lip
  ctx.beginPath();
  ctx.arc(-r * 0.09, r * 0.24, r * 0.09, 0, Math.PI);
  ctx.moveTo(r * 0.18, r * 0.24); ctx.arc(r * 0.09, r * 0.24, r * 0.09, 0, Math.PI);
  ctx.stroke();
  // nose
  ctx.fillStyle = ctx.strokeStyle = '#ff8fa3'; ctx.lineWidth = r * 0.05;
  ctx.beginPath(); ctx.moveTo(-r * 0.06, r * 0.13); ctx.lineTo(r * 0.06, r * 0.13); ctx.lineTo(0, r * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
  // whiskers
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1, r * 0.03);
  ctx.beginPath();
  for (const s of [-1, 1]) for (const a of [-0.1, 0.12]) {
    ctx.moveTo(s * r * 0.62, r * (0.34 + a * 0.3)); ctx.lineTo(s * r * 1.3, r * (0.34 + a * 1.4));
  }
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------- bubbles
const bubbles = [];
const bubbleSources = [0.18, 0.55, 0.83];
function updateBubbles(dt, t) {
  for (const fx of bubbleSources) {
    if (Math.random() < dt * 2.2) bubbles.push({ x: fx * W + rand(-8, 8), y: H - sandH() * 0.6, r: rand(2, 6), v: rand(40, 90), ph: rand(0, 6.28) });
  }
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.y -= b.v * dt; b.x += Math.sin(t * 3 + b.ph) * 12 * dt;
    if (b.y < -10) bubbles.splice(i, 1);
  }
}
function drawBubbles() {
  ctx.lineWidth = 1.2;
  for (const b of bubbles) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.22, 0, 6.3); ctx.fill();
  }
}

// ---------------------------------------------------------------- pointer (fish flee from it)
const pointer = { x: 0, y: 0, active: false };
window.addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true; });
window.addEventListener('pointerdown', e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true; });
// a finger stops scaring once lifted; a mouse stops once it leaves the window
window.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') pointer.active = false; });
window.addEventListener('pointercancel', () => { pointer.active = false; });
document.addEventListener('pointerleave', () => { pointer.active = false; });
window.addEventListener('blur', () => { pointer.active = false; });

// ---------------------------------------------------------------- fish
const PALETTE = [
  ['#ff8a2a', '#ffd166', '#d9480f'], ['#ffd23f', '#fff3b0', '#e09f00'], ['#ef476f', '#ffb3c6', '#b5179e'],
  ['#4cc9f0', '#caf0f8', '#4361ee'], ['#9b5de5', '#e0c3fc', '#5a189a'], ['#06d6a0', '#c7f9cc', '#028a66'],
];

class Fish {
  // image: optional canvas with a cut-out photo, nose pointing right
  // type: optional key of SPECIES (random when omitted; unused for photo fish)
  constructor(image, type) {
    this.image = image || null;
    this.type = type || pickSpecies();
    this.sp = SPECIES[this.type];
    this.len = image ? rand(130, 170) : rand(...this.sp.len);     // length in scene units
    this.ratio = image ? image.height / image.width : rand(...this.sp.ratio);
    this.speed = rand(35, 80) * (image ? 0.9 : this.sp.speed);
    this.kind = Math.floor(Math.random() * PALETTE.length);   // colour scheme in both styles
    this.colors = PALETTE[this.kind];
    this.depth = Math.random();                                // 0 near .. 1 far (haze in the realistic style)
    this.sprite = null;                                        // realistic picture, painted on first use
    this.pattern = pick(this.sp.patterns);                     // bands | stripe | spots | plain
    this.phase = rand(0, 6.28);
    this.x = rand(0.1, 0.9) * W; this.y = rand(0.15, 0.7) * H;
    this.vx = 0; this.vy = 0;
    this.dir = Math.random() < 0.5 ? -1 : 1;    // direction the fish wants to look
    this.face = this.dir;   // -1..1, horizontal flip; passes through 0 while turning
    this.pickTarget();
  }
  pickTarget() {
    const m = this.len * unit() * 0.6;
    for (let i = 0; i < 6; i++) {   // prefer a spot that is not right next to the pointer
      this.tx = rand(m, Math.max(m + 1, W - m));
      this.ty = rand(50, Math.max(60, H - sandH() - 40));
      if (!pointer.active || Math.hypot(this.tx - pointer.x, this.ty - pointer.y) > 260 * unit()) break;
    }
    this.timer = rand(4, 10);
  }
  update(dt) {
    const dx = this.tx - this.x, dy = this.ty - this.y, d = Math.hypot(dx, dy);
    this.timer -= dt;
    if (d < 40 || this.timer < 0) this.pickTarget();
    this.flee(dt);
    if (d > 1) {
      this.vx += (dx / d * this.speed - this.vx) * dt * 1.1;
      this.vy += (dy / d * this.speed * 0.6 - this.vy) * dt * 1.1;
    }
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.x = clamp(this.x, 0, W); this.y = clamp(this.y, 20, H - sandH() * 0.6);
    // turn around only on a clear change of direction, otherwise a hesitating fish flickers
    if (Math.abs(this.vx) > 12) this.dir = this.vx > 0 ? 1 : -1;
    this.face += (this.dir - this.face) * Math.min(1, dt * 5);
  }
  // Dart away from the pointer when it comes close, and keep swimming in that direction.
  flee(dt) {
    if (!pointer.active || !$('modal').hidden) return;
    const px = this.x - pointer.x, py = this.y - pointer.y, pd = Math.hypot(px, py) || 1;
    const R = 180 * unit();
    if (pd >= R) return;
    const push = (1 - pd / R) * 1400 * dt;
    this.vx += px / pd * push; this.vy += py / pd * push;
    const m = this.len * unit() * 0.6;
    this.tx = clamp(this.x + px / pd * 320, m, Math.max(m + 1, W - m));
    this.ty = clamp(this.y + py / pd * 320, 50, Math.max(60, H - sandH() - 40));
    this.timer = 2.5;
  }
  draw(t, real) {
    const L = this.len * unit(), Hh = L * this.ratio;
    const wag = t * (4 + this.speed / 14) + this.phase;
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(t * 1.3 + this.phase) * 3);
    ctx.scale(this.face, 1);
    ctx.rotate(clamp(this.vy / (Math.abs(this.vx) + 25), -0.35, 0.35));
    if (this.image) this.drawStrips(this.image, L, Hh, wag, 28);
    else if (real) {
      const sp = this.sprite || (this.sprite = makeFishSprite(this));
      const Ls = L * 0.9 / this.sp.body;                      // the picture also holds the tail
      ctx.globalAlpha = 1 - this.depth * 0.3;
      ctx.translate(-(0.475 - this.sp.body / 2) * Ls, 0);     // keep the body, not the picture, centred
      this.drawStrips(sp, Ls, Ls * sp.height / sp.width, wag, 44);
    } else this.drawBody(L, Hh, wag);
    ctx.restore();
  }
  // The picture is drawn in vertical strips shifted along a travelling wave, so the tail end wiggles.
  drawStrips(img, L, Hh, wag, N) {
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);                                   // 0 = tail, 1 = nose
      const sx = Math.floor(i * img.width / N), sw = Math.floor((i + 1) * img.width / N) - sx;
      const dy = Math.sin(wag - u * 3.2) * L * 0.045 * Math.pow(1 - u, 1.3);
      ctx.drawImage(img, sx, 0, sw, img.height, -L / 2 + i * L / N, -Hh / 2 + dy, L / N + 0.7, Hh);
    }
  }
  drawBody(L, Hh, wag) {
    const [main, light, dark] = this.colors, S = this.sp;
    const tl = L * 0.3 * S.tailL, th = L * 0.28 * S.tailH, dh = L * 0.27 * S.dorsal, ah = L * 0.19 * S.anal;
    // tail
    ctx.save();
    ctx.translate(-L * 0.4, 0); ctx.rotate(Math.sin(wag) * 0.45);
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(L * 0.06, 0);
    ctx.quadraticCurveTo(-tl * 0.4, -th * 0.27, -tl, -th);
    ctx.quadraticCurveTo(-tl * (1 - S.notch * 0.66), 0, -tl, th);
    ctx.quadraticCurveTo(-tl * 0.4, th * 0.27, L * 0.06, 0);
    ctx.fill(); ctx.restore();
    // dorsal and belly fins
    ctx.fillStyle = dark;
    for (const [s, fh] of [[-1, dh], [1, ah]]) {      // s: -1 above, 1 below
      ctx.beginPath();
      if (S.sweep > 0.5) {                             // tall fin swept back to a point
        ctx.moveTo(L * 0.14, s * Hh * 0.4);
        ctx.quadraticCurveTo(-L * 0.02, s * (Hh * 0.5 + fh * 0.5), -L * 0.32, s * (Hh * 0.45 + fh * 0.8));
        ctx.quadraticCurveTo(-L * 0.16, s * (Hh * 0.5 + fh * 0.25), -L * 0.24, s * Hh * 0.36);
      } else if (s < 0) {
        ctx.moveTo(L * 0.15, -Hh * 0.42);
        ctx.quadraticCurveTo(-L * 0.05, -Hh * 0.42 - fh, -L * 0.25, -Hh * 0.35);
      } else {
        ctx.moveTo(L * 0.02, Hh * 0.42);
        ctx.quadraticCurveTo(-L * 0.08, Hh * 0.42 + fh, -L * 0.2, Hh * 0.38);
      }
      ctx.closePath(); ctx.fill();
    }
    if (S.pelvic > 2) {                                // long thin feelers
      ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1.5, L * 0.025); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(L * 0.16, Hh * 0.42); ctx.quadraticCurveTo(L * 0.1, Hh * 0.6, -L * 0.02, Hh * 0.5 + L * 0.42);
      ctx.stroke();
    }
    if (this.type === 'puffer') {                      // short spikes all around
      ctx.fillStyle = dark;
      for (let i = 0; i < 18; i++) {
        const a = i / 18 * Math.PI * 2 + 0.17, cx = Math.cos(a) * L * 0.44, cyy = Math.sin(a) * Hh * 0.49;
        ctx.save(); ctx.translate(cx, cyy); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(0, -L * 0.035); ctx.lineTo(L * 0.075, 0); ctx.lineTo(0, L * 0.035); ctx.fill();
        ctx.restore();
      }
    }
    // body
    const g = ctx.createLinearGradient(0, -Hh / 2, 0, Hh / 2);
    g.addColorStop(0, main); g.addColorStop(1, light);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, L * 0.45, Hh / 2, 0, 0, 6.3); ctx.fill();
    if (this.pattern !== 'plain') {
      ctx.save(); ctx.clip();
      if (this.pattern === 'bands') {
        ctx.fillStyle = this.type === 'angel' ? rgba(dark, 0.6) : 'rgba(255,255,255,0.55)';
        for (const sx of [-0.2, 0.02, 0.2]) ctx.fillRect(L * sx, -Hh, L * 0.07, Hh * 2);
      } else if (this.pattern === 'stripe') {
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fillRect(-L * 0.45, -Hh * 0.14, L * 0.68, Hh * 0.24);
      } else {                                         // spots
        ctx.fillStyle = rgba(dark, 0.45);
        for (const [sx, sy, sr] of SPOTS) {
          if (sy > 0.3 || sx > 0.45) continue;
          ctx.beginPath(); ctx.arc(sx * L * 0.42, sy * Hh * 0.46, L * 0.022 * sr, 0, 6.3); ctx.fill();
        }
      }
      ctx.restore();
    }
    // side fin
    ctx.save(); ctx.translate(L * 0.05, Hh * 0.1); ctx.rotate(0.5 + Math.sin(wag * 0.8) * 0.35);
    ctx.fillStyle = dark; ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.ellipse(-L * 0.08, 0, L * 0.1, Math.min(Hh * 0.1, L * 0.06), 0, 0, 6.3); ctx.fill();
    ctx.restore();
    // eye
    const er = Math.min(L * 0.055 * S.eye, Hh * 0.3);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L * 0.28, -Hh * 0.1, er, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#122'; ctx.beginPath(); ctx.arc(L * 0.28 + er * 0.2, -Hh * 0.1, er * 0.5, 0, 6.3); ctx.fill();
  }
}

// one of each kind first, the rest at random

const fishes = [...Object.keys(SPECIES), ...Array(5).fill(null)].map(type => new Fish(null, type));

// ---------------------------------------------------------------- scenery: cave, corals, starfish
function seeded(seed) {   // small repeatable random generator, so shapes stay the same every frame
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let v = Math.imul(seed ^ seed >>> 15, 1 | seed);
    v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v;
    return ((v ^ v >>> 14) >>> 0) / 4294967296;
  };
}
function smoothPath(pts) {   // smooth curve through the midpoints of pts
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  }
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}

const CAVE = { fx: 0.76, depth: 0.72 };
// rock outline: x from -1 to 1, y from 0 (base) to -1 (top)
const CAVE_ROCK = [[-1, 0], [-0.99, -0.3], [-0.82, -0.62], [-0.56, -0.7], [-0.4, -0.93], [-0.05, -1], [0.25, -0.9],
                   [0.46, -0.96], [0.72, -0.7], [0.92, -0.5], [1, -0.2], [1.02, 0]];
const CAVE_MOSS = [[-0.47, -0.76, 0.2], [0.08, -0.97, 0.3], [0.5, -0.9, 0.18], [-0.82, -0.5, 0.13], [0.85, -0.5, 0.12]];
function caveGeom() {   // centre of the cave base and its half-width / height in pixels
  const k = unit();
  return { k, hw: 175 * k, hh: 205 * k, x: CAVE.fx * W, y: H - sandH() * CAVE.depth };
}
function caveHit(px, py) {   // is the point inside the dark entrance?
  const { hw, hh, x, y } = caveGeom(), dx = (px - x) / hw + 0.03, dy = (py - y) / hh;
  return dy < 0 && (dx * dx) / (0.49 * 0.49) + (dy * dy) / (0.64 * 0.64) < 1;
}
function drawCave(t, real) {
  const { k, hw, hh, x, y } = caveGeom();
  ctx.save(); ctx.translate(x, y);
  if (real) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(hw * 0.04, 3, hw * 1.1, hh * 0.07, 0, 0, 6.3); ctx.fill();
  }
  ctx.beginPath(); smoothPath(CAVE_ROCK.map(([a, b]) => [a * hw, b * hh])); ctx.closePath();
  ctx.save();
  if (real) {
    const g = ctx.createLinearGradient(0, -hh, 0, 0);
    g.addColorStop(0, '#7f8d92'); g.addColorStop(0.45, '#4b585e'); g.addColorStop(1, '#1b2429');
    ctx.fillStyle = g; ctx.fill(); ctx.clip();
    ctx.globalAlpha = 0.6; fillPattern(grainPat, 0, 0, 1.6, -hw * 1.1, -hh * 1.1, hw * 2.2, hh * 1.2); ctx.globalAlpha = 1;
    const lg = ctx.createRadialGradient(-hw * 0.4, -hh * 0.95, 0, -hw * 0.4, -hh * 0.95, hh * 1.1);
    lg.addColorStop(0, 'rgba(255,255,255,0.25)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg; ctx.fillRect(-hw * 1.1, -hh * 1.1, hw * 2.2, hh * 1.2);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.5 * k;   // cracks
    ctx.beginPath();
    ctx.moveTo(-hw * 0.75, -hh * 0.6); ctx.lineTo(-hw * 0.68, -hh * 0.4); ctx.lineTo(-hw * 0.74, -hh * 0.2);
    ctx.moveTo(hw * 0.62, -hh * 0.75); ctx.lineTo(hw * 0.7, -hh * 0.5); ctx.lineTo(hw * 0.64, -hh * 0.3); ctx.lineTo(hw * 0.72, -hh * 0.1);
    ctx.moveTo(hw * 0.1, -hh * 0.98); ctx.lineTo(hw * 0.16, -hh * 0.82);
    ctx.stroke();
    ctx.fillStyle = 'rgba(70,125,60,0.55)';
  } else {
    ctx.fillStyle = '#6d7780'; ctx.fill(); ctx.clip();
    ctx.fillStyle = '#8b969d';
    ctx.beginPath(); ctx.ellipse(-hw * 0.3, -hh * 0.9, hw * 0.6, hh * 0.22, -0.15, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#59636b';
    ctx.beginPath(); ctx.ellipse(hw * 0.75, -hh * 0.15, hw * 0.3, hh * 0.25, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#58b84a';
  }
  for (const [mx, my, ms] of CAVE_MOSS) {   // moss
    ctx.beginPath(); ctx.ellipse(mx * hw, my * hh, ms * hw, ms * hh * 0.4, 0, 0, 6.3); ctx.fill();
  }
  ctx.restore();
  // entrance
  ctx.beginPath(); ctx.moveTo(-hw * 0.52, 0); ctx.bezierCurveTo(-hw * 0.6, -hh * 0.82, hw * 0.42, -hh * 0.86, hw * 0.46, 0); ctx.closePath();
  if (real) {
    const rg = ctx.createRadialGradient(0, -hh * 0.15, hw * 0.05, 0, -hh * 0.3, hw * 0.7);
    rg.addColorStop(0, '#010406'); rg.addColorStop(1, '#0c1d26');
    ctx.fillStyle = rg; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 5 * k; ctx.stroke();
  } else { ctx.fillStyle = '#12303f'; ctx.fill(); }
  ctx.restore();
  if (octo.p > 0) return;                       // the owner is out, see drawOcto
  // somebody lives inside: eyes that blink and follow the pointer
  ctx.save(); ctx.translate(x, y);
  const open = (t % 6) < 0.16 ? 0.1 : 1, ey = -hh * 0.3;
  let lx = 0, ly = 0;
  if (pointer.active) {
    const dx = pointer.x - x, dy = pointer.y - (y + ey), d = Math.hypot(dx, dy) || 1;
    lx = dx / d * hw * 0.018; ly = dy / d * hw * 0.012;
  }
  for (const s of [-1, 1]) {
    const ex = -hw * 0.05 + s * hw * 0.085;
    ctx.fillStyle = '#f6eba6';
    ctx.beginPath(); ctx.ellipse(ex, ey, hw * 0.048, hw * 0.048 * open, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.ellipse(ex + lx, ey + ly * open, hw * 0.02, hw * 0.03 * open, 0, 0, 6.3); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- octopus living in the cave
// Four clicks on the cave entrance within three seconds call the octopus out; it waves and
// goes back in by itself.
const OCTO_CLICKS = 4, OCTO_CLICK_WINDOW = 3, OCTO_OUT_SECONDS = 15, OCTO_MOVE_SECONDS = 1.4;
const octo = { state: 'hidden', p: 0, timer: 0, clicks: [] };   // state: hidden | out | hiding; p: 0 inside .. 1 fully out
function caveClick(now) {   // now: time of the click in seconds
  if (octo.state !== 'hidden') return;
  octo.clicks = octo.clicks.filter(c => now - c <= OCTO_CLICK_WINDOW);
  octo.clicks.push(now);
  if (octo.clicks.length >= OCTO_CLICKS) { octo.clicks = []; octo.state = 'out'; octo.timer = 0; }
}
canvas.addEventListener('pointerdown', e => { if (caveHit(e.clientX, e.clientY)) caveClick(e.timeStamp / 1000); });
function updateOcto(dt) {
  if (octo.state === 'out') {
    octo.timer += dt; octo.p = Math.min(1, octo.p + dt / OCTO_MOVE_SECONDS);
    if (octo.timer >= OCTO_OUT_SECONDS) octo.state = 'hiding';
  } else if (octo.state === 'hiding') {
    octo.p = Math.max(0, octo.p - dt / OCTO_MOVE_SECONDS);
    if (octo.p === 0) octo.state = 'hidden';
  }
}
function drawOcto(t, real) {
  if (octo.p <= 0) return;
  const { hw, hh, x, y } = caveGeom();
  const e = octo.p * octo.p * (3 - 2 * octo.p);              // eased progress
  const s = hw * 0.3 * (0.25 + 0.75 * e);                    // head radius: grows as it comes closer
  const ox = x - hw * 0.05 - hw * 0.05 * e, oy = y - hh * 0.3 - hh * 0.32 * e;   // from where the eyes were
  const col = real ? '#b4503f' : '#ec6f9c', dark = shade(col, -0.4), light = shade(col, 0.3);
  ctx.save();
  ctx.translate(ox, oy + Math.sin(t * 1.6) * s * 0.04);
  ctx.globalAlpha = Math.min(1, octo.p * 3);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // arms: [base x, base y, direction, curl per segment, wiggle(j), length, width]
  const arms = [];
  for (let i = 0; i < 6; i++) {
    const u = i / 5 - 0.5;
    arms.push([u * s * 1.3, s * 0.7, Math.PI / 2 - u * 1.5, -Math.sign(u) * 0.07,
               j => Math.sin(t * 1.8 + i * 1.3 - j * 0.55) * 0.045 * j, s * 1.9, s * 0.34]);
  }
  arms.push([-s * 0.75, s * 0.3, Math.PI - 0.5, 0.12, j => Math.sin(t * 1.5 - j * 0.5) * 0.03 * j, s * 1.7, s * 0.3]);
  arms.push([s * 0.75, s * 0.2, -0.9, -0.05, j => Math.sin(t * 7 - j * 0.4) * 0.09 * (j + 1) * e, s * 2.1, s * 0.3]);   // the waving one
  for (const [colr, wk] of real ? [[dark, 1], [col, 0.6]] : [[col, 1]]) {
    ctx.strokeStyle = colr;
    for (const [bx, by, a0, curl, wig, len, w0] of arms) {
      let px = bx, py = by;
      for (let j = 0; j < 9; j++) {
        const a = a0 + curl * j + wig(j), nx = px + Math.cos(a) * len / 9, ny = py + Math.sin(a) * len / 9;
        ctx.lineWidth = w0 * (1 - j / 9 * 0.8) * wk;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(nx, ny); ctx.stroke();
        px = nx; py = ny;
      }
    }
  }
  // head
  ctx.beginPath(); ctx.ellipse(0, -s * 0.15, s, s * 1.15, 0, 0, 6.3);
  if (real) {
    const g = ctx.createRadialGradient(-s * 0.35, -s * 0.7, s * 0.05, 0, -s * 0.15, s * 1.2);
    g.addColorStop(0, light); g.addColorStop(0.55, col); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.fill();
    ctx.fillStyle = rgba('#5a1f18', 0.35);
    for (const [sx, sy, sr] of SPOTS) {
      if (sy > -0.25) continue;
      ctx.beginPath(); ctx.arc(sx * s * 0.8, -s * 0.15 + sy * s, s * 0.045 * sr, 0, 6.3); ctx.fill();
    }
  } else {
    ctx.fillStyle = col; ctx.fill();
    ctx.fillStyle = light;
    ctx.beginPath(); ctx.ellipse(-s * 0.4, -s * 0.75, s * 0.3, s * 0.16, -0.5, 0, 6.3); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,150,0.5)';      // blush and a smile
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sd * s * 0.62, s * 0.38, s * 0.14, s * 0.08, 0, 0, 6.3); ctx.fill(); }
    ctx.strokeStyle = dark; ctx.lineWidth = s * 0.06;
    ctx.beginPath(); ctx.arc(0, s * 0.42, s * 0.2, 0.25, Math.PI - 0.25); ctx.stroke();
  }
  // the same yellow eyes that looked out of the cave; they blink and follow the pointer
  const open = (t % 6) < 0.16 ? 0.1 : 1;
  let lx = 0, ly = 0;
  if (pointer.active) {
    const dx = pointer.x - ox, dy = pointer.y - oy, d = Math.hypot(dx, dy) || 1;
    lx = dx / d * s * 0.07; ly = dy / d * s * 0.07;
  }
  for (const sd of [-1, 1]) {
    const ex = sd * s * 0.36, ey = s * 0.08;
    ctx.fillStyle = '#f6eba6';
    ctx.beginPath(); ctx.ellipse(ex, ey, s * 0.2, s * 0.24 * open, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    if (real) ctx.ellipse(ex + lx, ey + ly * open, s * 0.13, s * 0.06 * open, 0, 0, 6.3);   // octopus pupils are slits
    else ctx.ellipse(ex + lx, ey + ly * open, s * 0.1, s * 0.12 * open, 0, 0, 6.3);
    ctx.fill();
  }
  ctx.restore();
}

// branching coral: a little tree of segments [x0, y0, x1, y1, width, depth] in unit size
function makeBranches(seed) {
  const rnd = seeded(seed), segs = [];
  (function grow(x, y, a, len, w, depth) {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    segs.push([x, y, x2, y2, w, depth]);
    if (depth >= 4) return;
    const n = depth < 1 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      grow(x2, y2, a + (i - (n - 1) / 2) * 0.75 + (rnd() - 0.5) * 0.45, len * (0.62 + rnd() * 0.2), w * 0.72, depth + 1);
    }
  })(0, 0, -Math.PI / 2, 0.3, 0.1, 0);
  return segs;
}
const CORALS = [
  { kind: 'branch', fx: 0.07, depth: 0.6, size: 150, color: '#ff7f9d', seed: 11 },
  { kind: 'branch', fx: 0.6, depth: 0.78, size: 115, color: '#ff9a4d', seed: 5 },
  { kind: 'branch', fx: 0.955, depth: 0.5, size: 140, color: '#e8505b', seed: 23 },
  { kind: 'brain', fx: 0.28, depth: 0.55, size: 46, color: '#d9a05b' },
  { kind: 'brain', fx: 0.655, depth: 0.42, size: 34, color: '#c98bb9' },
  { kind: 'anemone', fx: 0.44, depth: 0.5, size: 44, color: '#b07cf0' },
  { kind: 'anemone', fx: 0.885, depth: 0.3, size: 36, color: '#ff8a5c' },
];
for (const c of CORALS) if (c.kind === 'branch') c.segs = makeBranches(c.seed);

function drawCoral(c, t, real) {
  const k = unit(), z = c.size * k;
  ctx.save(); ctx.translate(c.fx * W, H - sandH() * c.depth);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (c.kind === 'branch') {
    const sway = d => Math.sin(t * 0.8 + c.seed) * d * d * 0.004 * z;      // tips move a little
    const passes = real ? [[shade(c.color, -0.4), 1, 0], [shade(c.color, 0.05), 0.6, -0.12]] : [[c.color, 1, 0]];
    for (const [col, wk, off] of passes) {      // realistic: dark base plus a lighter core for volume
      ctx.strokeStyle = col;
      for (const [x0, y0, x1, y1, w, d] of c.segs) {
        ctx.lineWidth = Math.max(1.5, w * z * wk);
        ctx.beginPath();
        ctx.moveTo(x0 * z + sway(d) + off * w * z, y0 * z); ctx.lineTo(x1 * z + sway(d + 1) + off * w * z, y1 * z);
        ctx.stroke();
      }
    }
    ctx.fillStyle = shade(c.color, 0.5);       // pale tips
    for (const [, , x1, y1, w, d] of c.segs) {
      if (d < 4) continue;
      ctx.beginPath(); ctx.arc(x1 * z + sway(5), y1 * z, w * z * 0.45, 0, 6.3); ctx.fill();
    }
  } else if (c.kind === 'brain') {
    const rx = z, ry = z * 0.78;
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, Math.PI, 0); ctx.closePath();
    if (real) {
      const g = ctx.createRadialGradient(-rx * 0.35, -ry * 0.7, 1, 0, -ry * 0.2, rx * 1.1);
      g.addColorStop(0, shade(c.color, 0.3)); g.addColorStop(0.6, shade(c.color, -0.2)); g.addColorStop(1, shade(c.color, -0.6));
      ctx.fillStyle = g;
    } else ctx.fillStyle = c.color;
    ctx.fill(); ctx.save(); ctx.clip();
    ctx.strokeStyle = shade(c.color, real ? -0.5 : -0.3); ctx.lineWidth = Math.max(1.5, z * 0.05);
    ctx.beginPath();                            // wavy grooves
    for (let j = 1; j <= 5; j++) {
      for (let i = 0; i <= 40; i++) {
        const a = Math.PI + i / 40 * Math.PI, r = j / 5.6 * (1 + 0.09 * Math.sin(a * 11 + j * 2));
        ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rx * r, Math.sin(a) * ry * r);
      }
    }
    ctx.stroke(); ctx.restore();
  } else {                                      // anemone: stalk with waving tentacles
    ctx.fillStyle = shade(c.color, real ? -0.45 : -0.2);
    ctx.beginPath(); ctx.moveTo(-z * 0.3, 0); ctx.lineTo(-z * 0.24, -z * 0.5); ctx.lineTo(z * 0.24, -z * 0.5); ctx.lineTo(z * 0.3, 0); ctx.closePath(); ctx.fill();
    const n = 13, tips = [];
    for (const [col, wk] of real ? [[shade(c.color, -0.3), 1], [shade(c.color, 0.15), 0.55]] : [[c.color, 1]]) {
      ctx.strokeStyle = col; ctx.lineWidth = z * 0.1 * wk;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1) - 0.5, a = -Math.PI / 2 + u * 2.1, len = z * (0.85 + 0.2 * Math.sin(i * 2.3));
        const a2 = a + Math.sin(t * 1.4 + i * 0.9) * 0.28, bx = u * z * 0.45, by = -z * 0.5;
        const tx = bx + Math.cos(a2) * len, ty = by + Math.sin(a2) * len;
        ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + Math.cos(a) * len * 0.55, by + Math.sin(a) * len * 0.55, tx, ty);
        if (wk === 1) tips.push([tx, ty]);
      }
      ctx.stroke();
    }
    ctx.fillStyle = shade(c.color, 0.55);
    for (const [tx, ty] of tips) { ctx.beginPath(); ctx.arc(tx, ty, z * 0.065, 0, 6.3); ctx.fill(); }
  }
  ctx.restore();
}

const STARS = [
  { fx: 0.2, depth: 0.32, size: 21, color: '#ff8a3d', rot: 0.3 },
  { fx: 0.36, depth: 0.2, size: 16, color: '#e05a7a', rot: 1.1 },
];
function drawStar(st, t, real) {
  const R = st.size * unit(), x = st.fx * W;
  ctx.save(); ctx.translate(x, sandY(x) + sandH() * st.depth); ctx.scale(1, 0.6); ctx.rotate(st.rot);   // lying flat
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5 + (i % 2 ? 0 : Math.sin(t * 0.8 + i) * 0.09), r = i % 2 ? R * 0.42 : R;
    ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.lineJoin = 'round'; ctx.lineWidth = R * 0.22;
  ctx.strokeStyle = real ? shade(st.color, -0.3) : st.color; ctx.stroke();   // thick outline rounds the arms
  if (real) {
    const g = ctx.createRadialGradient(0, 0, R * 0.1, 0, 0, R * 1.1);
    g.addColorStop(0, shade(st.color, 0.25)); g.addColorStop(1, shade(st.color, -0.25));
    ctx.fillStyle = g;
  } else ctx.fillStyle = st.color;
  ctx.fill();
  ctx.fillStyle = shade(st.color, 0.5);
  for (let i = 0; i < 10; i += 2) for (const d of [0.25, 0.5, 0.75]) {
    const a = i * Math.PI / 5;
    ctx.beginPath(); ctx.arc(Math.cos(a) * R * d, Math.sin(a) * R * d, R * 0.055, 0, 6.3); ctx.fill();
  }
  ctx.restore();
}

function drawScenery(t, real) {
  drawCave(t, real);
  for (const c of CORALS) drawCoral(c, t, real);
  for (const st of STARS) drawStar(st, t, real);
}

// ---------------------------------------------------------------- sea creatures
// A turtle swims (and flees) like a fish, it is only drawn differently.
class Turtle extends Fish {
  constructor() {
    super(null, 'classic');
    this.len = rand(125, 150); this.speed = rand(22, 32);
  }
  draw(t, real) {
    const L = this.len * unit(), flap = Math.sin(t * 2 + this.phase);
    const skin = real ? '#7d8f5a' : '#8fce6e', skinD = real ? '#56653c' : '#5faa4a';
    const shell = real ? '#6a5a30' : '#4f9a4a', shellD = real ? '#3a3118' : '#357a3a';
    ctx.save();
    ctx.translate(this.x, this.y + Math.sin(t * 1.1 + this.phase) * 4);
    ctx.scale(this.face, 1);
    ctx.rotate(clamp(this.vy / (Math.abs(this.vx) + 25), -0.3, 0.3));
    const flipper = (x, y, ang, len, wid, col) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, -wid * 0.6);
      ctx.quadraticCurveTo(len * 0.6, -wid * 1.3, len, 0); ctx.quadraticCurveTo(len * 0.5, wid * 0.9, 0, wid * 0.6);
      ctx.closePath(); ctx.fill(); ctx.restore();
    };
    flipper(L * 0.18, 0, 1.4 - flap * 0.5, L * 0.36, L * 0.07, skinD);          // far side
    flipper(-L * 0.34, L * 0.02, 2.6 - flap * 0.2, L * 0.17, L * 0.05, skinD);
    ctx.fillStyle = skin;                                                       // tail, neck, head
    ctx.beginPath(); ctx.moveTo(-L * 0.38, -L * 0.02); ctx.lineTo(-L * 0.5, L * 0.03); ctx.lineTo(-L * 0.36, L * 0.05); ctx.fill();
    ctx.beginPath(); ctx.ellipse(L * 0.36, -L * 0.02, L * 0.12, L * 0.055, -0.1, 0, 6.3); ctx.fill();
    ctx.beginPath(); ctx.ellipse(L * 0.49, -L * 0.05, L * 0.085, L * 0.065, -0.15, 0, 6.3); ctx.fill();
    if (real) {
      ctx.fillStyle = 'rgba(40,50,25,0.45)';                                    // skin patches
      for (const [px, py] of [[0.45, -0.08], [0.5, -0.02], [0.4, -0.04], [0.33, 0]]) {
        ctx.beginPath(); ctx.arc(L * px, L * py, L * 0.014, 0, 6.3); ctx.fill();
      }
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(L * 0.52, -L * 0.07, L * 0.015, 0, 6.3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(L * 0.524, -L * 0.074, L * 0.005, 0, 6.3); ctx.fill();
    } else {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L * 0.52, -L * 0.07, L * 0.022, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#122'; ctx.beginPath(); ctx.arc(L * 0.526, -L * 0.07, L * 0.012, 0, 6.3); ctx.fill();
    }
    ctx.strokeStyle = skinD; ctx.lineWidth = Math.max(1, L * 0.01); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(L * 0.57, -L * 0.035); ctx.lineTo(L * 0.525, -L * 0.022); ctx.stroke();
    ctx.fillStyle = real ? '#b9ac7a' : '#e9dc9a';                               // belly plate
    ctx.beginPath(); ctx.moveTo(-L * 0.4, 0); ctx.quadraticCurveTo(0, L * 0.13, L * 0.34, 0); ctx.closePath(); ctx.fill();
    // shell
    ctx.beginPath(); ctx.moveTo(-L * 0.42, L * 0.01); ctx.bezierCurveTo(-L * 0.4, -L * 0.33, L * 0.28, -L * 0.33, L * 0.37, L * 0.01); ctx.closePath();
    if (real) {
      const g = ctx.createLinearGradient(0, -L * 0.27, 0, 0);
      g.addColorStop(0, shade(shell, 0.25)); g.addColorStop(0.5, shell); g.addColorStop(1, shellD);
      ctx.fillStyle = g;
    } else ctx.fillStyle = shell;
    ctx.fill(); ctx.save(); ctx.clip();
    ctx.strokeStyle = real ? 'rgba(20,15,5,0.55)' : shellD; ctx.lineWidth = Math.max(1, L * 0.012);
    ctx.beginPath();                                                            // shell plates
    ctx.moveTo(-L * 0.33, L * 0.01); ctx.bezierCurveTo(-L * 0.3, -L * 0.2, L * 0.2, -L * 0.2, L * 0.28, L * 0.01);
    for (const x of [-0.25, -0.1, 0.05, 0.18]) { ctx.moveTo(L * x, -L * 0.14); ctx.lineTo(L * x * 1.3, -L * 0.36); }
    for (const x of [-0.17, -0.02, 0.12]) { ctx.moveTo(L * x, -L * 0.15); ctx.lineTo(L * x, L * 0.02); }
    ctx.stroke();
    if (real) {
      const hg = ctx.createRadialGradient(-L * 0.05, -L * 0.22, 0, -L * 0.05, -L * 0.22, L * 0.25);
      hg.addColorStop(0, 'rgba(255,255,255,0.3)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg; ctx.fillRect(-L * 0.5, -L * 0.4, L, L * 0.5);
    }
    ctx.restore();
    flipper(L * 0.2, L * 0.02, 1.5 + flap * 0.55, L * 0.4, L * 0.075, skin);    // near side
    flipper(-L * 0.32, L * 0.03, 2.4 + flap * 0.25, L * 0.18, L * 0.055, skin);
    ctx.restore();
  }
}
fishes.push(new Turtle());

// how hard the pointer pushes something at (x, y): [pushX, pushY], zero when far or inactive
function pointerPush(x, y, radius) {
  if (!pointer.active || !$('modal').hidden) return [0, 0];
  const dx = x - pointer.x, dy = y - pointer.y, d = Math.hypot(dx, dy) || 1;
  if (d >= radius) return [0, 0];
  return [dx / d * (1 - d / radius), dy / d * (1 - d / radius)];
}

class Jelly {
  constructor() {
    this.x = rand(0.1, 0.9) * W; this.y = rand(0.15, 0.55) * H;
    this.size = rand(24, 40); this.ph = rand(0, 6.28);
    this.color = pick(['#ff9ecf', '#b9a4ff', '#9be7ff', '#ffd08a']);
    this.vx = 0; this.vy = 0; this.dirX = pick([-1, 1]) * rand(0.4, 1); this.up = true;
  }
  update(dt, t) {
    const thrust = Math.max(0, Math.sin(t * 2.2 + this.ph));          // pushes itself up with each pulse
    if (this.y < H * 0.12) this.up = false;
    if (this.y > H - sandH() - 130 * unit()) this.up = true;
    if (this.x < 60) this.dirX = Math.abs(this.dirX);
    if (this.x > W - 60) this.dirX = -Math.abs(this.dirX);
    const [px, py] = pointerPush(this.x, this.y, 170 * unit());
    this.vx += (this.dirX * 9 - this.vx) * dt * 1.5 + px * 500 * dt;
    this.vy += ((this.up ? 7 - thrust * 34 : 13) - this.vy) * dt * 1.5 + py * 500 * dt;
    this.x = clamp(this.x + this.vx * dt, 0, W); this.y = clamp(this.y + this.vy * dt, 20, H - sandH());
  }
  draw(t, real) {
    const s = this.size * unit(), w = t * 2.2 + this.ph, pulse = Math.sin(w);
    ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(clamp(this.vx * 0.01, -0.3, 0.3));
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const sx = 1 - pulse * 0.1, sy = 1 + pulse * 0.12;
    ctx.strokeStyle = rgba(this.color, real ? 0.45 : 0.8); ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath();                                                   // thin tentacles
    for (let i = 0; i < 7; i++) {
      const bx = (i / 6 - 0.5) * s * 1.5 * sx;
      ctx.moveTo(bx, 0);
      for (let j = 1; j <= 9; j++) ctx.lineTo(bx + Math.sin(w - j * 0.6 + i) * s * 0.03 * j, j * s * 0.2 * (1 + (i % 2) * 0.25));
    }
    ctx.stroke();
    ctx.strokeStyle = rgba(this.color, real ? 0.35 : 0.6); ctx.lineWidth = s * 0.16;
    ctx.beginPath();                                                   // two thick frilly arms
    for (const i of [-1, 1]) {
      ctx.moveTo(i * s * 0.15, 0);
      for (let j = 1; j <= 6; j++) ctx.lineTo(i * s * 0.15 + Math.sin(w - j * 0.7 + i) * s * 0.1, j * s * 0.17);
    }
    ctx.stroke();
    ctx.scale(sx, sy);                                                 // bell
    ctx.beginPath(); ctx.moveTo(-s, 0); ctx.bezierCurveTo(-s, -s * 1.25, s, -s * 1.25, s, 0);
    for (let i = 0; i < 5; i++) ctx.quadraticCurveTo(s - (i + 0.5) * s * 0.4, s * 0.16, s - (i + 1) * s * 0.4, 0);
    ctx.closePath();
    if (real) {
      const g = ctx.createRadialGradient(0, -s * 0.45, s * 0.1, 0, -s * 0.4, s * 1.05);
      g.addColorStop(0, rgba(this.color, 0.22)); g.addColorStop(1, rgba(this.color, 0.7));
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.2; ctx.stroke();
    } else { ctx.fillStyle = rgba(this.color, 0.88); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.ellipse(-s * 0.38, -s * 0.58, s * 0.22, s * 0.1, -0.6, 0, 6.3); ctx.fill();
    if (!real) {                                                       // cartoon face
      ctx.fillStyle = '#3a3550';
      for (const i of [-1, 1]) { ctx.beginPath(); ctx.arc(i * s * 0.3, -s * 0.3, s * 0.07, 0, 6.3); ctx.fill(); }
    }
    ctx.restore();
  }
}

class Crab {
  constructor() {
    this.x = rand(0.25, 0.45) * W; this.tx = this.x; this.pause = 1; this.walk = 0; this.size = 24; this.fast = false;
  }
  update(dt) {
    const [px] = pointerPush(this.x, sandY(this.x), 200 * unit());
    if (px) {                                   // scuttle away from the pointer
      this.tx = clamp(this.x + Math.sign(px) * 320, 40, W - 40); this.pause = 0; this.fast = true;
    }
    if (this.pause > 0) { this.pause -= dt; return; }
    const dx = this.tx - this.x, v = (this.fast ? 130 : 38) * unit();
    if (Math.abs(dx) < 4) { this.pause = rand(1, 4); this.tx = rand(40, Math.max(41, W - 40)); this.fast = false; return; }
    this.x += Math.sign(dx) * Math.min(Math.abs(dx), v * dt);
    this.walk += dt * v * 0.3;
  }
  draw(t, real) {
    const s = this.size * unit(), col = real ? '#c8452f' : '#f0603f', dark = shade(col, -0.35);
    ctx.save(); ctx.translate(this.x, sandY(this.x) + sandH() * 0.3 - s * 0.55);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = dark; ctx.lineWidth = s * 0.14;
    ctx.beginPath();                            // legs step in turn
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      const lift = Math.max(0, Math.sin(this.walk + i * 2.1 + (side > 0 ? 1 : 0))) * s * 0.22;
      ctx.moveTo(side * s * (0.55 + i * 0.12), s * 0.15);
      ctx.lineTo(side * s * (1.05 + i * 0.16), -s * 0.1 - lift);
      ctx.lineTo(side * s * (1.2 + i * 0.2), s * 0.55 - lift);
    }
    for (const side of [-1, 1]) { ctx.moveTo(side * s * 0.7, -s * 0.2); ctx.lineTo(side * s * 1.15, -s * 0.7); }   // arms
    ctx.stroke();
    for (const side of [-1, 1]) {               // claws open and close
      const o = 0.15 + 0.3 * (Math.sin(t * 3 + side) + 1) / 2;
      ctx.save(); ctx.translate(side * s * 1.2, -s * 0.85); ctx.scale(side, 1); ctx.rotate(-0.9);
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, s * 0.34, o, Math.PI * 2 - o); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = dark; ctx.lineWidth = s * 0.1;                  // eye stalks
    ctx.beginPath();
    for (const side of [-1, 1]) { ctx.moveTo(side * s * 0.28, -s * 0.4); ctx.lineTo(side * s * 0.34, -s * 0.9); }
    ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, s, s * 0.62, 0, 0, 6.3);       // shell
    if (real) {
      const g = ctx.createRadialGradient(-s * 0.3, -s * 0.35, s * 0.05, 0, 0, s * 1.05);
      g.addColorStop(0, shade(col, 0.35)); g.addColorStop(0.6, col); g.addColorStop(1, shade(col, -0.45));
      ctx.fillStyle = g;
    } else ctx.fillStyle = col;
    ctx.fill();
    ctx.fillStyle = shade(col, real ? -0.3 : 0.3);
    for (const [dx, dy] of [[-0.45, -0.15], [0, -0.3], [0.45, -0.15], [-0.2, 0.1], [0.25, 0.12]]) {
      ctx.beginPath(); ctx.arc(dx * s, dy * s, s * 0.06, 0, 6.3); ctx.fill();
    }
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(side * s * 0.34, -s * 0.95, s * 0.16, 0, 6.3); ctx.fill();
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(side * s * 0.34, -s * 0.95, s * 0.08, 0, 6.3); ctx.fill();
    }
    if (!real) {                                 // cartoon smile
      ctx.strokeStyle = dark; ctx.lineWidth = s * 0.07;
      ctx.beginPath(); ctx.arc(0, s * 0.05, s * 0.25, 0.3, Math.PI - 0.3); ctx.stroke();
    }
    ctx.restore();
  }
}

const jellies = [new Jelly(), new Jelly(), new Jelly()];
const crab = new Crab();

// ---------------------------------------------------------------- main loop
// Advances everything by dt seconds and draws one frame for time t (also called by the tests).
function render(t, dt) {
  const real = isReal();
  real ? drawBackgroundReal(t) : drawBackground(t);
  drawScenery(t, real);
  drawPlants(t, false);
  updateOcto(dt); drawOcto(t, real);
  crab.update(dt); crab.draw(t, real);
  for (const f of fishes) { f.update(dt); f.draw(t, real); }
  for (const j of jellies) { j.update(dt, t); j.draw(t, real); }
  if (real) { drawSpecks(dt, t); drawCaustics(t, 0.07, 3 * unit(), 0, 1); }
  updateBubbles(dt, t); drawBubbles();
  drawPlants(t, true);
  if (real) drawVignette();
  drawCat(t);
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  render(now / 1000, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- photo -> cut-out fish
const MAX_SIDE = 420;      // working resolution of a photo
const FRAME_INSET = 0.1;   // must match #frame inset in style.css

function toCanvas(source, sx, sy, sw, sh) {
  const s = Math.min(1, MAX_SIDE / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * s)); c.height = Math.max(1, Math.round(sh * s));
  c.getContext('2d').drawImage(source, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

function copyCanvas(src) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  c.getContext('2d').drawImage(src, 0, 0);
  return c;
}

// Finds the fish in a photo: everything that differs from the background, where the background
// is whatever colour dominates the image border (flood-filled from the edges, tol = how far a
// colour may be from it). Small detached specks are dropped.
// Returns { w, h, mask, x0, y0, x1, y1 } (mask[p] = 1 for fish pixels, plus their bounding box)
// or null when nothing is found; tol = 0 switches the search off.
function segment(src, tol) {
  if (tol <= 0) return null;
  const w = src.width, h = src.height, n = w * h;
  const d = src.getContext('2d').getImageData(0, 0, w, h).data;
  // background colour = per-channel median of border pixels
  const ch = [[], [], []];
  const sample = p => { for (let c = 0; c < 3; c++) ch[c].push(d[p * 4 + c]); };
  for (let x = 0; x < w; x++) { sample(x); sample((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { sample(y * w); sample(y * w + w - 1); }
  const [br, bg, bb] = ch.map(a => a.sort((p, q) => p - q)[a.length >> 1]);

  const tol2 = tol * tol;
  const isBg = p => {
    const i = p * 4, r = d[i] - br, g = d[i + 1] - bg, b = d[i + 2] - bb;
    return r * r + g * g + b * b <= tol2;
  };
  const label = new Int32Array(n);        // -1 background, 0 unvisited, >0 foreground component id
  const stack = new Int32Array(n);
  let sp = 0;
  const flood = (seed, id, accept) => {   // returns the number of pixels filled
    let count = 0;
    const push = p => { if (label[p] === 0 && accept(p)) { label[p] = id; stack[sp++] = p; count++; } };
    push(seed);
    while (sp) {
      const p = stack[--sp], x = p % w;
      if (x > 0) push(p - 1);
      if (x < w - 1) push(p + 1);
      if (p >= w) push(p - w);
      if (p < n - w) push(p + w);
    }
    return count;
  };
  for (let x = 0; x < w; x++) { flood(x, -1, isBg); flood((h - 1) * w + x, -1, isBg); }
  for (let y = 0; y < h; y++) { flood(y * w, -1, isBg); flood(y * w + w - 1, -1, isBg); }

  // foreground components; drop specks that are much smaller than the biggest one
  const sizes = [0];
  for (let p = 0; p < n; p++) if (label[p] === 0) sizes.push(flood(p, sizes.length, () => true));
  const biggest = Math.max(...sizes);
  if (biggest < 30) return null;
  const keep = sizes.map(s => s >= biggest * 0.08);

  const mask = new Uint8Array(n);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let p = 0; p < n; p++) {
    if (label[p] <= 0 || !keep[label[p]]) continue;
    mask[p] = 1;
    const x = p % w, y = (p / w) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { w, h, mask, x0, y0, x1, y1 };
}

// Guesses which way the fish looks from its silhouette: 1 = head on the right, -1 = on the left.
// Three hints vote: a tail fin is tall at its very end while a head tapers; the narrow "waist"
// before the tail sits nearer the tail; and most of the body mass is nearer the head.
function detectFacing(seg) {
  const { w, mask, x0, y0, x1, y1 } = seg, len = x1 - x0 + 1;
  if (len < 8) return 1;
  const fill = new Float32Array(len), span = new Float32Array(len);   // per column: fish pixels, top-to-bottom extent
  let mass = 0, moment = 0;
  for (let x = x0; x <= x1; x++) {
    let top = -1, bottom = -1, count = 0;
    for (let y = y0; y <= y1; y++) if (mask[y * w + x]) { if (top < 0) top = y; bottom = y; count++; }
    fill[x - x0] = count; span[x - x0] = top < 0 ? 0 : bottom - top + 1;
    mass += count; moment += count * (x - x0);
  }
  const avg = (arr, from, to) => { let sum = 0; for (let i = from; i < to; i++) sum += arr[i]; return sum / Math.max(1, to - from); };
  // hint 1: extent near each end
  const end = Math.max(2, Math.round(len * 0.06));
  const left = avg(span, 0, end), right = avg(span, len - end, len);
  let score = (left - right) / Math.max(left, right, 1);                 // > 0: tall end (tail) on the left
  // hint 2: the waist, if there is a clear one
  let waist = -1, least = Infinity;
  for (let i = Math.round(len * 0.15); i < len * 0.85; i++) if (fill[i] < least) { least = fill[i]; waist = i; }
  if (waist >= 0) {
    let maxL = 0, maxR = 0;
    for (let i = 0; i < waist; i++) maxL = Math.max(maxL, fill[i]);
    for (let i = waist + 1; i < len; i++) maxR = Math.max(maxR, fill[i]);
    if (Math.min(maxL, maxR) > least * 1.4) score += (0.5 - waist / len) * 2;   // waist on the left: tail on the left
  }
  // hint 3: centre of mass
  score += (moment / mass / len - 0.5) * 2;
  return score >= 0 ? 1 : -1;
}

// Makes the picture of the fish from the photo and the found shape. crop: cut away everything
// outside the fish's bounding box; transparent: make everything that is not fish see-through.
// Without a shape (seg = null) the photo is returned whole.
function buildFish(src, seg, { crop, transparent }) {
  const c = copyCanvas(src);
  if (!seg || (!crop && !transparent)) return c;
  const { w, h, mask } = seg;
  if (transparent) {
    const g = c.getContext('2d'), id = g.getImageData(0, 0, w, h), d = id.data;
    for (let p = 0; p < w * h; p++) {
      if (!mask[p]) { d[p * 4 + 3] = 0; continue; }
      const x = p % w, y = (p / w) | 0;
      // soften the outline: fish pixels touching the background become semi-transparent
      const edge = (x > 0 && !mask[p - 1]) || (x < w - 1 && !mask[p + 1]) || (y > 0 && !mask[p - w]) || (y < h - 1 && !mask[p + w]);
      if (edge) d[p * 4 + 3] = 130;
    }
    g.putImageData(id, 0, 0);
  }
  if (!crop) return c;
  // with the background kept, leave a small margin around the fish
  const pad = transparent ? 0 : Math.round(Math.max(seg.x1 - seg.x0, seg.y1 - seg.y0) * 0.04);
  const cx0 = Math.max(0, seg.x0 - pad), cy0 = Math.max(0, seg.y0 - pad);
  const cx1 = Math.min(w - 1, seg.x1 + pad), cy1 = Math.min(h - 1, seg.y1 + pad);
  const out = document.createElement('canvas'); out.width = cx1 - cx0 + 1; out.height = cy1 - cy0 + 1;
  out.getContext('2d').drawImage(c, -cx0, -cy0);
  return out;
}

// Shortcut: the fish cut out and cropped; null when nothing is found, the whole photo for tol = 0.
function cutout(src, tol) {
  if (tol <= 0) return copyCanvas(src);
  const seg = segment(src, tol);
  return seg ? buildFish(src, seg, { crop: true, transparent: true }) : null;
}

function flipped(c) {
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
  const g = o.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(c, 0, 0);
  return o;
}

// ---------------------------------------------------------------- saved fish
const STORE_KEY = STORAGE_PREFIX + 'myFish';
let saved = [];
try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch { saved = []; }

function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); }
  catch (e) { console.warn('Не удалось сохранить рыбок', e); }
}
function addPhotoFish(c, remember = true) {
  fishes.push(new Fish(c));
  if (remember) { saved.push(c.toDataURL('image/png')); persist(); }
  $('clearBtn').hidden = false;
}
for (const url of saved) {
  const img = new Image();
  img.onload = () => addPhotoFish(toCanvas(img, 0, 0, img.width, img.height), false);
  img.src = url;
}
$('clearBtn').onclick = () => {
  if (!confirm('Убрать всех сфотографированных рыбок из аквариума?')) return;
  for (let i = fishes.length - 1; i >= 0; i--) if (fishes[i].image) fishes.splice(i, 1);
  saved = []; persist();
  $('clearBtn').hidden = true;
};

// ---------------------------------------------------------------- camera dialog
const video = $('video'), preview = $('preview');
let stream = null, raw = null, result = null, flip = false;

function showStep(camera) { $('stepCamera').hidden = !camera; $('stepPreview').hidden = camera; }
function camError(text) { $('camMsg').textContent = text; $('camMsg').hidden = !text; }
function stopCamera() {
  if (stream) stream.getTracks().forEach(tr => tr.stop());
  stream = null; video.srcObject = null;
}
async function startCamera() {
  showStep(true); camError(''); $('shootBtn').disabled = true;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    camError('Камера недоступна в этом браузере (нужен адрес http://localhost или https). Можно выбрать готовую фотографию из файла.');
    return;
  }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
    if ($('modal').hidden || !$('stepPreview').hidden) { s.getTracks().forEach(tr => tr.stop()); return; } // closed meanwhile
    stream = s; video.srcObject = s;
    $('shootBtn').disabled = false;
    video.play().catch(() => {});   // the autoplay attribute normally starts it anyway
  } catch (e) {
    camError(e && e.name === 'NotAllowedError'
      ? 'Нет разрешения на камеру. Разрешите доступ в браузере или выберите фотографию из файла.'
      : 'Не удалось открыть камеру. Можно выбрать фотографию из файла.');
  }
}
function closeModal() { stopCamera(); $('modal').hidden = true; raw = result = null; }

function renderPreview() {
  if (!raw) return;                               // the dialog is closed
  const g = preview.getContext('2d'), pw = preview.width, ph = preview.height;
  const bg = g.createLinearGradient(0, 0, 0, ph);
  bg.addColorStop(0, '#3fc1e8'); bg.addColorStop(1, '#0d5c8a');
  g.fillStyle = bg; g.fillRect(0, 0, pw, ph);

  const seg = segment(raw, +$('tol').value);
  const facing = seg ? detectFacing(seg) : 1;
  const crop = $('optCrop').checked, transparent = $('optClear').checked;
  const fish = buildFish(raw, seg, { crop, transparent });
  const mirror = (facing === -1) !== flip;         // "flip" is the user's correction of the guess
  result = mirror ? flipped(fish) : fish;          // fish in the tank always have the nose on the right

  $('optCrop').disabled = $('optClear').disabled = !seg;
  $('facingMsg').textContent = !seg
    ? 'Рыбку распознать не удалось — в аквариум попадёт фото целиком. Попробуйте подвигать ползунок.'
    : (facing === 1 ? 'Рыбка найдена, голова справа.' : 'Рыбка найдена, голова слева — картинка развёрнута носом вправо.')
      + ' Если голова определена неверно, нажмите «Развернуть».';

  const s = Math.min((pw - 40) / result.width, (ph - 40) / result.height);
  const ox = (pw - result.width * s) / 2, oy = (ph - result.height * s) / 2;
  g.drawImage(result, ox, oy, result.width * s, result.height * s);
  if (seg && !crop) {                              // show what was recognised as the fish
    const bx = mirror ? seg.w - 1 - seg.x1 : seg.x0;
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([6, 4]);
    g.strokeRect(ox + bx * s, oy + seg.y0 * s, (seg.x1 - seg.x0 + 1) * s, (seg.y1 - seg.y0 + 1) * s);
    g.setLineDash([]);
  }
}
function openPreview(c) { raw = c; flip = false; stopCamera(); showStep(false); renderPreview(); }

$('addBtn').onclick = () => { $('modal').hidden = false; startCamera(); };
$('cancelBtn').onclick = closeModal;
$('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
$('retakeBtn').onclick = startCamera;
$('flipBtn').onclick = () => { flip = !flip; renderPreview(); };
$('tol').oninput = renderPreview;
$('optCrop').onchange = renderPreview;
$('optClear').onchange = renderPreview;
$('goBtn').onclick = () => { if (result) addPhotoFish(result); closeModal(); };

$('shootBtn').onclick = () => {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  // only the framed area is taken
  openPreview(toCanvas(video, vw * FRAME_INSET, vh * FRAME_INSET, vw * (1 - 2 * FRAME_INSET), vh * (1 - 2 * FRAME_INSET)));
};
$('fileBtn').onclick = () => $('fileInput').click();
$('fileInput').onchange = e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => { URL.revokeObjectURL(url); openPreview(toCanvas(img, 0, 0, img.width, img.height)); };
  img.onerror = () => { URL.revokeObjectURL(url); camError('Не удалось прочитать этот файл как картинку.'); };
  img.src = url;
};

// Hooks for tests/tests.js and for poking around in the browser console.
window.Akvarium = {
  cutout, segment, detectFacing, buildFish, addPhotoFish, fishes, jellies, crab, pointer, settings,
  SPECIES, Fish, Turtle, makeFishSprite, render, pointerPush, sandY, sandH, unit,
  octo, caveClick, caveGeom, updateOcto, drawOcto,
};
})();
