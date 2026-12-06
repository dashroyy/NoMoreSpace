// The Emojii Game 2. Everything drawn on the game screen: your arena (big, in the middle), your panel (left),
// everybody else's arenas as live tiles (right), and the effects. One canvas, drawn in a 1920x1080 "virtual" space
// (1080x1920 on a phone held upright) and scaled to fit the window.
/* global EmojiRules */
const R = EmojiRules;
const { DOCK_H } = R;
// the field being drawn: the usual one, or (🖥️ Big Screen) the widescreen one (see useField)
let FIELD = R.FIELD;
let AREA = R.AREA;

export const FONT = "'Baloo 2', 'Segoe UI', system-ui, sans-serif";
// Classic mode's arcade lettering (a pixel font; it falls back to a plain monospace until it has loaded)
export const PIXEL = "'Press Start 2P', 'Courier New', monospace";
if (typeof document !== 'undefined' && document.fonts) document.fonts.load("20px 'Press Start 2P'").catch(() => {});
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

// ---------------------------------------------------------------------------
// Emoji sprites (each emoji is drawn once per size into a little canvas, then stamped)
// ---------------------------------------------------------------------------
const cache = new Map();
function sprite(ch, px) {
  const key = ch + '|' + px;
  let c = cache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  const pad = Math.ceil(px * 1.4);
  c.width = c.height = pad;
  const x = c.getContext('2d');
  x.font = `${px}px ${EMOJI_FONT}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(ch, pad / 2, pad / 2 + px * 0.07);
  if (cache.size > 900) cache.clear();
  cache.set(key, c);
  return c;
}

// The danger colours. 🔴 Everything that can hurt you (enemies, their shots, a boss, a live laser, a blast, fire)
// glows with a red outline; 🟡 every warning (a laser's aim line, a bee's dive line, a bomb's blast zone, a boss
// winding up) is yellow. Nothing friendly (loot, your own shots, you) uses either.
export const DANGER = '#ff2e3e';
const DANGER_RGB = '255,46,62';
export const WARN = '#ffbe28';
const WARN_RGB = '255,190,40';
// 💗 and one more: pink. A pink bullet hurts like any other, unless you strike just as it gets to you: then you
// PARRY it (the timing game, R.BEAT). Pink always means "parry me".
export const PARRY = '#ff6bd6';
const PARRY_RGB = '255,107,214';

// The red outline: the emoji's own shape a little fatter, glowing, with a hole where the emoji goes (it is stamped
// on top). Made once per emoji, colour and size step: sizes go in ~9% steps, stretched to fit, so an enemy popping
// in or a boss swelling up reuses a few.
const rings = new Map();
function ringSprite(ch, px, color) {
  const q = Math.max(8, Math.round(2 ** (Math.round(Math.log2(px) * 8) / 8)));
  const key = ch + '|' + q + '|' + color;
  let c = rings.get(key);
  if (c) return c;
  const base = sprite(ch, q);
  const n = base.width;
  const w = Math.max(2, q * 0.06); // how thick the outline is
  const blur = Math.max(6, q * 0.24); // and how far it glows
  const pad = Math.ceil(w + blur);
  const shape = document.createElement('canvas');
  shape.width = shape.height = n;
  const s = shape.getContext('2d');
  s.drawImage(base, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = color;
  s.fillRect(0, 0, n, n);
  const fat = document.createElement('canvas');
  fat.width = fat.height = n + pad * 2;
  const f = fat.getContext('2d');
  for (let i = 0; i < 16; i++) f.drawImage(shape, pad + Math.cos((i / 8) * Math.PI) * w, pad + Math.sin((i / 8) * Math.PI) * w);
  c = document.createElement('canvas');
  c.width = c.height = n + pad * 2;
  c.q = q;
  const x = c.getContext('2d');
  x.shadowColor = color;
  x.shadowBlur = blur;
  x.drawImage(fat, 0, 0);
  x.shadowBlur = 0;
  x.drawImage(fat, 0, 0);
  x.globalCompositeOperation = 'destination-out';
  x.drawImage(base, pad, pad);
  if (rings.size > 300) rings.clear();
  rings.set(key, c);
  return c;
}

// An enemy bullet: its own colour inside, a white-hot core and the red outline glowing round it. Drawn once per
// size, colour and scale and then stamped, so a screen full of bullets costs no blur at all.
const orbs = new Map();
function orbSprite(r, rgb, k) {
  const s = Math.max(0.5, Math.round(k * 4) / 4);
  const rr = Math.round(r * 2) / 2;
  const key = rr + '|' + rgb + '|' + s;
  let c = orbs.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = Math.ceil((rr + 18) * 2 * s);
  c.s = s;
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2);
  x.scale(s, s);
  x.shadowColor = DANGER;
  x.shadowBlur = 12 * s;
  x.strokeStyle = DANGER;
  x.lineWidth = 2.5;
  x.beginPath();
  x.arc(0, 0, rr + 3.5, 0, Math.PI * 2);
  x.stroke();
  x.shadowBlur = 0;
  x.fillStyle = `rgb(${rgb})`;
  x.beginPath();
  x.arc(0, 0, rr + 1, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#fff';
  x.beginPath();
  x.arc(0, 0, rr * 0.45, 0, Math.PI * 2);
  x.fill();
  if (orbs.size > 200) orbs.clear();
  orbs.set(key, c);
  return c;
}

// 📒 A sticker: the emoji with a thick white die-cut edge all round its own shape and a soft shadow under it, as if
// peeled off a sheet. Made once per emoji and size (the edge is the emoji's silhouette stamped in a circle round it).
const stickers = new Map();
function stickerSprite(ch, px, edge) {
  const key = ch + '|' + px + '|' + edge;
  let c = stickers.get(key);
  if (c) return c;
  const base = sprite(ch, px);
  const o = Math.max(3, Math.round(px * 0.075)); // how thick the white edge is
  const pad = o * 3;
  const n = base.width + pad * 2;
  const sil = document.createElement('canvas');
  sil.width = sil.height = n;
  const sx = sil.getContext('2d');
  sx.drawImage(base, pad, pad);
  sx.globalCompositeOperation = 'source-in';
  sx.fillStyle = edge;
  sx.fillRect(0, 0, n, n);
  c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d');
  x.save();
  x.shadowColor = 'rgba(10,4,30,0.55)';
  x.shadowBlur = o * 1.6;
  x.shadowOffsetY = o * 0.8;
  x.drawImage(sil, 0, 0);
  x.restore();
  for (let i = 0; i < 16; i++) x.drawImage(sil, Math.cos((i / 16) * Math.PI * 2) * o, Math.sin((i / 16) * Math.PI * 2) * o);
  x.drawImage(base, pad, pad);
  if (stickers.size > 120) stickers.clear();
  stickers.set(key, c);
  return c;
}
export function sticker(ctx, k, ch, x, y, size, { rot = 0, sx = 1, sy = 1, alpha = 1, edge = '#ffffff' } = {}) {
  if (!(size >= 1.5) || !ch) return;
  const px = Math.max(8, Math.round((size * k) / 8) * 8); // (sizes in steps of 8 px: a slap reuses a few)
  const c = stickerSprite(ch, px, edge);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale((sx * size) / px, (sy * size) / px);
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  ctx.restore();
}

// size is in virtual pixels; `k` is how many real pixels one virtual pixel is (so sprites stay sharp). `ring` puts a
// glowing outline of that colour round its shape (the danger mark), `ringA` says how strongly.
export function emo(ctx, k, ch, x, y, size, { rot = 0, sx = 1, sy = 1, alpha = 1, ring = null, ringA = 1 } = {}) {
  if (!(size >= 1.5) || !ch) return;
  const px = Math.max(4, Math.round((size * k) / 2) * 2);
  const c = sprite(ch, px);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale((sx * size) / px, (sy * size) / px);
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  if (ring && ringA > 0) {
    const rc = ringSprite(ch, px, ring);
    ctx.shadowBlur = 0; // (drawn over any glow of its own the caller gave it)
    ctx.globalAlpha *= Math.min(1, ringA);
    ctx.scale(px / rc.q, px / rc.q);
    ctx.drawImage(rc, -rc.width / 2, -rc.height / 2);
  }
  ctx.restore();
}

export function text(ctx, s, x, y, size, { color = '#fff', align = 'center', weight = 800, stroke = true, base = 'middle', font = FONT } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  if (stroke) {
    ctx.lineWidth = Math.max(2, size / 5.5);
    ctx.strokeStyle = 'rgba(18,6,40,0.85)';
    ctx.lineJoin = 'round';
    ctx.strokeText(s, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// a glassy panel
export function panel(ctx, x, y, w, h, { r = 22, fill = 'rgba(20,10,48,0.72)', line = 'rgba(255,255,255,0.14)', glow = null } = {}) {
  ctx.save();
  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 24;
  }
  rrect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, 'rgba(255,255,255,0.07)');
  g.addColorStop(0.12, fill);
  g.addColorStop(1, fill);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = line;
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
// `big`: the Big view, the normal game look: your arena as big as the screen allows, the stage's scenery right
// across the screen, and the other players as a scoreboard (no little arenas)
export function layout(w, h, big = false, wide = false) {
  const portrait = h > w * 1.1;
  if (wide && !portrait) {
    // 🖥️ Big Screen: the field and its strip ARE the screen (16:9; a screen of another shape has the stage showing
    // past the ends). Everything you need to know sits on top of it, round the edges.
    const vw = Math.max(1920, Math.round((w / h) * 1080));
    const vh = Math.max(1080, Math.round((h / w) * 1920));
    const scale = Math.min(w / vw, h / vh);
    const s = Math.min(vw / AREA.w, vh / AREA.h);
    const aw = AREA.w * s;
    const ah = AREA.h * s;
    const arena = { x: (vw - aw) / 2, y: (vh - ah) / 2, s, w: aw, h: ah };
    return { portrait, big: true, wide: true, vw, vh, scale, ox: (w - vw * scale) / 2, oy: (h - vh * scale) / 2, arena, hud: arena, minis: arena };
  }
  const vw = portrait ? 1080 : 1920;
  const vh = portrait ? 1920 : 1080;
  const scale = Math.min(w / vw, h / vh);
  const ox = (w - vw * scale) / 2;
  const oy = (h - vh * scale) / 2;
  if (portrait && big) {
    // a phone held upright: the field as wide as it will go, and a tall phone's whole height used (the screen is
    // made taller to fit it); under the field a strip for the others and the buttons
    const bvh = Math.max(vh, Math.round((h / w) * vw));
    const bscale = Math.min(w / vw, h / bvh);
    const s = Math.min(1040 / AREA.w, (bvh - 146 - 330) / AREA.h);
    const aw = AREA.w * s;
    const bottom = 146 + AREA.h * s;
    return {
      portrait, big, vw, vh: bvh, scale: bscale, ox: (w - vw * bscale) / 2, oy: (h - bvh * bscale) / 2,
      arena: { x: (vw - aw) / 2, y: 146, s, w: aw, h: AREA.h * s },
      hud: { x: 20, y: 10, w: vw - 40, h: 130 },
      minis: { x: 20, y: bottom + 12, w: vw - 40, h: bvh - bottom - 24, cols: 6 },
    };
  }
  if (big) {
    const s = 1064 / AREA.h;
    const aw = AREA.w * s;
    return {
      portrait, big, vw, vh, scale, ox, oy,
      arena: { x: (vw - aw) / 2, y: 8, s, w: aw, h: AREA.h * s },
      hud: { x: 40, y: 8, w: (vw - aw) / 2 - 80, h: 1064 },
      minis: { x: (vw + aw) / 2 + 40, y: 8, w: (vw - aw) / 2 - 80, h: 1064, cols: 3 },
    };
  }
  if (portrait) {
    const s = Math.min(1000 / AREA.w, 1330 / AREA.h);
    const aw = AREA.w * s;
    return {
      portrait, vw, vh, scale, ox, oy,
      arena: { x: (vw - aw) / 2, y: 150, s, w: aw, h: AREA.h * s },
      hud: { x: 20, y: 10, w: vw - 40, h: 130 },
      minis: { x: 20, y: 150 + AREA.h * s + 16, w: vw - 40, h: vh - (150 + AREA.h * s + 16) - 20, cols: 6 },
    };
  }
  const s = 1010 / AREA.h;
  const aw = AREA.w * s;
  return {
    portrait, vw, vh, scale, ox, oy,
    arena: { x: (vw - aw) / 2, y: 36, s, w: aw, h: AREA.h * s },
    hud: { x: 40, y: 36, w: (vw - aw) / 2 - 80, h: 1010 },
    minis: { x: (vw + aw) / 2 + 40, y: 36, w: (vw - aw) / 2 - 80, h: 1010, cols: 3 },
  };
}

// ---------------------------------------------------------------------------
// Backdrop (a vertical scrolling starfield and slow nebula, in the original's purple and blue)
// ---------------------------------------------------------------------------
const STARS = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() }));

export function backdrop(ctx, L, t, mood) {
  const g = ctx.createLinearGradient(0, 0, L.vw, L.vh);
  const pal = {
    normal: ['#1c3d73', '#46207a'],
    aub: ['#2a0b3d', '#5b1259'],
    boss: ['#3a0b2a', '#2a1060'],
    break: ['#12355e', '#2b1f6e'],
  }[mood] || ['#1c3d73', '#46207a'];
  g.addColorStop(0, pal[0]);
  g.addColorStop(1, pal[1]);
  ctx.fillStyle = g;
  ctx.fillRect(-L.ox / L.scale, -L.oy / L.scale, L.vw + (2 * L.ox) / L.scale, L.vh + (2 * L.oy) / L.scale);
  for (let i = 0; i < 4; i++) {
    const x = L.vw / 2 + Math.cos(t * 0.2 + i * 1.7) * L.vw * 0.33;
    const y = L.vh / 2 + Math.sin(t * 0.27 + i * 2.1) * L.vh * 0.3;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, 420);
    rg.addColorStop(0, mood === 'aub' || mood === 'boss' ? 'rgba(255,60,180,0.16)' : 'rgba(80,180,255,0.14)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, L.vw, L.vh);
  }
  ctx.fillStyle = '#fff';
  for (const s of STARS) {
    ctx.globalAlpha = 0.25 + 0.35 * s.z;
    ctx.fillRect(s.x * L.vw, s.y * L.vh, 1 + s.z * 2, 1 + s.z * 2);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Your arena
// ---------------------------------------------------------------------------
const makeStars = () => Array.from({ length: Math.round((120 * FIELD.w) / R.FIELD.w) }, () => ({ x: Math.random() * FIELD.w, y: Math.random() * FIELD.h, z: 0.3 + Math.random() * 0.7 }));
let FIELD_STARS = makeStars();
// Each round has its own sky: two colours, a glow colour and some big faint scenery drifting past (parallax)
// `accent`: the stage card's colour; `ambient`: its weather; `flash`: now and then the sky lights up
export const THEMES = [
  { top: '#1b3f78', bottom: '#3b2a7a', glow: '120,200,255', accent: '#8fd3ff', decor: ['☁️', '🌈', '☁️', '🎈'] }, // Warm-up
  { top: '#17361f', bottom: '#3d4a1a', glow: '170,255,120', accent: '#b6ff6b', decor: ['💨', '🧻', '🪰', '💨'], ambient: 'bubbles' }, // Stinky Skies
  { top: '#0a1030', bottom: '#1d1450', glow: '120,140,255', accent: '#7d8cff', decor: ['👾', '🛰️', '🪐', '🌍'], grid: true, ambient: 'scan' }, // Invasion
  { top: '#2a0b3d', bottom: '#5b1259', glow: '210,120,255', accent: '#d28cff', decor: ['🍆', '🌙', '✨', '🍆'], ambient: 'sparkles' }, // Aubergine Mode
  { top: '#3a0c12', bottom: '#5a2208', glow: '255,140,60', accent: '#ff8a3c', decor: ['🌋', '☄️', '🔥', '⚡'], ambient: 'embers', flash: 'lightning' }, // Maximum Chaos
  { top: '#3a0a3a', bottom: '#0d3a5a', glow: '120,220,255', accent: '#7fe0ff', decor: ['💦', '🍆', '💧', '💦'], ambient: 'drops' }, // The Final Aubergine
  { top: '#1a1446', bottom: '#4a1f5e', glow: '255,160,220', accent: '#ff9ad9', decor: ['🦋', '🌸', '🌷', '🦋'], ambient: 'petals' }, // Butterfly Swarm
  { top: '#03050c', bottom: '#151a2e', glow: '160,180,255', accent: '#b9c4ff', decor: ['🌑', '🪐', '☄️', '🌕'], ambient: 'dust' }, // Asteroid Belt
  { top: '#3d1200', bottom: '#7a3a00', glow: '255,200,80', accent: '#ffc23c', decor: ['☀️', '🔥', '🌋', '☄️'], ambient: 'embers', flash: 'flare' }, // Solar Storm
  { top: '#0b6a86', bottom: '#041a33', glow: '90,230,255', accent: '#4fe3d0', decor: ['🐠', '🐚', '🐟', '🪸'], ambient: 'sea' }, // Deep Dive
  { top: '#0d1f4a', bottom: '#6a93c4', glow: '200,235,255', accent: '#bfe6ff', decor: ['🌲', '🏔️', '🎄', '🌲'], ambient: 'snow' }, // Snow Day
];
const hash = (i) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

// 💗 a pink bullet: a heart in a pink glow, and, as it nears you, a pink circle closing in on it. Strike when the
// circle touches the heart (it turns white): that is a PARRY.
function drawPink(ctx, k, a, f, t) {
  const p = a.player;
  const gap = Math.hypot(f.x - p.x, f.y - p.y) - (R.PLAYER.r + f.r + 3);
  const reach = R.BEAT.parry;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r + 22);
  g.addColorStop(0, `rgba(${PARRY_RGB},0.6)`);
  g.addColorStop(1, `rgba(${PARRY_RGB},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(f.x, f.y, f.r + 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (gap < 240 && a.alive) {
    const now = gap < reach;
    const rr = f.r + 12 + Math.max(0, gap - reach) * 0.5;
    ctx.save();
    ctx.strokeStyle = now ? '#ffffff' : `rgba(${PARRY_RGB},${0.35 + 0.6 * (1 - gap / 240)})`;
    ctx.lineWidth = now ? 5 : 3;
    if (now) {
      ctx.shadowColor = PARRY;
      ctx.shadowBlur = 16;
    }
    ctx.beginPath();
    ctx.arc(f.x, f.y, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  emo(ctx, k, '💗', f.x, f.y, Math.max(26, f.r * 2.6) * (1 + Math.sin(t * 14 + f.x) * 0.08), { ring: PARRY, ringA: 0.9 });
}

// ⚡ the beat rings: a numbered circle riding on its target, and a bigger circle closing in on it; strike as they meet.
// The next ring is cyan and solid, later ones lavender and fainter, joined by a dotted line in the order to hit them.
function drawBeats(ctx, a, t) {
  const B = R.BEAT;
  const RR = 30;
  ctx.save();
  // the dotted path from one ring to the next
  ctx.setLineDash([4, 9]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  a.beats.forEach((r, i) => {
    if ((r.at - a.t) / B.approach > 1.1) return;
    if (i === 0) ctx.moveTo(r.x, r.y);
    else ctx.lineTo(r.x, r.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = a.beats.length - 1; i >= 0; i--) {
    const r = a.beats[i];
    const u = (r.at - a.t) / B.approach; // 1 when it shows up, 0 when it closes
    if (u > 1.1) continue;
    const next = i === 0;
    const fade = Math.max(0, Math.min(1, (1.1 - u) / 0.25)) * (next ? 1 : 0.6);
    const pop = 1 + Math.max(0, 1 - (1.1 - u) / 0.15) * 0.3; // (it pops in)
    const inWin = Math.abs(a.t - r.at) <= B.great;
    ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(16,8,44,0.6)';
    ctx.beginPath();
    ctx.arc(r.x, r.y, RR * pop, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = next ? (inWin ? '#ff7ad9' : '#5ee6ff') : '#c8afff';
    ctx.beginPath();
    ctx.arc(r.x, r.y, RR * pop - 6, 0, Math.PI * 2);
    ctx.stroke();
    text(ctx, String(r.n), r.x, r.y + 2, 28, { color: '#ffffff' });
    // the approach circle
    if (u > -0.25) {
      const ar = RR * (1 + 2.4 * Math.max(0, u));
      ctx.lineWidth = inWin ? 5 : 4;
      ctx.strokeStyle = inWin ? '#ff7ad9' : 'rgba(255,255,255,0.9)';
      ctx.shadowColor = '#ff7ad9';
      ctx.shadowBlur = inWin ? 20 : 0;
      ctx.globalAlpha = fade * (u < 0 ? Math.max(0, 1 + u * 4) : 1);
      ctx.beginPath();
      ctx.arc(r.x, r.y, ar, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }
  ctx.restore();
}

// the stage's weather: drawn from the time alone (no state), so it costs nothing to keep
// 🌨️ how hard the wind blows right now, and how far it has blown the snow so far (kept between frames)
const WIND = { now: 0, pos: 0, last: 0 };
function blow(a, t) {
  const dt = Math.min(0.1, Math.max(0, t - WIND.last));
  WIND.last = t;
  WIND.now += ((a.wind || 0) - WIND.now) * Math.min(1, dt * 6);
  WIND.pos += WIND.now * dt * 420;
}

function drawAmbient(ctx, k, th, t, speed) {
  const kind = th.ambient;
  if (!kind) return;
  ctx.save();
  if (kind === 'snow') {
    // a frosty night: the northern lights rippling across the top, snow falling (blown sideways in a blizzard) and
    // drifts of snow along the bottom
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const rgb = ['90,255,170', '120,200,255', '255,120,220'][i];
      const y0 = 60 + i * 46;
      ctx.beginPath();
      for (let x = -20; x <= FIELD.w + 20; x += 20) {
        const y = y0 + Math.sin(x * 0.012 + t * (0.35 + i * 0.12) + i * 2) * 28 + Math.sin(x * 0.031 - t * 0.5) * 10;
        if (x === -20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let x = FIELD.w + 20; x >= -20; x -= 20) {
        const y = y0 + 70 + Math.sin(x * 0.012 + t * (0.35 + i * 0.12) + i * 2) * 28 + Math.sin(x * 0.02 + t * 0.4) * 16;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, y0 - 30, 0, y0 + 110);
      const al = 0.1 + 0.05 * Math.sin(t * 0.8 + i * 1.7);
      g.addColorStop(0, `rgba(${rgb},0)`);
      g.addColorStop(0.35, `rgba(${rgb},${al})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // snowflakes: three layers, the near ones bigger and quicker
    const lean = WIND.now * 0.9;
    for (let i = 0; i < 54; i++) {
      const layer = i % 3;
      const fall = 30 + layer * 26 + hash(i + 80) * 20;
      const y = (hash(i + 81) * FIELD.h + t * fall) % (FIELD.h + 20) - 10;
      const x = (((hash(i + 82) * FIELD.w + Math.sin(t * 0.9 + i) * 16 + WIND.pos * (0.6 + layer * 0.4)) % FIELD.w) + FIELD.w) % FIELD.w;
      const r = 1.2 + layer * 1.1 + hash(i + 83);
      ctx.fillStyle = `rgba(255,255,255,${0.35 + layer * 0.2})`;
      if (Math.abs(lean) > 0.15) {
        // (in a blizzard they streak along)
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = r;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - lean * (12 + layer * 10), y - 3);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // drifts along the bottom
    ctx.fillStyle = 'rgba(235,245,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(0, FIELD.h);
    for (let x = 0; x <= FIELD.w; x += 16) ctx.lineTo(x, FIELD.h - 22 - Math.sin(x * 0.02 + 1.3) * 10 - Math.sin(x * 0.051) * 6);
    ctx.lineTo(FIELD.w, FIELD.h);
    ctx.closePath();
    ctx.fill();
  }
  if (kind === 'bubbles') {
    for (let i = 0; i < 16; i++) {
      const y = FIELD.h - ((hash(i) * FIELD.h + t * (30 + hash(i + 9) * 30)) % (FIELD.h + 40));
      const x = hash(i + 3) * FIELD.w + Math.sin(t * 1.5 + i) * 14;
      const r = 5 + hash(i + 5) * 10;
      ctx.strokeStyle = 'rgba(180,255,120,0.28)';
      ctx.fillStyle = 'rgba(160,255,100,0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === 'sea') {
    // under the sea: shafts of sunlight swaying down from the surface, bubbles wobbling up, specks drifting down
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const x = (hash(i + 21) * 1.1 - 0.15) * FIELD.w + Math.sin(t * 0.35 + i * 1.7) * 50;
      const w = 50 + hash(i + 22) * 80;
      const lean = 90 + hash(i + 23) * 90;
      const al = 0.06 + 0.05 * Math.sin(t * 0.7 + i * 2.1);
      const g = ctx.createLinearGradient(0, 0, 0, FIELD.h * 0.9);
      g.addColorStop(0, `rgba(190,250,255,${al})`);
      g.addColorStop(1, 'rgba(190,250,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, 0);
      ctx.lineTo(x + w / 2, 0);
      ctx.lineTo(x + w * 1.4 + lean, FIELD.h * 0.9);
      ctx.lineTo(x - w * 0.4 + lean, FIELD.h * 0.9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 14; i++) {
      const y = FIELD.h - ((hash(i + 40) * FIELD.h + t * (50 + hash(i + 41) * 50)) % (FIELD.h + 40));
      const x = hash(i + 42) * FIELD.w + Math.sin(t * 2.2 + i) * 10;
      const r = 3 + hash(i + 43) * 8;
      ctx.strokeStyle = 'rgba(200,245,255,0.35)';
      ctx.fillStyle = 'rgba(200,245,255,0.07)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(220,255,250,0.28)';
    for (let i = 0; i < 26; i++) {
      const y = (hash(i + 60) * FIELD.h + t * (8 + hash(i + 61) * 10)) % FIELD.h;
      const x = (hash(i + 62) * FIELD.w + Math.sin(t * 0.6 + i) * 18 + FIELD.w) % FIELD.w;
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (kind === 'scan') {
    // a slow CRT scanline sweeping down, and fine scan lines
    const y = (t * 120) % (FIELD.h + 200) - 100;
    const g = ctx.createLinearGradient(0, y - 60, 0, y + 60);
    g.addColorStop(0, 'rgba(120,140,255,0)');
    g.addColorStop(0.5, 'rgba(160,180,255,0.12)');
    g.addColorStop(1, 'rgba(120,140,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 60, FIELD.w, 120);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let yy = 0; yy < FIELD.h; yy += 4) ctx.fillRect(0, yy, FIELD.w, 1);
  } else if (kind === 'sparkles') {
    for (let i = 0; i < 22; i++) {
      const tw = 0.5 + 0.5 * Math.sin(t * (2 + hash(i) * 3) + i);
      const x = hash(i + 1) * FIELD.w;
      const y = (hash(i + 2) * FIELD.h + t * speed * 0.15) % FIELD.h;
      const r = 2 + tw * 5;
      ctx.strokeStyle = `rgba(230,170,255,${0.15 + tw * 0.45})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r);
      ctx.lineTo(x, y + r);
      ctx.stroke();
    }
  } else if (kind === 'embers') {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 28; i++) {
      const y = FIELD.h - ((hash(i) * FIELD.h + t * (60 + hash(i + 4) * 90)) % (FIELD.h + 20));
      const x = hash(i + 7) * FIELD.w + Math.sin(t * 2 + i * 1.7) * 20;
      const fl = 0.4 + 0.6 * Math.abs(Math.sin(t * 9 + i));
      ctx.fillStyle = `rgba(255,${120 + Math.floor(hash(i + 2) * 100)},40,${0.35 * fl})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.5 + hash(i + 3) * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'drops') {
    ctx.strokeStyle = 'rgba(150,220,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const y = (hash(i) * FIELD.h + t * (380 + hash(i + 1) * 200)) % (FIELD.h + 40) - 20;
      const x = hash(i + 6) * FIELD.w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + 18);
      ctx.stroke();
    }
  } else if (kind === 'petals') {
    for (let i = 0; i < 12; i++) {
      const y = (hash(i) * FIELD.h + t * (50 + hash(i + 1) * 40)) % (FIELD.h + 40) - 20;
      const x = hash(i + 5) * FIELD.w + Math.sin(t * 1.2 + i * 2) * 40;
      emo(ctx, k, '🌸', x, y, 16 + hash(i + 2) * 10, { rot: t * (1 + hash(i)) + i, alpha: 0.45 });
    }
  } else if (kind === 'dust') {
    ctx.strokeStyle = 'rgba(190,200,255,0.22)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 30; i++) {
      const y = (hash(i) * FIELD.h + t * (520 + hash(i + 1) * 300)) % (FIELD.h + 60) - 30;
      const x = (hash(i + 8) * FIELD.w + t * 60) % FIELD.w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 8, y - 30);
      ctx.stroke();
    }
  }
  ctx.restore();
  // now and then: lightning (Maximum Chaos) or a solar flare (Solar Storm)
  if (th.flash) {
    const cycle = th.flash === 'lightning' ? 5.5 : 7;
    const ph = t % cycle;
    if (ph < 0.35) {
      const f = 1 - ph / 0.35;
      if (th.flash === 'lightning') {
        ctx.fillStyle = `rgba(255,255,255,${0.18 * f})`;
        ctx.fillRect(0, 0, FIELD.w, FIELD.h);
        ctx.save();
        ctx.strokeStyle = `rgba(255,240,200,${0.8 * f})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        let x = hash(Math.floor(t / cycle)) * FIELD.w;
        ctx.moveTo(x, 0);
        for (let y = 40; y < 360; y += 40) {
          x += (hash(y + Math.floor(t / cycle)) - 0.5) * 80;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, FIELD.h);
        g.addColorStop(0, `rgba(255,190,60,${0.4 * f})`);
        g.addColorStop(1, 'rgba(255,190,60,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, FIELD.w, FIELD.h);
      }
    }
  }
}
const makeDecor = () => Array.from({ length: Math.round((7 * FIELD.w) / R.FIELD.w) }, (_, i) => ({ x: ((i * 0.37 + 0.11) % 1) * FIELD.w, y: ((i * 0.61 + 0.2) % 1) * FIELD.h * 1.4, size: 110 + ((i * 53) % 90), z: 0.25 + ((i * 0.29) % 0.5), rot: ((i * 1.7) % 1) - 0.5 }));
let DECOR = makeDecor();

// 🖥️ Big Screen draws a widescreen field; everything else the usual one (the stars and scenery are made to fit it)
export function useField(wide) {
  const F = wide ? R.WIDE_FIELD : R.FIELD;
  if (F === FIELD) return;
  FIELD = F;
  AREA = wide ? R.WIDE_AREA : R.AREA;
  FIELD_STARS = makeStars();
  DECOR = makeDecor();
}
const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

// ---------------------------------------------------------------------------
// The Big view: the stage goes right across the screen. The sky is the arena's own (lined up with it, so the field
// doesn't look like a box), and either side has the stage's scenery and weather as if the world went on: big faint
// trees, mountains, planets drifting past at their own speed, the same stars and snow and bubbles.
// ---------------------------------------------------------------------------
const SIDE_DECOR = Array.from({ length: 5 }, (_, i) => ({ x: 60 + ((i * 0.43 + 0.17) % 1) * 420, y: ((i * 0.57 + 0.1) % 1) * 1500, size: 170 + ((i * 61) % 120), z: 0.3 + ((i * 0.31) % 0.5), rot: ((i * 1.3) % 1) - 0.5 }));
export function drawWideStage(ctx, k, L, a, round, look, t) {
  const A = L.arena;
  const th = themeFor(round, look);
  const bossy = a && (a.boss || a.phase === 'boss');
  const x0 = -L.ox / L.scale;
  const y0 = -L.oy / L.scale;
  const W = L.vw + (2 * L.ox) / L.scale;
  const H = L.vh + (2 * L.oy) / L.scale;
  // the sky, lined up with the arena's
  const g = ctx.createLinearGradient(0, A.y, 0, A.y + FIELD.h * A.s);
  g.addColorStop(0, th.top);
  g.addColorStop(1, th.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, W, H);
  const speed = (a && a.phase === 'break' ? 20 : bossy ? 260 : 120) * 0.6;
  const sides = L.portrait
    ? [{ x: x0, y: y0, w: W, h: A.y - y0, flip: false, dt: 11 }, { x: x0, y: A.y + A.h, w: W, h: y0 + H - A.y - A.h, flip: true, dt: 29 }]
    : [{ x: x0, y: y0, w: A.x - x0, h: H, flip: true, dt: 37 }, { x: A.x + A.w, y: y0, w: x0 + W - A.x - A.w, h: H, flip: false, dt: 71 }];
  for (const sd of sides) {
    if (sd.w <= 0 || sd.h <= 0) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sd.x, sd.y, sd.w, sd.h);
    ctx.clip();
    // big scenery drifting down, slower than the field's (it is further away)
    th.decor.forEach((ic, i) => {
      for (const d of SIDE_DECOR.filter((_, j) => j % th.decor.length === i)) {
        const span = sd.h + 600;
        const y = sd.y - 300 + ((d.y + t * speed * d.z * 0.3) % span);
        const x = sd.flip ? sd.x + sd.w - d.x : sd.x + d.x;
        emo(ctx, k, ic, x, y, d.size, { alpha: 0.16 + d.z * 0.18, rot: d.rot + Math.sin(t * 0.25 + d.x) * 0.08 });
      }
    });
    // the stars and the weather, as on the field (drawn as a stretch of field running on from the arena's edge,
    // mirrored on the left, a little further along in time so it doesn't copy the field)
    const tt = t + sd.dt;
    const ox = L.portrait ? A.x : sd.flip ? sd.x + sd.w : sd.x;
    ctx.translate(ox, sd.y);
    ctx.scale(sd.flip ? -A.s : A.s, A.s);
    const hF = sd.h / A.s + 40; // (the side's height, in the field's units)
    ctx.fillStyle = '#fff';
    for (let rep = L.portrait ? -1 : 0; rep * FIELD.w * A.s < sd.w + FIELD.w * A.s; rep++) {
      for (const s of FIELD_STARS) {
        const y = (((s.y / FIELD.h) * hF + tt * speed * s.z) % hF) - 20;
        ctx.globalAlpha = 0.15 + s.z * 0.4;
        ctx.fillRect(s.x + rep * FIELD.w, y, 1.2 + s.z * 1.6, 2 + s.z * (bossy ? 10 : 4));
      }
    }
    ctx.globalAlpha = 1;
    if (!L.portrait) ctx.translate(0, (A.y - sd.y) / A.s); // (the weather lines up with the field's)
    drawAmbient(ctx, k, th, tt, speed);
    ctx.restore();
  }
  // the stage's glow low down, the whole width; a boss turns the edges red
  const tg = ctx.createRadialGradient(L.vw / 2, A.y + FIELD.h * A.s * 1.1, 0, L.vw / 2, A.y + FIELD.h * A.s * 1.1, L.vw * 0.6);
  tg.addColorStop(0, `rgba(${th.glow},0.2)`);
  tg.addColorStop(1, `rgba(${th.glow},0)`);
  ctx.fillStyle = tg;
  ctx.fillRect(x0, y0, W, H);
  if (bossy) {
    const vg = ctx.createRadialGradient(L.vw / 2, L.vh / 2, L.vh * 0.35, L.vw / 2, L.vh / 2, L.vw * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(140,0,40,${0.35 + Math.sin(t * 3) * 0.12})`);
    ctx.fillStyle = vg;
    ctx.fillRect(x0, y0, W, H);
  }
  // the sides a touch darker, so the panels on them read easily and the field stands out
  ctx.fillStyle = 'rgba(8,3,26,0.28)';
  for (const sd of sides) ctx.fillRect(sd.x, sd.y, sd.w, sd.h);
}

// (the Big view) the field's edges: two glowing rails in the stage's colour, so you can see where it ends
export function drawFieldEdges(ctx, L, round, look, t) {
  const A = L.arena;
  const th = themeFor(round, look);
  const fh = FIELD.h * A.s;
  ctx.save();
  for (const x of [A.x, A.x + A.w]) {
    const g = ctx.createLinearGradient(x - 26, 0, x + 26, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 26, A.y, 52, A.h);
    const lg = ctx.createLinearGradient(0, A.y, 0, A.y + fh);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.15, th.accent);
    lg.addColorStop(0.85, th.accent);
    lg.addColorStop(1, 'rgba(255,255,255,0.2)');
    ctx.globalAlpha = 0.55 + Math.sin(t * 2) * 0.1;
    ctx.shadowColor = th.accent;
    ctx.shadowBlur = 14;
    ctx.fillStyle = lg;
    ctx.fillRect(x - 2, A.y, 4, A.h);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}
const GEM_COLORS = { gem: '#5ee6ff', gem5: '#b98bff' };

// fx: the renderer's own particles, floating texts and flashes (see Fx below)
// '#rrggbb' or 'r,g,b' turned round the colour wheel by `deg` (cached)
const hueCache = new Map();
function hueShift(c, deg) {
  if (!deg) return c;
  const key = c + '|' + deg;
  if (hueCache.has(key)) return hueCache.get(key);
  let r, g, b;
  if (c[0] === '#') {
    const n = parseInt(c.slice(1), 16);
    r = (n >> 16) & 255;
    g = (n >> 8) & 255;
    b = n & 255;
  } else [r, g, b] = c.split(',').map(Number);
  // rotate in RGB space around the grey axis
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const m = [
    cos + (1 - cos) / 3, (1 - cos) / 3 - Math.sqrt(1 / 3) * sin, (1 - cos) / 3 + Math.sqrt(1 / 3) * sin,
    (1 - cos) / 3 + Math.sqrt(1 / 3) * sin, cos + (1 - cos) / 3, (1 - cos) / 3 - Math.sqrt(1 / 3) * sin,
    (1 - cos) / 3 - Math.sqrt(1 / 3) * sin, (1 - cos) / 3 + Math.sqrt(1 / 3) * sin, cos + (1 - cos) / 3,
  ];
  const cl = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const R2 = cl(r * m[0] + g * m[1] + b * m[2]);
  const G2 = cl(r * m[3] + g * m[4] + b * m[5]);
  const B2 = cl(r * m[6] + g * m[7] + b * m[8]);
  const out = c[0] === '#' ? '#' + [R2, G2, B2].map((v) => v.toString(16).padStart(2, '0')).join('') : `${R2},${G2},${B2}`;
  hueCache.set(key, out);
  return out;
}
const WEATHERS = [[null, 'sparkles', 'petals'], ['bubbles', 'bubbles', 'drops'], ['scan', 'dust', 'sparkles'], ['sparkles', 'petals', 'bubbles'], ['embers', 'dust', 'drops'], ['drops', 'sparkles', 'bubbles'], ['petals', 'sparkles', 'bubbles'], ['dust', 'sparkles', 'embers'], ['embers', 'dust', 'sparkles'], ['sea'], ['snow']];
const lookCache = new Map();
export function themeFor(round, look) {
  const th = THEMES[round] || THEMES[0];
  if (!look) return th;
  const key = round + '|' + look.hue + '|' + look.weather + '|' + look.decor;
  if (lookCache.has(key)) return lookCache.get(key);
  const opts = WEATHERS[round] || [th.ambient];
  const decor = th.decor.slice(look.decor % th.decor.length).concat(th.decor.slice(0, look.decor % th.decor.length));
  const out = { ...th, top: hueShift(th.top, look.hue), bottom: hueShift(th.bottom, look.hue), glow: hueShift(th.glow, look.hue), accent: hueShift(th.accent, look.hue), ambient: opts[Math.floor(look.weather * opts.length) % opts.length], decor };
  if (lookCache.size > 60) lookCache.clear();
  lookCache.set(key, out);
  return out;
}

export function drawArena(ctx, k, a, fx, t, opts = {}) {
  const { hold = null, warn = null } = opts;
  const p = a.player;
  // ---- the field ----
  ctx.save();
  rrect(ctx, 0, 0, FIELD.w, AREA.h, a.wide ? 0 : 26);
  ctx.clip();
  const bossy = a.boss || a.phase === 'boss';
  const th = themeFor(a.round, a.plan && a.plan.look);
  const g = ctx.createLinearGradient(0, 0, 0, FIELD.h);
  g.addColorStop(0, th.top);
  g.addColorStop(1, th.bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  if (bossy) {
    // the boss turns the sky red at the edges, pulsing
    const vg = ctx.createRadialGradient(FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.25, FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(140,0,40,${0.35 + Math.sin(t * 3) * 0.12})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  }
  const warp = opts.warp || 0; // a new round: everything rushes past at warp speed for a moment
  const speed = (a.phase === 'break' ? 20 : bossy ? 260 : 120) * (1 + warp * 9);
  if (th.grid) {
    // the Invasion's retro grid floor
    ctx.strokeStyle = 'rgba(120,140,255,0.13)';
    ctx.lineWidth = 2;
    const off = (t * speed * 0.5) % 60;
    for (let y = off; y < FIELD.h; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(FIELD.w, y);
      ctx.stroke();
    }
    for (let x = 0; x <= FIELD.w; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, FIELD.h);
      ctx.stroke();
    }
  }
  // big faint scenery drifting down behind everything
  for (const d of DECOR) {
    const y = ((d.y + t * speed * d.z * 0.25) % (FIELD.h * 1.4)) - FIELD.h * 0.2;
    emo(ctx, k, th.decor[DECOR.indexOf(d) % th.decor.length], d.x, y, d.size, { alpha: 0.13 + d.z * 0.1, rot: d.rot + Math.sin(t * 0.3 + d.x) * 0.1 });
  }
  // stars scrolling down (faster in a boss fight, a blur at warp speed): the vertical shooter feel
  ctx.fillStyle = '#fff';
  for (const s of FIELD_STARS) {
    const y = (s.y + t * speed * s.z) % FIELD.h;
    ctx.globalAlpha = 0.2 + s.z * 0.5 + warp * 0.3;
    ctx.fillRect(s.x, y, 1.2 + s.z * 1.6, 2 + s.z * (bossy ? 10 : 4) + warp * 90 * s.z);
  }
  ctx.globalAlpha = 1;
  blow(a, t);
  drawAmbient(ctx, k, th, t, speed);
  // the theme's glow, low down
  const tg = ctx.createRadialGradient(FIELD.w / 2, FIELD.h * 1.1, 0, FIELD.w / 2, FIELD.h * 1.1, FIELD.h * 0.8);
  tg.addColorStop(0, `rgba(${th.glow},0.22)`);
  tg.addColorStop(1, `rgba(${th.glow},0)`);
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  // a soft glow behind you
  const pg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 220);
  pg.addColorStop(0, 'rgba(255,225,120,0.12)');
  pg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = pg;
  ctx.fillRect(0, 0, FIELD.w, FIELD.h);

  // ---- loot ----
  for (const q of a.pickups) {
    const bob = Math.sin(t * 6 + q.id) * 3;
    const fade = q.life - q.t < 2 ? 0.4 + 0.6 * Math.abs(Math.sin(t * 10)) : 1;
    if (q.kind === 'gem' || q.kind === 'gem5') {
      const r = q.kind === 'gem5' ? 9 : 6;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(q.x, q.y + bob);
      ctx.rotate(Math.PI / 4);
      ctx.shadowColor = GEM_COLORS[q.kind];
      ctx.shadowBlur = 12;
      ctx.fillStyle = GEM_COLORS[q.kind];
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(-r * 0.6, -r * 0.6, r * 0.6, r * 0.6);
      ctx.restore();
    } else if (q.kind === 'coin') emo(ctx, k, '🪙', q.x, q.y + bob, 26, { alpha: fade, sx: Math.cos(t * 6 + q.id) });
    else if (q.kind === 'hand') {
      const born = Math.min(q.t * 5, 1);
      ctx.save();
      ctx.shadowColor = '#ffe066';
      ctx.shadowBlur = 26;
      emo(ctx, k, '👋', q.x, q.y, 58 * (born < 1 ? born * 1.15 : 1 + Math.sin(t * 5) * 0.06), { rot: Math.sin(t * 9) * 0.25, alpha: fade });
      ctx.restore();
    } else if (q.kind === 'box') {
      ctx.save();
      ctx.shadowColor = '#ff7ad9';
      ctx.shadowBlur = 22;
      emo(ctx, k, '🎁', q.x, q.y + bob, 44, { rot: Math.sin(t * 4) * 0.15, alpha: fade });
      ctx.restore();
    } else if (q.kind === 'heart') {
      ctx.save();
      ctx.shadowColor = '#7dffb0'; // (a green glow, good for you: red is for danger)
      ctx.shadowBlur = 18;
      emo(ctx, k, '❤️', q.x, q.y + bob, 32 * (1 + Math.sin(t * 9) * 0.1), { alpha: fade });
      ctx.restore();
    } else if (q.kind === 'clock') {
      // ⏰ an alarm clock (from a golden elite), ringing away: grab it and everything stops
      ctx.save();
      ctx.shadowColor = '#9fe8ff';
      ctx.shadowBlur = 24;
      const ring = Math.floor(t * 3) % 2 ? Math.sin(t * 70) * 0.16 : 0;
      emo(ctx, k, '⏰', q.x, q.y + bob, 42, { rot: ring, alpha: fade });
      ctx.restore();
    } else if (q.kind === 'up') {
      // (Classic) a 🆙: a glowing badge in a pulsing ring (it blinks when it is about to go)
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.strokeStyle = `rgba(125,255,176,${0.5 + Math.sin(t * 8 + q.id) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(q.x, q.y + bob, 32 + Math.sin(t * 6 + q.id) * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowColor = '#7dffb0';
      ctx.shadowBlur = 26;
      emo(ctx, k, '🆙', q.x, q.y + bob, 46 * (1 + Math.sin(t * 8 + q.id) * 0.07), { rot: Math.sin(t * 3 + q.id) * 0.12, alpha: fade });
      ctx.restore();
    } else if (q.kind === 'chest') drawChest(ctx, k, q, t);
    else if (q.kind === 'shrine') drawShrine(ctx, k, q, t, a, fade);
    else if (q.kind === 'loot') drawLootBox(ctx, k, q, t);
  }

  // ---- enemies ----
  for (let i = a.enemies.length - 1; i >= 0; i--) if (a.enemies[i].kind === 'snake') drawSnake(ctx, k, a.enemies[i], a, t);
  for (const e of a.enemies) {
    const def = R.ENEMIES[e.kind];
    if (e.kind === 'bomb') {
      drawBomb(ctx, k, e, t);
      continue;
    }
    if (e.kind === 'snake') continue;
    const kb = (e.flash || 0) * 70;
    ctx.save();
    ctx.translate((e.kx || 0) * kb, (e.ky || 0) * kb);
    shadow(ctx, e.x, e.y, e.r);
    let rot = 0;
    let sx = 1;
    let sy = 1;
    if (e.kind === 'poo') {
      const b = Math.sin(t * 8 + e.wob);
      rot = b * 0.08;
      sx = 1 + b * 0.05;
      sy = 1 - b * 0.05;
    }
    if (e.kind === 'germ') rot = t * 3 + e.id;
    if (e.kind === 'ghost') sy = 1 + Math.sin(t * 5 + e.id) * 0.05;
    if (e.kind === 'rock') rot = e.rot || 0;
    if (e.kind === 'butterfly') {
      // flapping wings, and a tilt into the dive
      sx = 0.55 + Math.abs(Math.cos(t * 16 + e.id)) * 0.45;
      if (e.stage === 'dive') rot = (e.ang || Math.PI / 2) - Math.PI / 2;
    }
    if (e.kind === 'mine') {
      // a mine glows red, faster the closer you are
      const near = Math.max(0, 1 - Math.hypot(e.x - a.player.x, e.y - a.player.y) / 260);
      ctx.save();
      ctx.strokeStyle = `rgba(255,60,80,${0.25 + 0.35 * Math.abs(Math.sin(t * (4 + near * 10) + e.id))})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (e.kind === 'aub') sx = Math.cos(e.ang || 0) < 0 ? -1 : 1;
    if (e.kind === 'snowman') {
      // ⛄ it leans back to throw, then follows through
      const wind = e.stage === 'stand' ? Math.max(0, 0.4 - e.lobT) / 0.4 : 0;
      rot = -wind * 0.32 + Math.sin(t * 2 + e.id) * 0.04;
      sy = 1 + Math.sin(t * 3 + e.id) * 0.03;
    }
    if (e.kind === 'flake') rot = e.rot || 0;
    if (e.kind === 'penguin') {
      if (e.stage === 'aim' || e.stage === 'slide') {
        // 🟡 its lane, right across the screen, chevrons running the way it will slide
        const h = e.r + 16;
        const f = e.stage === 'aim' ? 1 - Math.max(0, e.aimT) / R.PENGUIN.warn : 1;
        ctx.save();
        const x0 = e.dir > 0 ? e.x : 0;
        const x1 = e.dir > 0 ? FIELD.w : e.x;
        ctx.fillStyle = `rgba(${WARN_RGB},${e.stage === 'slide' ? 0.08 : 0.08 + 0.14 * f})`;
        ctx.fillRect(x0, e.y - h, x1 - x0, h * 2);
        if (e.stage === 'aim') {
          ctx.strokeStyle = `rgba(${WARN_RGB},${0.55 + 0.4 * Math.abs(Math.sin(t * 18))})`;
          ctx.lineWidth = 3;
          ctx.setLineDash([14, 10]);
          ctx.lineDashOffset = -t * 160 * e.dir;
          for (const yy of [e.y - h, e.y + h]) {
            ctx.beginPath();
            ctx.moveTo(x0, yy);
            ctx.lineTo(x1, yy);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.fillStyle = `rgba(${WARN_RGB},${0.5 + 0.4 * f})`;
          for (let i = 0; i < 5; i++) {
            const cx = e.x + e.dir * (70 + ((i * 110 + t * 260) % 550));
            if (cx < -20 || cx > FIELD.w + 20) continue;
            ctx.beginPath();
            ctx.moveTo(cx + e.dir * 14, e.y);
            ctx.lineTo(cx - e.dir * 6, e.y - 14);
            ctx.lineTo(cx - e.dir * 6, e.y + 14);
            ctx.closePath();
            ctx.fill();
          }
        }
        ctx.restore();
      }
      if (e.stage === 'slide') {
        // on its belly, head first, kicking up snow
        rot = (e.dir > 0 ? 1 : -1) * Math.PI / 2;
        ctx.save();
        ctx.fillStyle = 'rgba(240,250,255,0.55)';
        for (let i = 0; i < 6; i++) {
          const d = 18 + i * 12 + ((t * 300 + i * 37) % 12);
          ctx.beginPath();
          ctx.arc(e.x - e.dir * d, e.y + 6 + Math.sin(t * 40 + i) * 4, 6 - i * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (e.stage === 'aim') {
        rot = Math.sin(t * 36) * 0.08;
        sy = 1 - 0.08 * Math.abs(Math.sin(t * 9));
      } else rot = Math.sin(t * 14 + e.id) * 0.16; // (a waddle)
    }
    if (e.kind === 'puffer') {
      // 🐡 swells as it puffs up, shivering; 🟡 a yellow ring closes in on it: when it touches, it bursts
      const g = e.r / (e.r0 || e.r);
      sx = g;
      sy = g;
      if (e.stage === 'puff') {
        sx *= 1 + Math.sin(t * 50) * 0.05 * e.puff;
        sy *= 1 - Math.sin(t * 50) * 0.05 * e.puff;
        ctx.save();
        ctx.strokeStyle = `rgba(${WARN_RGB},${0.55 + 0.4 * Math.abs(Math.sin(t * 24))})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([8, 7]);
        ctx.lineDashOffset = -t * 60;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 10 + (1 - e.puff) * 64, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else rot = Math.sin(t * 2 + (e.wob || 0)) * 0.14;
    }
    if (e.kind === 'squid') {
      if (e.stage === 'charge' && !(e.frozen > 0)) {
        // 🟡 charging a shock: its reach, a yellow ring, filling up from the middle
        const f = 1 - Math.max(0, e.zapT) / R.SQUID.warn;
        ctx.save();
        ctx.fillStyle = `rgba(${WARN_RGB},${0.07 + 0.16 * f})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, R.SQUID.reach * f, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${WARN_RGB},${0.6 + 0.35 * Math.abs(Math.sin(t * 30))})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = t * 80;
        ctx.beginPath();
        ctx.arc(e.x, e.y, R.SQUID.reach, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        rot = Math.sin(t * 45) * 0.09;
        sx = 1 + f * 0.12;
        sy = 1 - f * 0.08;
      } else {
        // swimming in spurts: squeezed thin as it pushes off, then easing back
        const q = (1 - (e.pulse || 0)) ** 3;
        sy = 0.94 + q * 0.22;
        sx = 1.04 - q * 0.2;
        rot = Math.cos(e.dirA || 0) * 0.3;
      }
    }
    if (e.kind === 'bee') {
      sx = Math.cos(e.ang ?? Math.PI / 2) < 0 ? -1 : 1;
      if (e.stage === 'aim') {
        // 🟡 the bee is about to dive: a yellow line shows where
        ctx.save();
        ctx.strokeStyle = `rgba(${WARN_RGB},${0.6 + 0.35 * Math.abs(Math.sin(t * 15))})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 10]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.ang) * 900, e.y + Math.sin(e.ang) * 900);
        ctx.stroke();
        ctx.restore();
        rot = Math.sin(t * 40) * 0.12;
      } else if (e.stage === 'dive') rot = (Math.atan2(e.vy, e.vx) - Math.PI / 2) * 0.4;
      else sy = 1 + Math.sin(t * 20) * 0.06;
    }
    // they pop in when they arrive, and squash when hit
    const pop = e.t < 0.3 ? Math.max(0.05, easeOutBack(Math.min(1, e.t / 0.3))) : 1;
    const size = def.size * (e.elite ? 1.3 : 1) * (e.small ? 0.5 : 1) * pop;
    if (e.flash > 0) {
      sx *= 1 + e.flash * 1.6;
      sy *= 1 - e.flash * 1.3;
    }
    if (e.elite) {
      // a golden elite: a spinning halo of light behind it
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hg = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, size * 0.9);
      hg.addColorStop(0, 'rgba(255,215,80,0.55)');
      hg.addColorStop(1, 'rgba(255,215,80,0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(e.x, e.y, size * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (e.kind === 'flake') {
      // ❄️ it doesn't hurt (no red outline): it only chills you; a soft icy glow instead
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hg = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, size * 0.75);
      hg.addColorStop(0, 'rgba(190,235,255,0.35)');
      hg.addColorStop(1, 'rgba(190,235,255,0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(e.x, e.y, size * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // 🔴 touching it hurts: a red outline, breathing
    emo(ctx, k, def.icon, e.x, e.y, size, { rot, sx, sy, ring: e.kind === 'flake' ? null : DANGER, ringA: 0.75 + 0.25 * Math.sin(t * 6 + e.id) });
    if (e.elite) emo(ctx, k, '👑', e.x, e.y - size * 0.55, size * 0.38, { rot: Math.sin(t * 4 + e.id) * 0.15 });
    if (e.minion) emo(ctx, k, '💦', e.x + size * 0.38 * sx, e.y - size * 0.3 + ((t * 40 + e.id * 7) % 18), 20, { alpha: 0.9 });
    if (e.flash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      emo(ctx, k, def.icon, e.x, e.y, size, { rot, sx, sy, alpha: Math.min(1, e.flash * 8) });
      ctx.restore();
    }
    if (e.frozen > 0) drawIce(ctx, k, e.x, e.y, size * 0.5 * Math.max(sx, sy), t, e.frozen);
    if (e.maxHp >= 8 && e.hp < e.maxHp) bar(ctx, e.x - 26, e.y - size / 2 - 10, 52, 6, e.hp / e.maxHp, e.elite ? '#ffd23f' : '#ff5a7a');
    ctx.restore();
  }

  // ---- the boss ----
  if (a.boss && a.boss.entering) {
    // the entrance: the lights go down and a spotlight follows it in
    const b = a.boss;
    const f = Math.min(1, b.t / 0.4) * (b.t > 1.8 ? Math.max(0, 1 - (b.t - 1.8) / 0.4) : 1);
    const sg = ctx.createRadialGradient(b.x, b.y, b.r * 0.8, b.x, b.y, b.r * 3);
    sg.addColorStop(0, 'rgba(255,240,200,0.12)');
    sg.addColorStop(0.4, 'rgba(0,0,0,0)');
    sg.addColorStop(1, `rgba(0,0,0,${0.6 * f})`);
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  }
  if (a.boss) drawBoss(ctx, k, a.boss, t);
  drawBeams(ctx, k, a, t);

  // ---- your weapons that live around you ----
  const gar = a.garlicRadius();
  if (gar) {
    ctx.save();
    const gg = ctx.createRadialGradient(p.x, p.y, gar * 0.4, p.x, p.y, gar);
    gg.addColorStop(0, 'rgba(190,255,150,0)');
    gg.addColorStop(0.8, 'rgba(190,255,150,0.13)');
    gg.addColorStop(1, 'rgba(190,255,150,0.32)');
    ctx.fillStyle = gg;
    ctx.beginPath();
    const pulse = a.garlicPulse || 0;
    ctx.arc(p.x, p.y, gar * (1 + Math.sin(t * 6) * 0.03 + pulse * 0.08), 0, Math.PI * 2);
    ctx.fill();
    if (pulse > 0) {
      ctx.strokeStyle = `rgba(200,255,150,${pulse * 0.7})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();
  }
  // the Rainbow Laser (and the Robo's Wave Cannon): columns of light straight up
  if (a.rainbowOn && a.alive && !a.docked && (a.phase === 'wave' || a.phase === 'boss')) {
    const lanes = a.evolved.rainbow ? [-22, 22] : [0];
    const half = a.evolved.rainbow ? 26 : 6 + a.weapons.rainbow * 3;
    for (const off of lanes) drawRainbow(ctx, p.x + off, p.y - 30, half, t);
  }
  // the Sniper Laser: its shots (a flash of light along the line), then a sight locking on (a dashed line and a
  // closing reticle, in cyan: yours, never the danger colours)
  for (const z of a.snipes || []) {
    const f = z.life / z.max;
    const col = z.noon ? '200,175,255' : z.evo ? '255,122,217' : '94,230,255';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.shadowColor = `rgb(${col})`;
    ctx.shadowBlur = 26;
    ctx.strokeStyle = `rgba(${col},${0.6 * f})`;
    ctx.lineWidth = (z.half * 2 + 12) * (0.5 + 0.5 * f);
    ctx.beginPath();
    ctx.moveTo(z.x0, z.y0);
    ctx.lineTo(z.x1, z.y1);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = `rgba(255,255,255,${f})`;
    ctx.lineWidth = 2 + z.half * 0.7 * f;
    ctx.stroke();
    if (f > 0.6) {
      // the muzzle flash
      ctx.fillStyle = `rgba(255,255,255,${(f - 0.6) * 2.5})`;
      ctx.beginPath();
      ctx.arc(z.x0, z.y0, 10 + z.half * 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  if (a.snipe && a.alive) {
    const sn = a.snipe;
    const f = Math.min(1, sn.t / sn.dur);
    const col = a.evolved.scope ? '255,122,217' : '94,230,255';
    ctx.save();
    for (const m of sn.marks) {
      ctx.strokeStyle = `rgba(${col},${0.45 + 0.5 * f})`;
      ctx.lineWidth = 3;
      ctx.shadowColor = `rgb(${col})`;
      ctx.shadowBlur = 8;
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -t * 140;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 30);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const rr = 58 - 34 * f;
      ctx.lineWidth = 4;
      ctx.strokeStyle = f > 0.85 && Math.floor(t * 30) % 2 ? '#ffffff' : `rgb(${col})`;
      ctx.shadowColor = `rgb(${col})`;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(m.x, m.y, rr, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const ang = i * (Math.PI / 2) + f * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(m.x + Math.cos(ang) * (rr - 9), m.y + Math.sin(ang) * (rr - 9));
        ctx.lineTo(m.x + Math.cos(ang) * (rr + 11), m.y + Math.sin(ang) * (rr + 11));
        ctx.stroke();
      }
      ctx.fillStyle = ctx.strokeStyle; // (and a dot in the middle)
      ctx.beginPath();
      ctx.arc(m.x, m.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }
  // the Cowboy's High Noon: six white sights snap onto their targets, each with its number, then go off in turn
  if (a.noon && a.alive) {
    const nn = a.noon;
    const f = Math.min(1, nn.t / R.NOON.aim);
    ctx.save();
    nn.marks.forEach((m, i) => {
      if (m.fired) return;
      ctx.strokeStyle = `rgba(200,175,255,${0.35 + 0.5 * f})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.lineDashOffset = -t * 120;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 30);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const rr = 56 - 32 * f;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = 'rgb(200,175,255)';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(m.x, m.y, rr, 0, Math.PI * 2);
      ctx.stroke();
      for (let j = 0; j < 4; j++) {
        const ang = j * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(m.x + Math.cos(ang) * (rr - 8), m.y + Math.sin(ang) * (rr - 8));
        ctx.lineTo(m.x + Math.cos(ang) * (rr + 10), m.y + Math.sin(ang) * (rr + 10));
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      text(ctx, String(i + 1), m.x + rr + 10, m.y - rr - 4, 22);
    });
    ctx.restore();
  }
  // the Moon Cannon charging: the moon in front of you fills in 🌒 🌓 🌔 🌕 (the Sun Cannon's sun grows), with light
  // gathering round it and sparks being pulled in
  if (a.weapons.moon && a.alive && !a.docked && a.moonF > 0.02 && (a.phase === 'wave' || a.phase === 'boss')) {
    const f = a.moonF;
    const evo = a.evolved.moon;
    const ch = evo ? '🌞' : f < 0.33 ? '🌒' : f < 0.66 ? '🌓' : f < 0.94 ? '🌔' : '🌕';
    const mx = p.x;
    const my = p.y - 84 - f * 6; // (clear of your face and hat; the shot leaves from here)
    const size = 22 + f * (evo ? 50 : 32);
    const col = evo ? '255,186,90' : '186,214,255';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(mx, my, 0, mx, my, size * 1.4);
    g.addColorStop(0, `rgba(${col},${0.55 * f})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mx, my, size * 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(${col},${0.9 * f})`;
    for (let i = 0; i < 7; i++) {
      const ang = i * 0.9 + t * 3;
      const d = (1 - ((t * 2.4 + i / 7) % 1)) * 52 + size * 0.4;
      ctx.beginPath();
      ctx.arc(mx + Math.cos(ang) * d, my + Math.sin(ang) * d, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // a ring round it fills up with the charge (it flashes white when full)
    const rr = size * 0.62 + 8;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = `rgba(${col},0.22)`;
    ctx.beginPath();
    ctx.arc(mx, my, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = f > 0.94 && Math.sin(t * 40) > 0 ? '#ffffff' : `rgba(${col},0.95)`;
    ctx.beginPath();
    ctx.arc(mx, my, rr, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const shiver = f > 0.9 ? (Math.random() - 0.5) * 4 : 0;
    emo(ctx, k, ch, mx + shiver, my, size, { rot: evo ? t * 2 : 0 });
  }
  if (a.hero === 'robo' && a.specialFx > 0) {
    const f = Math.min(1, a.specialFx / 0.3);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(p.x - 80, 0, p.x + 80, 0);
    g.addColorStop(0, 'rgba(90,200,255,0)');
    g.addColorStop(0.3, `rgba(90,200,255,${0.5 * f})`);
    g.addColorStop(0.5, `rgba(240,250,255,${0.95 * f})`);
    g.addColorStop(0.7, `rgba(90,200,255,${0.5 * f})`);
    g.addColorStop(1, 'rgba(90,200,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(p.x - 80 - Math.sin(t * 60) * 4, 0, 160, p.y - 20);
    ctx.restore();
  }
  // the Wingmen, trailing behind you
  for (const o of a.wingmen()) {
    ctx.save();
    ctx.shadowColor = '#7fe0ff';
    ctx.shadowBlur = 12;
    emo(ctx, k, a.evolved.wingmen ? '✈️' : '🛩️', o.x, o.y, a.evolved.wingmen ? 34 : 28, { rot: -0.75 });
    ctx.restore();
  }
  for (const o of a.orbiters()) {
    ctx.save();
    ctx.shadowColor = '#ffd23f';
    ctx.shadowBlur = 14;
    emo(ctx, k, '🪐', o.x, o.y, 30, { rot: t * 4 });
    ctx.restore();
  }

  // ---- bullets ----
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (a.effects.unicorn) {
    // (a Rainbow Rush: every shot glows a colour of the rainbow)
    for (const s of a.shots) {
      ctx.fillStyle = `hsla(${(t * 540 + s.x * 2 + s.y) % 360},100%,62%,0.6)`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const s of a.shots) {
    if (s.kind === 'mega') {
      // the Mega Grin: hot pink lasers with long fading tails
      const tg = ctx.createLinearGradient(0, s.y - 20, 0, s.y + 90);
      tg.addColorStop(0, 'rgba(255,120,220,0.55)');
      tg.addColorStop(1, 'rgba(255,120,220,0)');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.roundRect(s.x - 5, s.y - 20, 10, 110, 5);
      ctx.fill();
      ctx.fillStyle = '#fff0fb';
      ctx.beginPath();
      ctx.roundRect(s.x - 2, s.y - 16, 4, 34, 2);
      ctx.fill();
    } else if (s.kind === 'beam') {
      // (a beam fanning out sideways, as Classic's gun does, leans the way it flies)
      const tilt = s.vx ? Math.atan2(s.vx, -s.vy) : 0;
      if (tilt) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(tilt);
        ctx.translate(-s.x, -s.y);
      }
      const tg = ctx.createLinearGradient(0, s.y, 0, s.y + 70);
      tg.addColorStop(0, 'rgba(255,220,100,0.35)');
      tg.addColorStop(1, 'rgba(255,220,100,0)');
      ctx.fillStyle = tg;
      ctx.fillRect(s.x - 3, s.y, 6, 70);
      ctx.fillStyle = 'rgba(255,230,120,0.35)';
      ctx.fillRect(s.x - 5, s.y - 14, 10, 28);
      ctx.fillStyle = '#fff6c8';
      ctx.fillRect(s.x - 2, s.y - 11, 4, 22);
      if (tilt) ctx.restore();
    } else if (s.kind === 'pellet') {
      // (the Blaster) short bright streaks
      ctx.strokeStyle = 'rgba(160,236,255,0.85)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (s.kind === 'corn') {
      // (the Popcorn Gatling) a faint streak behind each kernel
      ctx.strokeStyle = 'rgba(255,240,200,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.025, s.y - s.vy * 0.025);
      ctx.stroke();
    } else if (s.kind === 'moon') {
      // (the Moon Cannon) a broad tail of light
      const evo = s.evo;
      const tg = ctx.createLinearGradient(0, s.y, 0, s.y + 150);
      tg.addColorStop(0, evo ? 'rgba(255,170,80,0.6)' : 'rgba(170,205,255,0.55)');
      tg.addColorStop(1, 'rgba(170,205,255,0)');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(s.x - s.r * 0.9, s.y);
      ctx.lineTo(s.x + s.r * 0.9, s.y);
      ctx.lineTo(s.x + s.r * 0.3, s.y + 150);
      ctx.lineTo(s.x - s.r * 0.3, s.y + 150);
      ctx.fill();
      const gl = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 2);
      gl.addColorStop(0, evo ? 'rgba(255,200,120,0.6)' : 'rgba(200,225,255,0.55)');
      gl.addColorStop(1, 'rgba(200,225,255,0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 2, 0, Math.PI * 2);
      ctx.fill();
      if (a.syn && a.syn.eclipse) {
        // (Eclipse) a ring of violet light round it, with motes being drawn in
        const er = s.r + R.ECLIPSE_REACH;
        ctx.strokeStyle = 'rgba(160,110,255,0.8)';
        ctx.lineWidth = 4;
        ctx.setLineDash([18, 12]);
        ctx.lineDashOffset = -t * 60; // (the dashes wind inwards round it)
        ctx.beginPath();
        ctx.arc(s.x, s.y, er, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(195,160,255,0.95)';
        for (let i = 0; i < 14; i++) {
          const ang = i * 0.449 + t * 2;
          const f = (t * 1.8 + i / 14) % 1;
          const d = s.r + (1 - f) * R.ECLIPSE_REACH;
          ctx.beginPath();
          ctx.arc(s.x + Math.cos(ang) * d, s.y + Math.sin(ang) * d, 2 + f * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (s.kind === 'option') {
      ctx.fillStyle = 'rgba(120,220,255,0.4)';
      ctx.fillRect(s.x - 3, s.y - 10, 6, 22);
      ctx.fillStyle = '#e8fbff';
      ctx.fillRect(s.x - 1, s.y - 8, 2, 16);
    } else if (s.kind === 'spark') {
      ctx.fillStyle = 'rgba(255,220,120,0.9)';
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (s.kind === 'arrow') {
      ctx.strokeStyle = '#c8ffb4';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02);
      ctx.stroke();
    }
  }
  ctx.restore();
  for (const s of a.shots) {
    if (s.kind === 'star') {
      for (let i = 1; i <= 3; i++) emo(ctx, k, '✨', s.x - s.vx * 0.018 * i, s.y - s.vy * 0.018 * i, 16 - i * 3, { alpha: 0.5 - i * 0.12 });
      emo(ctx, k, '🌟', s.x, s.y, 20, { rot: t * 10 });
    }
    else if (s.kind === 'heart') emo(ctx, k, a.evolved?.hearts ? '💞' : '💘', s.x, s.y, a.evolved?.hearts ? 34 : 26, { rot: Math.atan2(s.vy, s.vx) + Math.PI / 2 });
    else if (s.kind === 'bat') emo(ctx, k, '🦇', s.x, s.y, 34, { sx: s.vx < 0 ? -1 : 1, sy: 1 + Math.sin(t * 30 + s.x) * 0.15 });
    else if (s.kind === 'moon') emo(ctx, k, s.giant ? '🌝' : s.evo ? '🌞' : '🌕', s.x, s.y, s.r * 2.3, { rot: s.giant ? Math.sin(t * 3) * 0.12 : t * (s.evo ? 3 : 1.5) });
    else if (s.kind === 'spike') {
      // 🦔 a Hedgehog spine
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      ctx.fillStyle = '#f6e7c8';
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-8, -4);
      ctx.lineTo(-8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#8a5a3a';
      ctx.fillRect(-11, -3, 5, 6);
      ctx.restore();
    }
    else if (s.kind === 'parry') {
      // 💗 a parried bullet on its way back, trailing pink
      for (let i = 1; i <= 4; i++) emo(ctx, k, '💗', s.x - s.vx * 0.012 * i, s.y - s.vy * 0.012 * i, 30 - i * 5, { alpha: 0.5 - i * 0.1 });
      emo(ctx, k, '💗', s.x, s.y, 36, { rot: t * 12 });
    }
    else if (s.kind === 'corn' || s.kind === 'bit') {
      // a puff of popcorn (a bit of one once it has popped)
      const q = s.kind === 'bit' ? 0.8 : 1.4;
      ctx.fillStyle = a.syn && a.syn.caramel ? '#f6cf8a' : '#fffaf0'; // (Caramel Corn: coated gold)
      for (const [ox, oy, rr] of [[-3, 0, 4], [3, -1, 4], [0, -4, 4], [0, 2, 3.5]]) {
        ctx.beginPath();
        ctx.arc(s.x + ox * q, s.y + oy * q, rr * q, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = a.syn && a.syn.caramel ? '#c8873a' : '#ffd86b';
      ctx.beginPath();
      ctx.arc(s.x, s.y + q, 2.2 * q, 0, Math.PI * 2);
      ctx.fill();
    }
    else if (s.kind === 'rocket') {
      // a firecracker on its way up, puffing smoke
      for (let i = 1; i <= 4; i++) {
        ctx.fillStyle = `rgba(200,190,210,${0.32 - i * 0.07})`;
        ctx.beginPath();
        ctx.arc(s.x - s.vx * 0.012 * i + Math.sin(t * 20 + i) * 2, s.y - s.vy * 0.012 * i, 4 + i * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      emo(ctx, k, '🧨', s.x, s.y, 30, { rot: Math.atan2(s.vy, s.vx) + Math.PI / 2 - 0.78 });
    }
  }
  // lightning
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const z of a.zaps) {
    ctx.strokeStyle = `rgba(160,220,255,${Math.min(1, z.life * 5)})`;
    ctx.lineWidth = 3;
    ctx.shadowColor = '#7fd8ff';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    z.pts.forEach((q, i) => {
      if (!i) return ctx.moveTo(q.x, q.y);
      const prev = z.pts[i - 1];
      for (let j = 1; j <= 4; j++) {
        const f = j / 4;
        ctx.lineTo(prev.x + (q.x - prev.x) * f + (j < 4 ? (Math.random() - 0.5) * 18 : 0), prev.y + (q.y - prev.y) * f + (j < 4 ? (Math.random() - 0.5) * 18 : 0));
      }
    });
    ctx.stroke();
  }
  ctx.restore();
  // enemy fire: hot glowing orbs (or a thrown pie, balloon, ball of yarn...). 🔴 Every one wears the red outline;
  // its own colour (frost blue, splitting orange...) is inside
  for (const f of a.foes) {
    if (f.lob) {
      drawLob(ctx, f, t);
      continue;
    }
    if (f.pink) {
      drawPink(ctx, k, a, f, t);
      continue;
    }
    if (f.shard) {
      // an icy shard from a splat, point first (🔴 outlined)
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(Math.atan2(f.vy, f.vx));
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(0, -5);
      ctx.lineTo(-9, 0);
      ctx.lineTo(0, 5);
      ctx.closePath();
      ctx.fillStyle = '#dff6ff';
      ctx.strokeStyle = DANGER;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fill();
      ctx.restore();
      continue;
    }
    if (f.roll) {
      // an avalanche's snowball, rolling and growing (🔴 outlined)
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.fillStyle = 'rgba(0,20,60,0.25)';
      ctx.beginPath();
      ctx.ellipse(0, f.r * 0.9, f.r * 0.9, f.r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(f.y / Math.max(8, f.r));
      const g = ctx.createRadialGradient(-f.r * 0.35, -f.r * 0.35, 1, 0, 0, f.r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#bcd8f0');
      ctx.fillStyle = g;
      ctx.strokeStyle = `rgba(${DANGER_RGB},${0.8 + 0.2 * Math.sin(t * 8)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, f.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(150,185,220,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, f.r * 0.55, 0.3, 1.9);
      ctx.stroke();
      ctx.restore();
      continue;
    }
    // (Nightmare) 🟡 a bloom bullet that has stopped flashes yellow: it is about to fire at you
    const bl = f.bloom;
    if (bl && !bl.fired && bl.t >= bl.stop * 0.6) {
      ctx.save();
      ctx.strokeStyle = Math.floor(t * 16) % 2 ? `rgba(${WARN_RGB},0.95)` : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (f.frozen > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(190,240,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (f.bubble) {
      // a rising bubble (it hurts: 🔴 the red outline)
      const r = f.r + 2;
      ctx.save();
      ctx.fillStyle = 'rgba(160,230,255,0.22)';
      ctx.strokeStyle = `rgba(${DANGER_RGB},${0.75 + 0.25 * Math.sin(t * 8 + f.wob)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(230,250,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r * 0.65, Math.PI * 1.1, Math.PI * 1.5);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(f.x - r * 0.4, f.y - r * 0.45, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }
    if (f.spine) {
      // a puffer's spine, point first (🔴 outlined)
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(Math.atan2(f.vy, f.vx));
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-9, -5.5);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-9, 5.5);
      ctx.closePath();
      ctx.fillStyle = '#ffe7a8';
      ctx.strokeStyle = DANGER;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fill();
      ctx.restore();
      continue;
    }
    if (f.icon) {
      if (f.frost || f.split) {
        ctx.strokeStyle = f.frost ? 'rgba(127,216,255,0.8)' : 'rgba(255,159,28,0.8)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r + 11, 0, Math.PI * 2);
        ctx.stroke();
      }
      emo(ctx, k, f.icon, f.x, f.y, 30, { rot: t * 5, ring: DANGER, ringA: 0.85 + 0.15 * Math.sin(t * 8) });
      continue;
    }
    const rgb = f.frost ? '127,216,255' : f.split ? '255,159,28' : f.revenge ? '255,64,64' : '255,79,142';
    const tail = ctx.createLinearGradient(f.x, f.y, f.x - f.vx * 0.06, f.y - f.vy * 0.06);
    tail.addColorStop(0, `rgba(${rgb},0.55)`);
    tail.addColorStop(1, `rgba(${rgb},0)`);
    ctx.strokeStyle = tail;
    ctx.lineWidth = f.r * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.lineTo(f.x - f.vx * 0.06, f.y - f.vy * 0.06);
    ctx.stroke();
    const o = orbSprite(f.r, rgb, k);
    const ow = o.width / o.s;
    ctx.drawImage(o, f.x - ow / 2, f.y - ow / 2, ow, ow);
  }

  // ---- ☃️🛷 friendly snowballs and presents, and the sleigh ----
  for (const L of a.lobs || []) drawFriendlyLob(ctx, k, L, t);
  if (a.sleigh) drawSleigh(ctx, k, a.sleigh, t);

  // ---- you ----
  const onCards = a.phase === 'break' && a.cards;
  if (a.alive && !onCards) drawPlayer(ctx, k, a, t);
  if (a.alive && !onCards && a.relics && a.relics.buddy) {
    // ☃️ the Snow Buddy, riding along beside you
    const at = a.buddySpot();
    const throwing = (a.buddyT ?? 1) > R.BUDDY.every - 0.2;
    emo(ctx, k, '☃️', at.x, at.y + Math.sin(t * 5) * 3, 34, { rot: throwing ? -0.3 : Math.sin(t * 3) * 0.08 });
  }
  if (a.alive && a.effects && a.effects.chill && !(a.relics && a.relics.skates)) {
    // ❄️ chilled: frost round you, and a snowflake circling
    const p = a.player;
    ctx.save();
    ctx.strokeStyle = `rgba(190,235,255,${0.35 + 0.25 * Math.sin(t * 10)})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    emo(ctx, k, '❄️', p.x + Math.cos(t * 4) * 34, p.y + Math.sin(t * 4) * 34, 18);
  }

  // ---- ⚡ the timing game's beat rings ----
  if (a.beats && a.beats.length && a.alive) drawBeats(ctx, a, t);

  // ---- the renderer's particles and texts ----
  fx.draw(ctx, k, 'arena');

  // ---- Time Warp ----
  if (a.warpT > 0) {
    const f = Math.min(1, a.warpT);
    ctx.fillStyle = `rgba(60,130,255,${0.14 * f})`;
    ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    emo(ctx, k, '🌀', FIELD.w / 2, FIELD.h / 2, 420, { rot: -t * 0.6, alpha: 0.08 * f });
  }

  // ---- fog (somebody sent you some) ----
  if (a.effects.fog) {
    const fg = ctx.createRadialGradient(p.x, p.y, 70, p.x, p.y, 230);
    fg.addColorStop(0, 'rgba(30,20,40,0)');
    fg.addColorStop(1, 'rgba(30,20,40,0.97)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  }
  if (a.effects.mirror) {
    ctx.fillStyle = `rgba(120,80,255,${0.08 + Math.sin(t * 6) * 0.04})`;
    ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  }

  // ---- the shop strip (Classic: scanlines over the field, and an arcade status bar instead) ----
  if (a.classic) {
    drawScanlines(ctx, t, a.nightmare);
    drawClassicBar(ctx, k, a, t);
  } else drawDock(ctx, k, a, t, hold);

  // ---- the upgrade cards (the break) ----
  if (onCards) {
    drawCards(ctx, k, a, t);
    if (a.alive) drawPlayer(ctx, k, a, t);
  } else if (a.cards && a.alive) drawQuickCards(ctx, k, a, t);

  ctx.restore();
  // the frame (🖥️ Big Screen has none: the field is the screen)
  ctx.save();
  rrect(ctx, 0, 0, FIELD.w, AREA.h, 26);
  ctx.lineWidth = 4;
  if (a.wide) ctx.globalAlpha = 0;
  ctx.strokeStyle = a.effects.mirror ? '#a77dff' : a.boss ? 'rgba(255,90,140,0.8)' : a.nightmare ? 'rgba(255,60,90,0.7)' : a.classic ? 'rgba(125,255,176,0.6)' : 'rgba(140,200,255,0.55)';
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.restore();

  // warnings that something is coming in
  if (warn) drawWarning(ctx, k, warn, t);
}

function shadow(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.95, r * 0.75, r * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
}

function bar(ctx, x, y, w, h, f, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  rrect(ctx, x - 1, y - 1, w + 2, h + 2, h);
  ctx.fill();
  ctx.fillStyle = color;
  rrect(ctx, x, y, Math.max(0, w * f), h, h);
  ctx.fill();
}

// a boss's treasure chest: a pillar of light in the colour of its rarity, turning rays, rising sparkles
function drawChest(ctx, k, q, t) {
  const rar = R.RARITY[q.rarity] || R.RARITY.common;
  const col = rar.color;
  const born = Math.min(1, q.t * 2.5);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pg = ctx.createLinearGradient(0, q.y - 300, 0, q.y + 20);
  pg.addColorStop(0, hexA(col, 0));
  pg.addColorStop(1, hexA(col, 0.42 * born));
  ctx.fillStyle = pg;
  const pw = 50 + Math.sin(t * 4) * 8;
  ctx.fillRect(q.x - pw / 2, q.y - 300, pw, 320);
  const gg = ctx.createRadialGradient(q.x, q.y + 10, 0, q.x, q.y + 10, 100);
  gg.addColorStop(0, hexA(col, 0.55 * born));
  gg.addColorStop(1, hexA(col, 0));
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.arc(q.x, q.y + 10, 100, 0, Math.PI * 2);
  ctx.fill();
  if (q.rarity !== 'common') {
    ctx.translate(q.x, q.y);
    ctx.rotate(t * 0.7);
    ctx.fillStyle = hexA(col, (q.rarity === 'legendary' ? 0.24 : 0.15) * born);
    for (let i = 0; i < 10; i++) {
      ctx.rotate((Math.PI * 2) / 10);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-14, -140);
      ctx.lineTo(14, -140);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 34;
  emo(ctx, k, '🧰', q.x, q.y + Math.sin(t * 3) * 6, 66 * (0.3 + 0.7 * born), { rot: Math.sin(t * 9) * 0.07 });
  ctx.restore();
  for (let i = 0; i < 6; i++) {
    const ph = (t * 0.6 + i / 6) % 1;
    emo(ctx, k, '✨', q.x + Math.sin(i * 2.3 + t * 1.5) * 38, q.y + 10 - ph * 140, 16, { alpha: (1 - ph) * born });
  }
  text(ctx, rar.name, q.x, q.y + 52, 17, { color: col });
}

// a shrine in the middle of a wave: hover over it with the coins to pray (a ring fills up)
function drawShrine(ctx, k, q, t, a, fade) {
  const born = Math.min(1, q.t * 3);
  const can = a.coins >= q.cost;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 120);
  gg.addColorStop(0, `rgba(255,110,80,${0.4 * born})`);
  gg.addColorStop(1, 'rgba(255,110,80,0)');
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.arc(q.x, q.y, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    const ang = t * 1.3 + (i / 3) * Math.PI * 2;
    emo(ctx, k, '🏮', q.x + Math.cos(ang) * 62, q.y - 8 + Math.sin(ang) * 22, 22, { alpha: born * fade });
  }
  emo(ctx, k, '⛩️', q.x, q.y + Math.sin(t * 2) * 3, 80 * (0.4 + 0.6 * born), { alpha: fade });
  panel(ctx, q.x - 46, q.y + 42, 92, 32, { r: 12, fill: 'rgba(20,10,40,0.88)', line: can ? 'rgba(255,225,77,0.85)' : 'rgba(255,120,120,0.6)' });
  text(ctx, `🪙 ${q.cost}`, q.x, q.y + 59, 21, { color: can ? '#ffe14d' : '#ff8a8a' });
  if (q.hold > 0) {
    ctx.save();
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 7;
    ctx.shadowColor = '#ffe14d';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(q.x, q.y, 58, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, q.hold / 0.8));
    ctx.stroke();
    ctx.restore();
  }
}

// A loot box 📦 zipping past: a magic shimmer (cyan to violet: never the danger colours), turning rays of light and
// sparkles round it, blinking when it is about to get away
function drawLootBox(ctx, k, q, t) {
  const hue = 195 + 75 * (0.5 + 0.5 * Math.sin(t * 5 + q.id));
  const lf = q.life - q.t < 1.5 ? 0.35 + 0.65 * Math.abs(Math.sin(t * 14)) : 1;
  ctx.save();
  ctx.globalAlpha = lf;
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(q.x, q.y);
  ctx.rotate(t * 1.5);
  ctx.fillStyle = `hsla(${hue},100%,72%,0.18)`;
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(0, -84);
    ctx.lineTo(8, 0);
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = lf;
  ctx.shadowColor = `hsl(${hue},100%,70%)`;
  ctx.shadowBlur = 28;
  emo(ctx, k, '📦', q.x, q.y, 58 * (1 + Math.sin(t * 9) * 0.06), { rot: Math.sin(t * 7 + q.id) * 0.2 });
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    const a0 = t * 4 + (i * Math.PI * 2) / 3;
    emo(ctx, k, '✨', q.x + Math.cos(a0) * 46, q.y + Math.sin(a0) * 38, 18 + Math.sin(t * 9 + i) * 4, { alpha: lf });
  }
}

function drawBomb(ctx, k, e, t) {
  if (e.stage === 'fuse') {
    // 🟡 still fizzing, so harmless (shoot it!), but the yellow zone shows how far its blast will reach, filling in
    // as the fuse burns down
    const pulse = 1 + Math.sin(e.t * (6 + e.t * 10)) * 0.08;
    const burnt = Math.max(0, Math.min(1, 1 - e.timer / 2.4));
    shadow(ctx, e.x, e.y, 30);
    ctx.save();
    ctx.fillStyle = `rgba(${WARN_RGB},${0.04 + 0.12 * burnt})`;
    ctx.beginPath();
    ctx.arc(e.x, e.y, 82, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(${WARN_RGB},${0.3 + 0.55 * burnt})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -t * 40;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = `rgba(${WARN_RGB},${0.6 + 0.3 * Math.sin(e.t * 12)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(e.x, e.y, 48, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * burnt);
    ctx.stroke();
    ctx.restore();
    emo(ctx, k, '💣', e.x, e.y, 62 * pulse);
    if (e.flash > 0) emo(ctx, k, '💣', e.x, e.y, 62 * pulse, { alpha: 0.6 });
  } else if (e.stage === 'boom') {
    // 🔴 the blast hurts as far as its red ring, while it lasts
    const f = 1 - e.timer / 0.9;
    ctx.save();
    ctx.fillStyle = `rgba(${DANGER_RGB},${0.14 * (1 - f)})`;
    ctx.strokeStyle = `rgba(${DANGER_RGB},${0.95 - 0.45 * f})`;
    ctx.shadowColor = DANGER;
    ctx.shadowBlur = 16;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(e.x, e.y, 82, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    emo(ctx, k, '💥', e.x, e.y, 90 + 80 * Math.sin(Math.min(f * 3, 1) * (Math.PI / 2)));
  } else {
    // 🔴 and the fire it leaves
    const f = Math.sin(t * 14 + e.x) * 0.06;
    emo(ctx, k, '🔥', e.x, e.y, 80, { rot: f, sx: 1 - f, sy: 1 + f, alpha: Math.min(1, e.timer * 2), ring: DANGER, ringA: 0.75 + 0.25 * Math.sin(t * 6 + e.id) });
  }
}

function drawBoss(ctx, k, b, t) {
  const def = b.def;
  const mods = b.mods || {};
  const size = def.size * (b.scale || 1) * (1 + Math.sin(Math.min(1, b.pop || 0) * Math.PI) * 0.28); // (Giant / Tiny; it swells when enraged)
  const wob = Math.sin(t * (b.enraged ? 14 : 6)) * 0.06;
  const col = mods.frost ? '#9be7ff' : def.color || '#ff7ad9';
  // a Shadow boss fades in and out of sight
  const seen = mods.shadow ? 0.22 + 0.78 * Math.abs(Math.sin(b.t * 1.4)) : 1;
  ctx.save();
  ctx.globalAlpha = seen;
  // its aura: slow rays of its own colour (spikier and red-hot when enraged)
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(t * (b.enraged ? 1.2 : 0.4) * (mods.swift ? 2 : 1));
  ctx.globalCompositeOperation = 'lighter';
  const rays = mods.spinner ? 16 : 12;
  const R0 = size * 0.42;
  const R1 = size * (b.enraged ? 1.05 + Math.sin(t * 10) * 0.08 : 0.85);
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    ctx.fillStyle = hexA(b.enraged && i % 2 ? '#ff3030' : col, 0.13);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0 - 0.08) * R0, Math.sin(a0 - 0.08) * R0);
    ctx.lineTo(Math.cos(a0) * R1, Math.sin(a0) * R1);
    ctx.lineTo(Math.cos(a0 + 0.08) * R0, Math.sin(a0 + 0.08) * R0);
    ctx.fill();
  }
  const halo = ctx.createRadialGradient(0, 0, R0 * 0.5, 0, 0, R1);
  halo.addColorStop(0, hexA(col, 0.25));
  halo.addColorStop(1, hexA(col, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, R1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (mods.magnetic) {
    // rings pulling in towards it
    ctx.save();
    ctx.strokeStyle = 'rgba(160,200,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const f = 1 - ((t * 0.6 + i / 3) % 1);
      ctx.beginPath();
      ctx.arc(b.x, b.y, size * 0.5 + f * size * 1.6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.shadowColor = b.enraged ? '#ff3030' : col;
  ctx.shadowBlur = 40;
  shadow(ctx, b.x, b.y, b.r * 1.1);
  // (the Aubergine faces the way it is going, and turns round smoothly: a sliver at the middle of the turn, never a jump)
  const face = def.move === 'dash' || b.id === 'shark' ? (b.face ?? 1) : 1;
  // (🦈 is drawn facing left, so it is flipped to face right)
  const flip = (face < 0 ? -1 : 1) * Math.max(0.12, Math.abs(face)) * (b.id === 'shark' ? -1 : 1);
  // (Nightmare) winding up a dash: it shakes, and an arrow shows which way it is about to go
  const windUp = b.dash && b.dash.go > b.t ? 1 - (b.dash.go - b.t) / R.NIGHTMARE.dashTell : 0;
  const shake = b.enraged || windUp ? (Math.random() - 0.5) * (4 + windUp * 8) : 0;
  // (🔴 bumping into it hurts: the red outline, over its own colour's glow)
  emo(ctx, k, def.icon, b.x + shake, b.y, size, { rot: wob, sx: flip * (1 + wob), sy: 1 - wob, ring: DANGER, ringA: 0.8 + 0.2 * Math.sin(t * 5) });
  ctx.restore();
  if (b.frozen > 0) drawIce(ctx, k, b.x, b.y, size * 0.5, t, b.frozen);
  if (windUp) drawDashArrow(ctx, b, size, windUp, t);
  if (def.hat) emo(ctx, k, def.hat, b.x, b.y - size * 0.52, size * 0.42, { rot: wob * 2 });
  if (def.sweat) {
    // sweat drops fly off it (faster when it is in its sweaty mode)
    const n = b.enraged ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const f = (t * (b.enraged ? 1.6 : 1) + i / n) % 1;
      const side = i % 2 ? 1 : -1;
      const a0 = -Math.PI / 2 + side * (0.5 + (i % 3) * 0.35);
      const dist = size * (0.35 + f * 0.55);
      emo(ctx, k, '💦', b.x + Math.cos(a0) * dist, b.y + Math.sin(a0) * dist + f * f * 60, 30 * (1 - f * 0.4), { alpha: 1 - f, rot: side * 0.4 });
    }
  }
  if (mods.regen && b.hp < b.maxHp && b.t - b.lastHit > 2) {
    // healing: green pluses float up off it
    for (let i = 0; i < 4; i++) {
      const f = (t * 0.8 + i / 4) % 1;
      text(ctx, '+', b.x + Math.sin(i * 2.1) * size * 0.4, b.y - f * size * 0.7, 28, { color: `rgba(125,255,140,${1 - f})`, stroke: false });
    }
  }
  if (mods.frost) {
    // frost glitters around it
    for (let i = 0; i < 6; i++) {
      const a0 = t * 0.7 + (i / 6) * Math.PI * 2;
      emo(ctx, k, '❄️', b.x + Math.cos(a0) * size * 0.62, b.y + Math.sin(a0) * size * 0.62, 20, { alpha: 0.7, rot: t });
    }
  }
  if (b.shieldT > 0) {
    // a Shielded boss's bubble
    ctx.save();
    const pulse = 1 + Math.sin(t * 12) * 0.03;
    const g = ctx.createRadialGradient(b.x - size * 0.2, b.y - size * 0.25, size * 0.1, b.x, b.y, size * 0.7 * pulse);
    g.addColorStop(0, 'rgba(255,255,255,0.35)');
    g.addColorStop(0.7, 'rgba(120,220,255,0.15)');
    g.addColorStop(1, 'rgba(120,220,255,0.45)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, size * 0.7 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,240,255,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
  if (b.flash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    emo(ctx, k, def.icon, b.x, b.y, size, { rot: wob, sx: flip, alpha: Math.min(1, b.flash * 9) });
    ctx.restore();
  }
  // (Nightmare) 🟡 winding up a big attack: it glows, and a yellow ring closes in on it until it fires
  for (const w of b.tells || []) {
    const f = Math.max(0, Math.min(1, 1 - w.t / w.max));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    emo(ctx, k, def.icon, b.x, b.y, size, { rot: wob, sx: flip, alpha: 0.25 + f * 0.45 });
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = f > 0.7 ? '#ffffff' : WARN;
    ctx.shadowColor = WARN;
    ctx.shadowBlur = 16;
    ctx.lineWidth = 3 + f * 5;
    ctx.globalAlpha = 0.5 + f * 0.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y, size * (1.05 - f * 0.5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (w.icon) emo(ctx, k, w.icon, b.x, b.y - size * 0.62, 30 + f * 12, { alpha: 0.6 + f * 0.4 });
  }
  ctx.restore();
}

// (Nightmare) 🟡 the Aubergine's dash, shown before it goes: a yellow arrow, brighter the closer it is to setting off
function drawDashArrow(ctx, b, size, f, t) {
  const len = size * 0.9 + 70 + f * 50;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.dash.ang);
  ctx.globalAlpha = 0.45 + f * 0.55;
  ctx.strokeStyle = Math.floor(t * 14) % 2 ? '#ffffff' : WARN;
  ctx.fillStyle = ctx.strokeStyle;
  ctx.shadowColor = WARN;
  ctx.shadowBlur = 18;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.moveTo(size * 0.45, 0);
  ctx.lineTo(len, 0);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(len + 30, 0);
  ctx.lineTo(len - 4, -22);
  ctx.lineTo(len - 4, 22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// '#rrggbb' -> 'rgba(r,g,b,a)'
function hexA(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

// Boss lasers (🟡 a yellow aim line first, then 🔴 the red beam) and Galaga tractor beams
function drawBeams(ctx, k, a, t) {
  for (const bm of a.beams || []) {
    const live = bm.t >= bm.warn;
    if (bm.kind === 'laser') {
      const x1 = bm.x0 + Math.cos(bm.ang) * 1500;
      const y1 = bm.y0 + Math.sin(bm.ang) * 1500;
      const line = (w) => {
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(bm.x0, bm.y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      };
      ctx.save();
      if (!live) {
        const f = bm.t / bm.warn;
        ctx.strokeStyle = `rgba(${WARN_RGB},${0.35 + 0.6 * f * (0.6 + 0.4 * Math.sin(t * 40))})`;
        ctx.setLineDash([16, 10]);
        ctx.lineDashOffset = -t * 220;
        line(2 + f * 3);
        ctx.setLineDash([]);
        // the charge glowing at the eye
        const g = ctx.createRadialGradient(bm.x0, bm.y0, 0, bm.x0, bm.y0, 12 + f * 34);
        g.addColorStop(0, `rgba(255,255,220,${0.9 * f})`);
        g.addColorStop(1, `rgba(${WARN_RGB},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bm.x0, bm.y0, 12 + f * 34, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 🔴 firing: a true red beam (painted over the sky, not added to it, or it turns pink) with a white-hot core
        const f = Math.max(0, 1 - (bm.t - bm.warn) / bm.dur);
        ctx.shadowColor = DANGER;
        ctx.shadowBlur = 30;
        ctx.strokeStyle = `rgba(${DANGER_RGB},${0.8 * f})`;
        line(bm.w * (1.6 + Math.sin(t * 50) * 0.15));
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255,235,245,${0.95 * f})`;
        line(bm.w * 0.45);
      }
      ctx.restore();
    } else if (bm.kind === 'tractor') {
      const f = live ? 1 : 0.35 + 0.35 * Math.sin(t * 30);
      const top = bm.y0;
      const spread = (FIELD.h - top) * 0.32;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createLinearGradient(0, top, 0, FIELD.h);
      g.addColorStop(0, `rgba(140,220,255,${0.4 * f})`);
      g.addColorStop(1, `rgba(140,220,255,${0.08 * f})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bm.x0 - 46, top);
      ctx.lineTo(bm.x0 + 46, top);
      ctx.lineTo(bm.x0 + 46 + spread, FIELD.h);
      ctx.lineTo(bm.x0 - 46 - spread, FIELD.h);
      ctx.closePath();
      ctx.fill();
      if (live) {
        // rings travelling up the beam
        ctx.strokeStyle = 'rgba(200,240,255,0.5)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const yy = FIELD.h - (((t * 260 + i * 140) % (FIELD.h - top)));
          const half = 46 + (yy - top) * 0.32;
          ctx.beginPath();
          ctx.ellipse(bm.x0, yy, half, 8, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (bm.kind === 'avalanche') {
      if (live) continue;
      // 🟡 snowballs are about to roll down here: a bouncing yellow arrow at the top, a glow down the column
      const f = bm.t / bm.warn;
      ctx.save();
      for (const x of bm.xs) {
        // (below the boss's health bar, where you can see it)
        const g = ctx.createLinearGradient(0, 80, 0, 380);
        g.addColorStop(0, `rgba(${WARN_RGB},${0.25 * f})`);
        g.addColorStop(1, `rgba(${WARN_RGB},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x - 20, 80, 40, 300);
        const y = 100 + Math.abs(Math.sin(t * 12)) * 10;
        ctx.fillStyle = `rgba(${WARN_RGB},${0.65 + 0.35 * Math.abs(Math.sin(t * 20))})`;
        ctx.beginPath();
        ctx.moveTo(x, y + 30);
        ctx.lineTo(x + 17, y + 10);
        ctx.lineTo(x + 7, y + 10);
        ctx.lineTo(x + 7, y - 6);
        ctx.lineTo(x - 7, y - 6);
        ctx.lineTo(x - 7, y + 10);
        ctx.lineTo(x - 17, y + 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else if (bm.kind === 'gust') {
      // 🌨️ a blizzard: 🟡 first, big yellow arrows down the side it will blow from; then streaks of wind across
      ctx.save();
      if (!live) {
        const f = bm.t / bm.warn;
        const x = bm.dir > 0 ? 34 : FIELD.w - 34;
        ctx.fillStyle = `rgba(${WARN_RGB},${0.12 * f})`;
        ctx.fillRect(bm.dir > 0 ? 0 : FIELD.w - 90, 0, 90, FIELD.h);
        ctx.fillStyle = `rgba(${WARN_RGB},${0.55 + 0.4 * Math.abs(Math.sin(t * 14))})`;
        for (let i = 0; i < 6; i++) {
          const y = 90 + i * 140;
          const cx = x + bm.dir * (((t * 90) % 30) - 15);
          ctx.beginPath();
          ctx.moveTo(cx + bm.dir * 26, y);
          ctx.lineTo(cx - bm.dir * 12, y - 26);
          ctx.lineTo(cx - bm.dir * 12, y - 10);
          ctx.lineTo(cx - bm.dir * 30, y - 10);
          ctx.lineTo(cx - bm.dir * 30, y + 10);
          ctx.lineTo(cx - bm.dir * 12, y + 10);
          ctx.lineTo(cx - bm.dir * 12, y + 26);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        const w = Math.abs(WIND.now);
        ctx.strokeStyle = `rgba(235,248,255,${0.28 * w})`;
        ctx.lineCap = 'round';
        for (let i = 0; i < 22; i++) {
          const y = hash(i + 120) * FIELD.h;
          const len = 60 + hash(i + 121) * 110;
          const sp = 900 + hash(i + 122) * 500;
          const x = bm.dir > 0 ? ((hash(i + 123) * (FIELD.w + 300) + t * sp) % (FIELD.w + 300)) - 150 : FIELD.w + 150 - ((hash(i + 123) * (FIELD.w + 300) + t * sp) % (FIELD.w + 300));
          ctx.lineWidth = 2 + hash(i + 124) * 3;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x - bm.dir * len * 0.5, y + 6, x - bm.dir * len, y + Math.sin(t * 3 + i) * 8);
          ctx.stroke();
        }
      }
      ctx.restore();
    } else if (bm.kind === 'rise') {
      if (live) continue;
      // 🟡 bubbles are about to come up here: a bouncing yellow arrow at the bottom, a glow up the column
      const f = bm.t / bm.warn;
      ctx.save();
      for (const x of bm.xs) {
        const g = ctx.createLinearGradient(0, FIELD.h, 0, FIELD.h - 280);
        g.addColorStop(0, `rgba(${WARN_RGB},${0.25 * f})`);
        g.addColorStop(1, `rgba(${WARN_RGB},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x - 18, FIELD.h - 280, 36, 280);
        const y = FIELD.h - 26 - Math.abs(Math.sin(t * 12)) * 10;
        ctx.fillStyle = `rgba(${WARN_RGB},${0.65 + 0.35 * Math.abs(Math.sin(t * 20))})`;
        ctx.beginPath();
        ctx.moveTo(x, y - 30);
        ctx.lineTo(x + 17, y - 10);
        ctx.lineTo(x + 7, y - 10);
        ctx.lineTo(x + 7, y + 6);
        ctx.lineTo(x - 7, y + 6);
        ctx.lineTo(x - 7, y - 10);
        ctx.lineTo(x - 17, y - 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else if (bm.kind === 'bolt') {
      // a Thunderbolt: a storm cloud and a flickering lane that follows you, stops (it turns hot: get out!), and
      // then the strike lights the whole lane up
      const half = bm.w / 2;
      const locked = bm.t >= bm.track;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (!live) {
        const f = bm.t / bm.warn;
        const flick = locked ? 0.55 + 0.45 * Math.sin(t * 60) : 0.6 + 0.4 * Math.sin(t * 18);
        ctx.fillStyle = locked ? `rgba(255,190,40,${0.16 + 0.3 * flick})` : `rgba(255,235,120,${0.06 + 0.1 * flick})`;
        ctx.fillRect(bm.x0 - half, 0, bm.w, FIELD.h);
        ctx.strokeStyle = locked ? `rgba(255,170,40,${0.5 + 0.5 * flick})` : 'rgba(255,235,120,0.45)';
        ctx.lineWidth = locked ? 4 : 2;
        ctx.setLineDash([18, 12]);
        ctx.lineDashOffset = -t * 300;
        for (const sx of [bm.x0 - half, bm.x0 + half]) {
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, FIELD.h);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      } else {
        const f = Math.max(0, 1 - (bm.t - bm.warn) / bm.dur);
        const g = ctx.createLinearGradient(bm.x0 - half * 1.6, 0, bm.x0 + half * 1.6, 0);
        g.addColorStop(0, 'rgba(255,230,120,0)');
        g.addColorStop(0.5, `rgba(255,255,230,${0.85 * f})`);
        g.addColorStop(1, 'rgba(255,230,120,0)');
        ctx.fillStyle = g;
        ctx.fillRect(bm.x0 - half * 1.6, 0, bm.w * 1.6, FIELD.h);
      }
      ctx.restore();
      if (!live) {
        // the cloud at the top (below the boss's health bar), crackling more and more
        emo(ctx, k, '🌩️', bm.x0, 96 + Math.sin(t * 9) * 3, 72 + (locked ? Math.sin(t * 40) * 6 : 0));
        if (Math.floor(t * (locked ? 16 : 6)) % 2) emo(ctx, k, '⚡', bm.x0 + Math.sin(t * 23) * 14, 150, 38);
      }
    }
  }
  const b = a.boss;
  if (b && b.lunge) drawLunge(ctx, b, t);
}

// ⛄ a lobbed snowball: 🟡 a yellow circle closing in where it will land (it hurts only there, when it lands), its
// shadow sliding across the ground, and the snowball itself high up in the air (no red outline: up there it can't
// touch you)
function drawLob(ctx, f, t) {
  const L = f.lob;
  const u = Math.min(1, L.t / L.dur);
  const rad = R.SNOW.splat + (f.big ? 8 : 0);
  ctx.save();
  ctx.fillStyle = `rgba(${WARN_RGB},${0.08 + 0.2 * u})`;
  ctx.beginPath();
  ctx.arc(L.x1, L.y1, rad, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${WARN_RGB},${0.6 + 0.35 * Math.abs(Math.sin(t * (10 + u * 20)))})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(L.x1, L.y1, rad, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(L.x1, L.y1, rad + (1 - u) * 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // the shadow on the ground, growing darker as it comes down
  ctx.fillStyle = `rgba(0,20,60,${0.12 + 0.25 * u})`;
  ctx.beginPath();
  ctx.ellipse(f.x, f.y, f.r * (0.6 + 0.4 * u), f.r * (0.25 + 0.15 * u), 0, 0, Math.PI * 2);
  ctx.fill();
  // the snowball, up in the air
  const hgt = Math.sin(u * Math.PI) * (f.big ? 150 : 120);
  const r = f.r * (1 + hgt / 260);
  const y = f.y - hgt;
  const g = ctx.createRadialGradient(f.x - r * 0.35, y - r * 0.35, 1, f.x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#b8d4ee');
  ctx.fillStyle = g;
  ctx.strokeStyle = 'rgba(120,160,200,0.9)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(f.x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ☃️🛷 one of yours: a snowball (white, a cyan rim) or a present (pink, a white ribbon), arcing onto its target
function drawFriendlyLob(ctx, k, L, t) {
  const u = Math.min(1, L.t / L.dur);
  const hgt = Math.sin(u * Math.PI) * (L.kind === 'gift' ? 40 : 90);
  const y = L.y - hgt;
  ctx.save();
  ctx.fillStyle = 'rgba(0,20,60,0.22)';
  ctx.beginPath();
  ctx.ellipse(L.x, L.y, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  if (L.kind === 'gift') {
    ctx.translate(L.x, y);
    ctx.rotate(u * 5);
    ctx.fillStyle = '#ff6bd6';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    rrect(ctx, -11, -11, 22, 22, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-2, -11, 4, 22);
    ctx.fillRect(-11, -2, 22, 4);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#5ee6ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(L.x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// 🛷 the Sleigh Ride: a sleigh and two reindeer flying across the top, a trail of gold sparkles behind
function drawSleigh(ctx, k, sl, t) {
  const x = sl.x;
  const y = sl.y + Math.sin(t * 5) * 6;
  const fl = sl.dir > 0 ? -1 : 1; // (the emoji face left; turn them round to fly right)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const d = 30 + i * 16;
    const a = 0.5 * (1 - i / 14);
    ctx.fillStyle = `rgba(255,215,90,${a * (0.6 + 0.4 * Math.sin(t * 20 + i))})`;
    ctx.beginPath();
    ctx.arc(x - sl.dir * d, y + 8 + Math.sin(t * 6 + i * 0.7) * 6, 3 - i * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(255,240,200,0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + sl.dir * 18, y);
  ctx.lineTo(x + sl.dir * 92, y - 2 + Math.sin(t * 8) * 3);
  ctx.stroke();
  ctx.restore();
  emo(ctx, k, '🦌', x + sl.dir * 92, y - 6 + Math.sin(t * 8) * 4, 40, { sx: fl });
  emo(ctx, k, '🦌', x + sl.dir * 56, y - 4 + Math.sin(t * 8 + 1) * 4, 40, { sx: fl });
  emo(ctx, k, '🛷', x, y, 50, { sx: fl, rot: Math.sin(t * 5) * 0.05 });
}

// 🦈 a lunge: first a wide yellow lane from the shark to where it will land (and a target closing in there); then
// it shoots along it, trailing streaks
function drawLunge(ctx, b, t) {
  const L = b.lunge;
  const lane = (w) => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(L.x0, L.y0);
    ctx.lineTo(L.x1, L.y1);
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  if (L.t < L.warn) {
    const f = L.t / L.warn;
    ctx.strokeStyle = `rgba(${WARN_RGB},${0.1 + 0.16 * f})`;
    lane(b.r * 1.6);
    ctx.strokeStyle = `rgba(${WARN_RGB},${0.55 + 0.45 * Math.abs(Math.sin(t * 30))})`;
    ctx.setLineDash([18, 12]);
    ctx.lineDashOffset = -t * 320;
    lane(4);
    ctx.setLineDash([]);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(L.x1, L.y1, b.r * (1.5 - 0.6 * f), 0, Math.PI * 2);
    ctx.stroke();
  } else if (L.t < L.warn + L.go) {
    const f = (L.t - L.warn) / L.go;
    ctx.globalCompositeOperation = 'lighter';
    const ang = Math.atan2(L.y1 - L.y0, L.x1 - L.x0);
    for (let i = -2; i <= 2; i++) {
      const ox = -Math.sin(ang) * i * b.r * 0.35;
      const oy = Math.cos(ang) * i * b.r * 0.35;
      ctx.strokeStyle = `rgba(200,245,255,${0.35 * (1 - Math.abs(i) / 3)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(b.x + ox - Math.cos(ang) * b.r * (1 + f * 2.5), b.y + oy - Math.sin(ang) * b.r * (1 + f * 2.5));
      ctx.lineTo(b.x + ox - Math.cos(ang) * b.r * 0.6, b.y + oy - Math.sin(ang) * b.r * 0.6);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ❄️ frozen: a pale icy shell over it, a glint sliding across, a snowflake; it fades in its last moment
function drawIce(ctx, k, x, y, r, t, left) {
  const al = Math.min(1, left / 0.35);
  ctx.save();
  ctx.globalAlpha = al;
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r * 1.1);
  g.addColorStop(0, 'rgba(235,250,255,0.55)');
  g.addColorStop(1, 'rgba(150,215,255,0.32)');
  ctx.fillStyle = g;
  ctx.strokeStyle = 'rgba(220,248,255,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const gl = ((t * 0.8) % 1.6) - 0.3;
  ctx.moveTo(x - r * 0.8 + gl * r, y - r * 0.6);
  ctx.lineTo(x - r * 0.4 + gl * r, y + r * 0.5);
  ctx.stroke();
  ctx.restore();
  emo(ctx, k, '❄️', x + r * 0.75, y - r * 0.75, Math.max(16, r * 0.5), { rot: t * 1.5, alpha: al });
}

// 🐍 a piece of a sea serpent: a green ball with a stripe, the head (whatever piece leads) with eyes and a flicking
// tongue. 🔴 Every piece hurts to touch: the red outline
function drawSnake(ctx, k, e, a, t) {
  const head = e.lead == null;
  const r = head ? e.r + 5 : e.r + 3 - Math.min(6, e.seg) * 0.7;
  const kb = (e.flash || 0) * 70;
  ctx.save();
  ctx.translate((e.kx || 0) * kb, (e.ky || 0) * kb);
  const x = e.x;
  const y = e.y + Math.sin(t * 8 - e.seg * 0.9) * 1.5;
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, e.flash > 0 ? '#ffffff' : '#a6f27e');
  g.addColorStop(0.6, '#45b84c');
  g.addColorStop(1, '#1d6a31');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(${DANGER_RGB},${0.75 + 0.25 * Math.sin(t * 6 + e.id)})`;
  ctx.lineWidth = 3;
  ctx.stroke();
  const ang = e.ang ?? Math.PI / 2;
  if (!head && e.seg % 2) {
    // a yellow band across every other piece
    ctx.strokeStyle = 'rgba(255,225,90,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - Math.sin(ang) * r * 0.7, y + Math.cos(ang) * r * 0.7);
    ctx.lineTo(x + Math.sin(ang) * r * 0.7, y - Math.cos(ang) * r * 0.7);
    ctx.stroke();
  }
  if (head) {
    const p = a.player;
    // the tongue, flicking out now and then
    if ((t * 1.3 + e.id * 0.37) % 1 < 0.3) {
      const tx = x + Math.cos(ang) * (r + 12);
      const ty = y + Math.sin(ang) * (r + 12);
      ctx.strokeStyle = '#ff5c8a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * r * 0.8, y + Math.sin(ang) * r * 0.8);
      ctx.lineTo(tx, ty);
      ctx.lineTo(tx + Math.cos(ang + 0.6) * 6, ty + Math.sin(ang + 0.6) * 6);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + Math.cos(ang - 0.6) * 6, ty + Math.sin(ang - 0.6) * 6);
      ctx.stroke();
    }
    const look = Math.atan2(p.y - y, p.x - x);
    for (const side of [-1, 1]) {
      const ex = x + Math.cos(ang + side * 0.75) * r * 0.5;
      const ey = y + Math.sin(ang + side * 0.75) * r * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#10141f';
      ctx.beginPath();
      ctx.arc(ex + Math.cos(look) * r * 0.12, ey + Math.sin(look) * r * 0.12, r * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (e.frozen > 0) drawIce(ctx, k, x, y, r, t, e.frozen);
  ctx.restore();
}

// How big you are drawn: a Mega Burger swells you up (wobbling like jelly on the way) and you shrink back when it
// wears off. Eased here, by the drawing clock.
function giantScale(a, t) {
  const dt = Math.min(0.1, Math.max(0, t - (a.drawT ?? t)));
  a.drawT = t;
  const want = a.effects.burger ? 1 : 0;
  a.giantK = (a.giantK || 0) + (want - (a.giantK || 0)) * Math.min(1, dt * 5);
  if (Math.abs(want - a.giantK) < 0.002) a.giantK = want;
  const wobble = Math.sin(t * 34) * 0.12 * Math.abs(want - a.giantK);
  return 1 + (R.LUCKY.giant - 1) * a.giantK + wobble;
}

function drawPlayer(ctx, k, a, t) {
  const p = a.player;
  const hero = R.HEROES[a.hero];
  const G = giantScale(a, t);
  // a Rainbow Rush: every colour at once, round and round (blinking when it is about to wear off)
  const left = a.effects.unicorn || a.effects.burger || 0;
  const ending = left > 0 && left < 1.5 && Math.floor(t * 10) % 2 === 0;
  const rush = a.effects.unicorn > 0 && a.alive;
  const hue = (t * 540) % 360;
  // a trail of afterimages when you move fast
  const tr = (a.trail ||= []);
  tr.unshift({ x: p.x, y: p.y });
  if (tr.length > 7) tr.length = 7;
  const fast = tr.length > 3 && Math.hypot(tr[0].x - tr[3].x, tr[0].y - tr[3].y) > 40;
  if (rush) {
    // a rainbow streak behind you
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = tr.length - 1; i >= 1; i--) {
      ctx.fillStyle = `hsla(${(hue + i * 45) % 360},100%,60%,${(ending ? 0.2 : 0.6) - i * 0.05})`;
      ctx.beginPath();
      ctx.arc(tr[i].x, tr[i].y, 34 - i * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (fast && a.alive) for (let i = 2; i < tr.length; i += 2) emo(ctx, k, hero.icon, tr[i].x, tr[i].y, R.PLAYER.size * G * (1 - i * 0.06), { alpha: 0.25 - i * 0.03 });
  if (p.inv > 0 && Math.floor(t * 18) % 2 && a.specialFx <= 0) return;
  if (rush || (a.effects.burger > 0 && a.alive)) {
    // the glow of being unstoppable
    const R0 = 44 * G;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createRadialGradient(p.x, p.y, R0 * 0.3, p.x, p.y, R0 * 1.5);
    gl.addColorStop(0, rush ? `hsla(${hue},100%,65%,${ending ? 0.15 : 0.5})` : `rgba(255,200,90,${ending ? 0.12 : 0.35})`);
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(p.x, p.y, R0 * 1.5, 0, Math.PI * 2);
    ctx.fill();
    if (rush) {
      ctx.lineWidth = 5;
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = `hsla(${(hue + i * 120) % 360},100%,62%,${ending ? 0.3 : 0.85})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 38 + i * 6 + Math.sin(t * 12 + i) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  if (a.alive && !a.docked) {
    const climb = Math.max(0, Math.min(1, (p.y - p.ty) / 120));
    const len = 16 + climb * 26 + Math.sin(t * 45) * 4;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fg = ctx.createLinearGradient(0, p.y + 22, 0, p.y + 22 + len);
    fg.addColorStop(0, 'rgba(255,240,180,0.9)');
    fg.addColorStop(0.4, 'rgba(255,150,40,0.6)');
    fg.addColorStop(1, 'rgba(255,60,20,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 22 + len / 2, 8 + climb * 3, len / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  shadow(ctx, p.x, p.y + (G - 1) * 30, 26 * G);
  ctx.save();
  ctx.shadowColor = rush ? `hsl(${hue},100%,60%)` : '#ffe680';
  ctx.shadowBlur = rush ? 34 : 22;
  const sq = p.squash;
  const rc = p.recoil || 0;
  const breathe = Math.sin(t * 4) * 0.03; // a gentle idle bob
  // the face reacts: ouch, worried on the last heart, cool on a hot streak (Smiley's own face changes; other heroes
  // get a little sign above their head instead)
  const mood = !a.alive ? 'ko' : p.inv > 1.1 ? 'hurt' : a.hearts === 1 ? 'worried' : a.chain >= 20 ? 'cool' : null;
  const face = !a.alive ? '😵' : a.hero === 'classic' && mood ? { hurt: '😖', worried: '😰', cool: '😎' }[mood] : hero.icon;
  emo(ctx, k, face, p.x, p.y + rc * 5 + Math.sin(t * 4) * 2, R.PLAYER.size * G, { rot: p.tilt, sx: 1 + sq * 0.22 + rc * 0.05 + breathe, sy: 1 - sq * 0.18 - rc * 0.05 - breathe });
  ctx.restore();
  if (G > 1.05) emo(ctx, k, '🍔', p.x + 30 * G, p.y - 34 * G + Math.sin(t * 5) * 3, 22 * G, { rot: Math.sin(t * 3) * 0.2, alpha: ending ? 0.4 : 1 });
  // (Nightmare) only the dot in the middle can be hit: show it, and a faint ring where bullets graze
  if (a.nightmare && a.alive) drawHitDot(ctx, p, t);
  // your hat (just for looks; a rare one from a loot box glows in its rarity's colour, a legendary one sparkles)
  if (a.hat && R.HATS[a.hat]) {
    const hx = p.x + Math.sin(p.tilt) * 26 * G;
    const hy = p.y - 30 * G + rc * 5 + Math.sin(t * 4) * 2 - sq * 8;
    const rar = R.LOOT_RARITY[R.HATS[a.hat].rarity];
    ctx.save();
    if (rar) {
      ctx.shadowColor = rar.color;
      ctx.shadowBlur = 14 + Math.sin(t * 5) * 6;
    }
    emo(ctx, k, R.HATS[a.hat].icon, hx, hy, 36 * G, { rot: p.tilt * 1.2 });
    ctx.restore();
    if (R.HATS[a.hat].rarity === 'legendary') {
      for (let i = 0; i < 2; i++) {
        const f = (t * 0.9 + i / 2) % 1;
        emo(ctx, k, '✨', hx + Math.sin(i * 2.4 + t) * 22 * G, hy - 6 - f * 26, 14 * G * (1 - f * 0.5), { alpha: 1 - f });
      }
    }
  }
  if (a.alive) {
    // your hearts, right under you (no need to look at the panel), and any sabotage messing with your controls
    if (a.hearts < a.maxHearts || p.inv > 0) {
      const n = a.maxHearts;
      const w = 21;
      for (let i = 0; i < n; i++) emo(ctx, k, i < a.hearts ? '❤️' : '🖤', p.x - ((n - 1) * w) / 2 + i * w, p.y + 46 + (G - 1) * 34, 20, { alpha: i < a.hearts ? 1 : 0.5, sx: a.hearts === 1 && i === 0 ? 1 + Math.sin(t * 10) * 0.2 : 1 });
    }
    const jams = ['mirror', 'slow', 'fog'].filter((x) => a.effects[x] > 0);
    jams.forEach((x, i) => {
      const lab = { mirror: '🔄 MIRRORED', slow: '🐢 STICKY', fog: '☁️ FOG' }[x];
      text(ctx, `${lab} ${Math.ceil(a.effects[x])}`, p.x, p.y - 58 * G - i * 24, 18, { color: '#ffb3d9' });
    });
  }
  if (a.hero !== 'classic' && mood && a.alive) emo(ctx, k, { hurt: '💢', worried: '💦', cool: '🔥' }[mood], p.x + 24, p.y - 30 + Math.sin(t * 6) * 3, 24);
  if (rc > 0.4) {
    // the muzzle flash
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const mg = ctx.createRadialGradient(p.x, p.y - 34, 0, p.x, p.y - 34, 26);
    mg.addColorStop(0, `rgba(255,250,210,${rc * 0.9})`);
    mg.addColorStop(1, 'rgba(255,200,80,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 34, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (a.shield > 0 || (a.hero === 'knight' && a.specialFx > 0)) {
    ctx.save();
    const gold = a.hero === 'knight' && a.specialFx > 0;
    ctx.strokeStyle = gold ? 'rgba(255,215,90,0.9)' : 'rgba(120,220,255,0.8)';
    ctx.lineWidth = 3;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 40 + Math.sin(t * 6) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = gold ? 'rgba(255,215,90,0.12)' : 'rgba(120,220,255,0.12)';
    ctx.fill();
    ctx.restore();
  }
}

// (Nightmare) the one spot that can be hit: a white-hot dot in a cyan ring, your colour (red is for what hurts you),
// and the graze zone, faintly, around it
function drawHitDot(ctx, p, t) {
  const pulse = 1 + Math.sin(t * 9) * 0.15;
  ctx.save();
  ctx.strokeStyle = 'rgba(191,232,255,0.16)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.arc(p.x, p.y, R.NIGHTMARE.grazeR + 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowColor = '#7fe0ff';
  ctx.shadowBlur = 12;
  ctx.fillStyle = 'rgba(40,190,255,0.9)';
  ctx.beginPath();
  ctx.arc(p.x, p.y, (R.NIGHTMARE.hitR + 4) * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(p.x, p.y, R.NIGHTMARE.hitR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// (Classic) fine dark lines across the field, a soft band rolling down and darker corners: an old arcade screen
function drawScanlines(ctx, t, nightmare = false) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.13)';
  for (let yy = 0; yy < FIELD.h; yy += 3) ctx.fillRect(0, yy, FIELD.w, 1);
  const y = ((t * 90) % (FIELD.h + 300)) - 150;
  const g = ctx.createLinearGradient(0, y - 80, 0, y + 80);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y - 80, FIELD.w, 160);
  const vg = ctx.createRadialGradient(FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.36, FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.74);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, nightmare ? 'rgba(70,0,16,0.5)' : 'rgba(0,0,0,0.32)'); // (Nightmare: blood-red corners)
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx.restore();
}

// (Classic) the status bar under the field: your score, your gun's power and your bombs, in arcade lettering
function drawClassicBar(ctx, k, a, t) {
  const y = FIELD.h;
  ctx.fillStyle = '#07051a';
  ctx.fillRect(0, y, FIELD.w, DOCK_H);
  ctx.fillStyle = a.nightmare ? '#ff4d6d' : '#7dffb0';
  ctx.fillRect(0, y, FIELD.w, 3);
  const pix = { font: PIXEL, weight: 400 };
  // the score, like the old machines: six digits at least
  text(ctx, '1UP', 26, y + 34, 16, { ...pix, align: 'left', color: Math.floor(t * 2) % 2 ? '#ff5a5a' : '#ffb0b0' });
  text(ctx, String(Math.max(0, Math.round(a.score))).padStart(6, '0'), 26, y + 74, 24, { ...pix, align: 'left', color: '#ffffff' });
  // the gun: twelve little bars (pink from the Mega Grin on)
  const gun = a.gun ? a.gun() : 1;
  const gx = FIELD.w / 2 - 72;
  const top = a.gunTop ? a.gunTop() : R.CLASSIC.gunMax;
  text(ctx, 'POWER', FIELD.w / 2, y + 34, 16, { ...pix, color: gun >= top ? '#ffe14d' : '#7dffb0' });
  for (let i = 0; i < top; i++) {
    ctx.fillStyle = i < gun ? (i >= 5 ? '#ff7ad9' : '#ffe14d') : 'rgba(255,255,255,0.14)';
    ctx.fillRect(gx + i * 12, y + 60 - i * 2, 9, 24 + i * 2);
  }
  // the bombs
  text(ctx, 'BOMB', FIELD.w - 26, y + 34, 16, { ...pix, align: 'right', color: '#ffe14d' });
  for (let i = 0; i < Math.min(Math.max(a.bombs, a.nightmare ? R.NIGHTMARE.bombMax : R.CLASSIC.bombs), 5); i++) emo(ctx, k, '💣', FIELD.w - 40 - i * 36, y + 74, 32, { alpha: i < a.bombs ? 1 : 0.2 });
}

function drawDock(ctx, k, a, t, hold) {
  const y = FIELD.h;
  const g = ctx.createLinearGradient(0, y, 0, y + DOCK_H);
  g.addColorStop(0, 'rgba(255,214,90,0.20)');
  g.addColorStop(0.08, 'rgba(26,14,54,0.96)');
  g.addColorStop(1, 'rgba(16,8,36,0.98)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y, FIELD.w, DOCK_H);
  // (🖥️ Big Screen: the shop is the middle of the strip, a lit-up bay; your hearts and kit go either side)
  const rects = a.shopRects();
  const sx0 = a.wide && rects.length ? rects[0].x - 10 : 0;
  const sx1 = a.wide && rects.length ? rects[rects.length - 1].x + rects[rects.length - 1].w + 10 : FIELD.w;
  if (a.wide) {
    ctx.fillStyle = 'rgba(255,214,90,0.25)';
    ctx.fillRect(0, y, FIELD.w, 2);
    ctx.save();
    rrect(ctx, sx0, y - 6, sx1 - sx0, DOCK_H + 12, 18);
    ctx.fillStyle = 'rgba(40,22,80,0.96)';
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,214,90,0.8)';
  ctx.fillRect(sx0, a.wide ? y - 6 : y, sx1 - sx0, 3);
  const banned = a.dockBan > 0;
  for (const [si, r] of a.shopRects().entries()) {
    const def = R.POWERS[r.item.id];
    const price = a.priceOf ? a.priceOf(r.item) : r.item.price;
    const afford = a.coins >= price;
    const cx = r.x + r.w / 2;
    const over = a.docked && a.player.x >= r.x && a.player.x < r.x + r.w;
    ctx.save();
    rrect(ctx, r.x + 6, y + 10, r.w - 12, DOCK_H - 18, 14);
    ctx.fillStyle = def.attack ? (over ? 'rgba(255,80,120,0.28)' : 'rgba(255,80,120,0.12)') : over ? 'rgba(90,230,255,0.28)' : 'rgba(90,230,255,0.12)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = def.attack ? 'rgba(255,110,150,0.55)' : 'rgba(120,220,255,0.55)';
    ctx.stroke();
    ctx.restore();
    emo(ctx, k, def.icon, cx, y + 48, 42, { alpha: afford ? 1 : 0.4, rot: over ? Math.sin(t * 10) * 0.12 : 0 });
    if (def.attack) emo(ctx, k, '🎯', r.x + r.w - 22, y + 24, 18, { alpha: 0.9 });
    keyCap(ctx, SHOP_KEYS[si], r.x + 22, y + 24, afford);
    text(ctx, `🪙${price}`, cx, y + 92, 22, { color: afford ? '#ffe14d' : '#9a8fb5', weight: 800 });
    // holding over it: a ring fills up
    if (a.shopHold && a.shopHold.id === r.item.id && !a.shopHold.done && afford) {
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, y + 48, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, a.shopHold.t / R.BUY_HOLD));
      ctx.stroke();
    }
  }
  // what the item under you does
  if (a.docked) {
    const slot = a.shopRects().find((r) => a.player.x >= r.x && a.player.x < r.x + r.w);
    if (slot) infoStrip(ctx, k, R.POWERS[slot.item.id].icon, R.POWERS[slot.item.id].name, R.POWERS[slot.item.id].desc, y - 64, a.wide ? [sx0 - 120, sx1 + 120] : null);
  }
  // how long you may stay docked
  if (a.docked && a.phase !== 'break') {
    const f = 1 - a.dockT / R.DOCK_LIMIT;
    bar(ctx, sx0 + 20, y - 14, sx1 - sx0 - 40, 6, f, f < 0.3 ? '#ff5a5a' : '#ffe14d');
  }
  if (banned) {
    ctx.fillStyle = 'rgba(40,10,20,0.6)';
    ctx.fillRect(sx0, y, sx1 - sx0, DOCK_H);
    text(ctx, '🔒', (sx0 + sx1) / 2, y + DOCK_H / 2, 46);
  }
  void hold;
}

// How a card looks: its picture, name, what it does, its label and its colours (relics by rarity, deals in red)
const RARITY_BG = { common: ['#1f6a94', '#0d2944'], rare: ['#5f2ba0', '#200b44'], legendary: ['#a06d0c', '#3b2104'] };
function cardLook(c) {
  if (c.kind === 'relic' && R.RELICS[c.id]) {
    const d = R.RELICS[c.id];
    const rar = R.RARITY[d.rarity];
    const [top, bottom] = RARITY_BG[d.rarity];
    return { icon: d.icon, name: d.name, line: d.desc, tag: `${rar.name} RELIC`, short: rar.name, tagColor: rar.color, top, bottom, edge: rar.color, glow: rar.color, shine: d.rarity !== 'common', rarity: d.rarity };
  }
  if (c.kind === 'pact' && R.PACTS[c.id]) {
    const d = R.PACTS[c.id];
    return { icon: d.icon, name: d.name, line: `✅ ${d.good}`, bad: `❌ ${d.bad}`, tag: '😈 A DEAL', short: '😈 DEAL', tagColor: '#ff8095', top: '#5a0b22', bottom: '#14020a', edge: '#ff4d6d', glow: '#ff2a4a', pact: true };
  }
  if (c.kind === 'evolve') {
    const d = R.EVOLUTIONS[c.id];
    return { icon: d.icon, name: d.name, line: d.text, tag: 'EVOLVE!', short: 'EVOLVE', tagColor: '#ff9ad9', top: '#b8336a', bottom: '#5a1240', edge: '#ff9ad9', glow: '#ff7ad9', sub: R.WEAPONS[c.id].icon };
  }
  if (c.kind === 'weapon') {
    const d = R.WEAPONS[c.id];
    return { icon: d.icon, name: d.name, line: d.text[Math.max(0, c.level - 1)], tag: c.level > 1 ? 'LEVEL UP' : 'NEW WEAPON', short: c.level > 1 ? `LV ${c.level}` : 'NEW', tagColor: '#ffd23f', top: '#5a2f9a', bottom: '#2c1458', edge: '#ffd23f', glow: '#ffd23f', max: d.max };
  }
  if (c.kind === 'star') {
    // ★ a power star, for a weapon at its top level: gold, and five stars to fill
    const d = R.WEAPONS[c.id];
    return { icon: d.icon, name: d.name, line: `+${Math.round(R.STARS.dmg * 100)}% damage, fires faster`, tag: `★ POWER ${c.level}`, short: `★${c.level}`, tagColor: '#ffe14d', top: '#8a5200', bottom: '#3a1d00', edge: '#ffd23f', glow: '#ffb000', max: R.STARS.max };
  }
  if (c.kind === 'passive') {
    const d = R.PASSIVES[c.id];
    return { icon: d.icon, name: d.name, line: d.text, tag: c.level > 1 ? 'LEVEL UP' : 'NEW', short: c.level > 1 ? `LV ${c.level}` : 'NEW', tagColor: '#9be7ff', top: '#1f4f8a', bottom: '#122a55', edge: '#7fe0ff', glow: '#5ee6ff', max: d.max };
  }
  const coins = c.kind === 'coins';
  return { icon: coins ? '🪙' : '❤️', name: coins ? '+10 coins' : 'Full heal', line: coins ? 'Ten coins for the shop' : 'All your hearts back', tag: 'BONUS', short: 'BONUS', tagColor: '#9be7ff', top: '#1f4f8a', bottom: '#122a55', edge: '#7fe0ff', glow: '#5ee6ff' };
}

// a band of light sweeping across a rare card
function shine(ctx, r, t, phase, radius) {
  ctx.save();
  rrect(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.clip();
  const sx = r.x - 120 + ((t * 0.55 + phase) % 1.6) * (r.w + 240);
  const g = ctx.createLinearGradient(sx - 50, 0, sx + 50, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.translate(sx, r.y + r.h / 2);
  ctx.rotate(0.35);
  ctx.translate(-sx, -(r.y + r.h / 2));
  ctx.fillRect(sx - 50, r.y - 80, 100, r.h + 160);
  ctx.restore();
}

function drawCards(ctx, k, a, t) {
  ctx.fillStyle = 'rgba(8,4,20,0.55)';
  ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  const chest = a.cards && a.cards[0] && a.cards[0].chest;
  if (chest) {
    // a chest's relics: a glow in the colour of the chest behind them
    const col = (R.RARITY[a.relicPending && a.relicPending[0]] || R.RARITY.common).color;
    const cg = ctx.createRadialGradient(FIELD.w / 2, 420, 0, FIELD.w / 2, 420, 420);
    cg.addColorStop(0, hexA(col, 0.3));
    cg.addColorStop(1, hexA(col, 0));
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  }
  const rects = a.cardRects();
  const big = rects[0]?.big || 1; // (🖥️ Big Screen's cards are bigger)
  text(ctx, chest ? '🧰 PICK A RELIC' : a.picks > 1 ? `PICK AN UPGRADE  ×${a.picks}` : 'PICK AN UPGRADE', FIELD.w / 2, (rects[0]?.y ?? 300) - 70 * big, 40 * big, { color: chest ? '#ffd23f' : '#ffe14d' });
  if (a.dealtCards !== a.cards) {
    a.dealtCards = a.cards; // a fresh hand: deal it in
    a.dealT = 0;
  }
  a.dealT += 1 / 60;
  for (const [ci, rr] of rects.entries()) {
    // (a bigger card is the usual one, drawn bigger)
    const r = big === 1 ? rr : { ...rr, x: rr.x / big, y: rr.y / big, w: rr.w / big, h: rr.h / big };
    const c = r.card;
    const held = a.cardHold && a.cardHold.card === c ? Math.min(1, a.cardHold.t / R.CARD_HOLD) : 0;
    // each card flies up from below and flips over, one after another
    const df = Math.max(0, Math.min(1, (a.dealT - ci * 0.09) / 0.35));
    if (df <= 0) continue;
    ctx.save();
    if (big !== 1) ctx.scale(big, big);
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2 + (1 - easeOutBack(df)) * 420);
    ctx.scale(Math.max(0.05, Math.abs(Math.cos((1 - df) * Math.PI))), 1);
    ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
    const look = cardLook(c);
    const lift = held * -12 + Math.sin(t * 2 + r.x) * 3;
    ctx.save();
    ctx.translate(0, lift);
    ctx.shadowColor = look.glow;
    ctx.shadowBlur = 20 + held * 30 + (look.rarity === 'legendary' ? 16 + Math.sin(t * 5) * 10 : look.pact ? 10 + Math.sin(t * 7) * 6 : 0);
    rrect(ctx, r.x, r.y, r.w, r.h, 20);
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, look.top);
    g.addColorStop(1, look.bottom);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = look.rarity === 'legendary' || look.pact ? 4 : 3;
    ctx.strokeStyle = look.edge;
    ctx.stroke();
    if (look.shine) shine(ctx, r, t, ci * 0.4, 20);
    if (look.pact) {
      // a deal smoulders
      for (let i = 0; i < 4; i++) emo(ctx, k, '🔥', r.x + 26 + i * ((r.w - 52) / 3), r.y + r.h - 6 + Math.sin(t * 9 + i) * 3, 20, { alpha: 0.55 + Math.sin(t * 11 + i * 2) * 0.2 });
    }
    if (held) {
      ctx.save();
      rrect(ctx, r.x, r.y, r.w, r.h, 20);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(r.x, r.y + r.h * (1 - held), r.w, r.h * held);
      ctx.restore();
    }
    ctx.restore();
    const cy = r.y + lift;
    if (look.sub) emo(ctx, k, look.sub, r.x + 28, cy + 58, 30);
    text(ctx, look.tag, r.x + r.w / 2 + 12, cy + 26, look.tag.length > 11 ? 14 : 16, { color: look.tagColor, weight: 800 });
    keyCap(ctx, String(ci + 1), r.x + 22, cy + 22, true, 30);
    emo(ctx, k, look.icon, r.x + r.w / 2, cy + 92, 78, { rot: Math.sin(t * 3 + r.x) * 0.08, sx: look.rarity === 'legendary' ? 1 + Math.sin(t * 4) * 0.05 : 1 });
    text(ctx, look.name, r.x + r.w / 2, cy + 156, look.name.length > 14 ? 19 : 22, { weight: 800 });
    if (look.bad) {
      wrapText(ctx, look.line, r.x + r.w / 2, cy + 184, r.w - 16, 16, '#9dffb8');
      wrapText(ctx, look.bad, r.x + r.w / 2, cy + 214, r.w - 16, 15, '#ff9aa8');
    } else wrapText(ctx, look.line || '', r.x + r.w / 2, cy + 186, r.w - 20, 16, '#d8d0ff');
    if (c.level && look.max) for (let i = 0; i < look.max; i++) {
      ctx.fillStyle = i < c.level ? '#ffe14d' : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(r.x + r.w / 2 + (i - (look.max - 1) / 2) * 16, cy + r.h - 18, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// Level up mid-fight: three small cards across the top; fly up into one to take it (or they wait for the break)
// one line about something, on a dark strip across the field
function infoStrip(ctx, k, icon, name, line, y, span = null) {
  const [x0, x1] = span || [0, FIELD.w]; // (🖥️ Big Screen: just over the shop, not right across the screen)
  ctx.save();
  rrect(ctx, x0 + 16, y - 24, x1 - x0 - 32, 48, 14);
  ctx.fillStyle = 'rgba(12,6,30,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,225,77,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  emo(ctx, k, icon, x0 + 46, y, 32);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 + 70, y - 24, x1 - x0 - 96, 48);
  ctx.clip();
  text(ctx, `${name}: ${line}`, x0 + 74, y + 1, 20, { align: 'left', weight: 800 });
  ctx.restore();
}

// what a card does, in one line
function cardLine(c) {
  const look = cardLook(c);
  return [look.icon, look.name, look.bad ? `${look.line}  ${look.bad}` : look.line];
}

function drawQuickCards(ctx, k, a, t) {
  const rects = a.cardRects();
  if (!rects.length) return;
  // the card you are on: what it does
  const on = a.cardHold && rects.find((r) => r.card === a.cardHold.card);
  if (on) {
    const [ic, nm, ln] = cardLine(on.card);
    infoStrip(ctx, k, ic, nm, ln, a.boss ? rects[0].y - 46 : rects[0].y + rects[0].h + 34);
  }
  if (a.quickCards !== a.cards) {
    a.quickCards = a.cards; // a fresh hand of cards pops in
    a.quickT = 0;
  }
  const pop = Math.min(1, (a.quickT += 1 / 60) * 4);
  const chest = rects[0].card.chest;
  text(ctx, chest ? '🧰 PICK A RELIC' : a.picks > 1 ? `⬆️ LEVEL UP ×${a.picks}` : '⬆️ LEVEL UP', FIELD.w / 2, rects[0].y - 16, 24, { color: chest ? '#ffd23f' : '#7dffb0' });
  for (const [qi, r] of rects.entries()) {
    const c = r.card;
    const look = cardLook(c);
    const def = look;
    const held = a.cardHold && a.cardHold.card === c ? Math.min(1, a.cardHold.t / R.QUICK_HOLD) : 0;
    const bob = Math.sin(t * 3 + r.x) * 3 - held * 6;
    ctx.save();
    ctx.globalAlpha = 0.92 * pop;
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2 + bob);
    ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
    ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
    ctx.shadowColor = look.glow;
    ctx.shadowBlur = 14 + held * 24 + (look.rarity === 'legendary' ? 10 + Math.sin(t * 5) * 6 : 0);
    rrect(ctx, r.x, r.y, r.w, r.h, 16);
    const qg = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    qg.addColorStop(0, look.top);
    qg.addColorStop(1, look.bottom);
    ctx.fillStyle = qg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = look.edge;
    ctx.stroke();
    if (look.shine) shine(ctx, r, t, qi * 0.4, 16);
    if (held) {
      ctx.save();
      rrect(ctx, r.x, r.y, r.w, r.h, 16);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(r.x, r.y + r.h * (1 - held), r.w, r.h * held);
      ctx.restore();
    }
    emo(ctx, k, def.icon, r.x + r.w / 2, r.y + 42, 52);
    keyCap(ctx, String(qi + 1), r.x + 18, r.y + 18, true, 26);
    text(ctx, def.name, r.x + r.w / 2, r.y + 86, def.name.length > 14 ? 14 : 17, { weight: 800 });
    text(ctx, look.short, r.x + r.w - 10, r.y + 16, 14, { align: 'right', color: look.tagColor });
    ctx.restore();
  }
}

// one rainbow laser column, from (x, y) up to the top
function drawRainbow(ctx, x, y, half, t) {
  const w = half * 2 + 6;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  const cols = ['255,60,60', '255,170,40', '255,240,60', '80,230,90', '60,170,255', '170,90,255'];
  const shift = (t * 2) % 1;
  cols.forEach((c, i) => g.addColorStop(((i + shift) % cols.length) / cols.length, `rgba(${c},0.55)`));
  ctx.fillStyle = g;
  ctx.fillRect(x - w / 2 + Math.sin(t * 50) * 1.5, 0, w, y);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(x - Math.max(1.5, half * 0.25), 0, Math.max(3, half * 0.5), y);
  // sparkles running up it
  for (let i = 0; i < 6; i++) {
    const yy = y - ((t * 700 + i * 140) % Math.max(1, y));
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(x - half + ((i * 37) % (half * 2 || 1)), yy, 3, 10);
  }
  ctx.restore();
}

// a little keyboard key showing which key does it
const SHOP_KEYS = ['Q', 'W', 'E', 'R', 'T', 'Y'];
function keyCap(ctx, label, x, y, on = true, size = 24) {
  ctx.save();
  ctx.globalAlpha = on ? 1 : 0.5;
  rrect(ctx, x - size / 2, y - size / 2, size, size, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(x - size / 2 + 2, y + size / 2 - 4, size - 4, 3);
  ctx.restore();
  text(ctx, label, x, y + 1, size * 0.62, { color: '#2a1660', stroke: false, weight: 800 });
}

function wrapText(ctx, s, x, y, w, size, color) {
  ctx.font = `700 ${size}px ${FONT}`;
  const words = s.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > w && line) {
      text(ctx, line, x, yy, size, { color, weight: 700, stroke: false });
      line = word;
      yy += size * 1.2;
    } else line = test;
  }
  if (line) text(ctx, line, x, yy, size, { color, weight: 700, stroke: false });
}

function drawWarning(ctx, k, w, t) {
  const a = Math.min(1, w.life * 2);
  ctx.save();
  ctx.globalAlpha = a;
  const y = 112; // (below the cinema bars of a boss entrance)
  ctx.fillStyle = w.good ? 'rgba(20,120,70,0.88)' : 'rgba(160,10,40,0.85)';
  ctx.fillRect(0, y - 34, FIELD.w, 68);
  ctx.fillStyle = w.good ? 'rgba(160,255,190,0.9)' : 'rgba(255,220,0,0.9)';
  for (let x = -40 + ((t * 120) % 40); x < FIELD.w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, y - 34);
    ctx.lineTo(x + 14, y - 34);
    ctx.lineTo(x + 4, y - 26);
    ctx.lineTo(x - 10, y - 26);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y + 26);
    ctx.lineTo(x + 14, y + 26);
    ctx.lineTo(x + 4, y + 34);
    ctx.lineTo(x - 10, y + 34);
    ctx.fill();
  }
  text(ctx, w.text, FIELD.w / 2, y, 30, { color: '#fff' });
  ctx.restore();
  void k;
}

// ---------------------------------------------------------------------------
// The boss bar and the big centre messages (drawn over the arena, in arena units)
// ---------------------------------------------------------------------------
export function drawArenaOverlay(ctx, k, a, banner, t) {
  if (a.boss && a.boss.entering) {
    // cinema bars slide in while the boss makes its entrance
    const b = a.boss;
    const f = Math.min(1, b.t / 0.35) * (b.t > 1.8 ? Math.max(0, 1 - (b.t - 1.8) / 0.4) : 1);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, FIELD.w, 70 * f);
    ctx.fillRect(0, FIELD.h - 70 * f, FIELD.w, 70 * f);
  }
  if (a.boss && !a.boss.entering) {
    const b = a.boss;
    // (🖥️ Big Screen: a wider, taller bar in the middle of the top, under the clock)
    const W = a.wide ? 820 : FIELD.w - 40;
    const bx = (FIELD.w - W) / 2;
    const by = a.wide ? 74 : 14;
    const z = a.wide ? 1.25 : 1;
    panel(ctx, bx, by, W, 58 * z, { r: 16, fill: 'rgba(30,6,24,0.85)', line: 'rgba(255,90,140,0.6)' });
    emo(ctx, k, b.def.icon, bx + 32 * z, by + 29 * z, 38 * z);
    text(ctx, b.def.name, bx + 62 * z, by + 19 * z, 20 * z, { align: 'left', color: '#ffd0e0' });
    Object.keys(b.mods || {}).forEach((m, i) => R.BOSS_MODS[m] && emo(ctx, k, R.BOSS_MODS[m].icon, bx + W - 26 * z - i * 28 * z, by + 17 * z, 22 * z));
    bar(ctx, bx + 62 * z, by + 34 * z, W - 90 * z, 12 * z, Math.max(0, b.hp / b.maxHp), b.enraged ? '#ff3030' : b.def.color || '#ff5ab4');
  }
  if (banner) {
    const life = banner.life;
    const s = Math.min(1, (banner.max - life) * 4);
    ctx.save();
    ctx.globalAlpha = Math.min(1, life * 2);
    ctx.translate(FIELD.w / 2, banner.y || FIELD.h * 0.38);
    ctx.scale(0.6 + 0.4 * s, 0.6 + 0.4 * s);
    if (banner.icon) emo(ctx, k, banner.icon, 0, -84, 96, { rot: Math.sin(t * 6) * 0.1 });
    text(ctx, banner.text, 0, 0, banner.size || 54, { color: banner.color || '#fff', ...(banner.font ? { font: banner.font, weight: 400 } : {}) });
    if (banner.sub) text(ctx, banner.sub, 0, 50, 26, { color: '#ffd6f2', weight: 700 });
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// A little tile of somebody else's arena, drawn from the picture their game sends
// ---------------------------------------------------------------------------
export function drawMini(ctx, k, rect, pl, snap, t, { target = false, you = false, hover = false, flash = 0, bare = false } = {}) {
  const { x, y, w, h } = rect;
  const head = bare ? 0 : 30; // (bare: no name strip, for 🖥️ Big Screen's watch view, where the HUD says whose it is)
  const alive = pl.alive && (!snap || snap.al);
  ctx.save();
  rrect(ctx, x, y, w, h, 14);
  ctx.fillStyle = alive ? 'rgba(18,10,44,0.85)' : 'rgba(20,16,28,0.75)';
  ctx.fill();
  ctx.lineWidth = target ? 4 : 2;
  ctx.strokeStyle = target ? '#ff4d6d' : hover ? '#ffe14d' : flash ? `rgba(255,90,120,${flash})` : 'rgba(255,255,255,0.14)';
  if (target) {
    ctx.shadowColor = '#ff4d6d';
    ctx.shadowBlur = 16;
  }
  ctx.stroke();
  ctx.restore();
  // the name strip
  const hero = R.HEROES[pl.hero] || R.HEROES.classic;
  const hat = pl.hat && R.HATS[pl.hat] ? R.HATS[pl.hat].icon : null;
  if (!bare) {
    emo(ctx, k, hero.icon, x + 16, y + 16, 22);
    if (hat) emo(ctx, k, hat, x + 16, y + 5, 14);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 30, y, w - 34, head);
    ctx.clip();
    text(ctx, pl.name, x + 31, y + 11, 14, { align: 'left', weight: 800, color: you ? '#ffe14d' : '#fff' });
    text(ctx, (pl.score || 0).toLocaleString('en-US') + (snap && snap.m > 1 ? `  ×${snap.m}` : ''), x + 31, y + 25, 12, { align: 'left', weight: 700, color: snap && snap.m >= 3 ? '#ff9f4a' : '#ffd36b' });
    ctx.restore();
    for (let i = 0; i < Math.min(pl.badges || 0, 5); i++) emo(ctx, k, '⭐', x + w - 12 - i * 11, y + 10, 11);
  }
  // the arena itself
  const ax = x + 4;
  const ay = y + head;
  const aw = w - 8;
  const ah = h - head - 4;
  const s = Math.min(aw / FIELD.w, ah / FIELD.h);
  const ox = ax + (aw - FIELD.w * s) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ax, ay, aw, ah);
  ctx.clip();
  const g = ctx.createLinearGradient(0, ay, 0, ay + ah);
  g.addColorStop(0, snap?.b ? '#2a0820' : '#0f1f45');
  g.addColorStop(1, snap?.b ? '#3a0e46' : '#2a1a5e');
  ctx.fillStyle = g;
  ctx.fillRect(ax, ay, aw, ah);
  if (snap) {
    const X = (v) => ox + v * s;
    const Y = (v) => ay + v * s;
    for (let i = 0; i < snap.e.length; i += 3) {
      const def = R.ENEMIES[R.ENEMY_KINDS[snap.e[i]]];
      if (def) emo(ctx, k, def.icon, X(snap.e[i + 1]), Y(snap.e[i + 2]), Math.max(7, def.size * s));
    }
    ctx.fillStyle = '#ff4f8e';
    for (let i = 0; i < snap.f.length; i += 2) ctx.fillRect(X(snap.f[i]) - 1.5, Y(snap.f[i + 1]) - 1.5, 3, 3);
    if (snap.b) {
      const bd = R.BOSSES[snap.b[0]];
      emo(ctx, k, bd.icon, X(snap.b[1]), Y(snap.b[2]), bd.size * s);
      bar(ctx, ax + 6, ay + 4, aw - 12, 4, snap.b[3] / 100, '#ff5ab4');
    }
    if (snap.al) {
      // (huge on a Mega Burger, in a ring of rainbow on a Rainbow Rush)
      const giant = snap.fx?.includes('burger');
      const fs = Math.max(12, R.PLAYER.size * s * 1.3) * (giant ? R.LUCKY.giant * 0.8 : 1);
      if (snap.fx?.includes('unicorn')) {
        ctx.save();
        ctx.lineWidth = 3;
        ctx.strokeStyle = `hsl(${(t * 540) % 360},100%,62%)`;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(X(snap.x), Y(snap.y), fs * 0.7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      emo(ctx, k, hero.icon, X(snap.x), Y(snap.y), fs);
      if (hat) emo(ctx, k, hat, X(snap.x), Y(snap.y) - fs * 0.5, fs * 0.6);
    }
    if (snap.fx?.includes('fog')) {
      ctx.fillStyle = 'rgba(30,20,40,0.6)';
      ctx.fillRect(ax, ay, aw, ah);
    }
  }
  ctx.restore();
  // hearts
  if (snap && alive) {
    const n = snap.h;
    for (let i = 0; i < Math.min(n, 6); i++) emo(ctx, k, '❤️', x + 12 + i * 12, y + h - 13, 11);
    if (snap.s) emo(ctx, k, '🛡️', x + 14 + Math.min(n, 6) * 12, y + h - 13, 11);
  }
  if (!alive) {
    ctx.save();
    rrect(ctx, x, y, w, h, 14);
    ctx.fillStyle = 'rgba(10,0,20,0.55)';
    ctx.fill();
    ctx.restore();
    emo(ctx, k, '💀', x + w / 2, y + h / 2 - 6, Math.min(w, h) * 0.32);
    if (pl.place) text(ctx, `#${pl.place}`, x + w / 2, y + h / 2 + Math.min(w, h) * 0.22, 18, { color: '#ffb0c0' });
  }
  if (target && alive) emo(ctx, k, '🎯', x + w - 16, y + h - 16, 22, { rot: t * 2 });
}

// ---------------------------------------------------------------------------
// Particles and floating words (the renderer's own; the rules only say "burst here")
// ---------------------------------------------------------------------------
export class Fx {
  constructor() {
    this.parts = [];
    this.texts = [];
    this.flash = 0;
    this.shake = 0;
  }

  burst(x, y, n, colors, { speed = 280, life = 0.7, size = 6, emoji = null, layer = 'arena' } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (emoji ? 120 : 0), life, max: life, c: colors[i % colors.length], s: size * (0.5 + Math.random() * 0.5), e: emoji && i < Math.min(n, 8) ? emoji : null, r: (Math.random() - 0.5) * 6, layer });
    }
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
  }

  // ---- the effects kit: sparks, smoke, flares and confetti (on top of the classic dots and emoji) ----
  // sparks: thin bright streaks of light that fly out and slow hard (impacts, kills); `dir` aims them, `spread` fans
  sparks(x, y, n, color, { speed = 420, life = 0.32, dir = null, spread = Math.PI * 2, width = 2.5, layer = 'arena' } = {}) {
    for (let i = 0; i < n; i++) {
      const a = dir == null ? Math.random() * Math.PI * 2 : dir + (Math.random() - 0.5) * spread;
      const v = speed * (0.45 + Math.random() * 0.55);
      const l = life * (0.6 + Math.random() * 0.4);
      this.parts.push({ k: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: l, max: l, c: color, s: width, layer });
    }
    this.cap();
  }

  // smoke: soft puffs that swell, drift up and fade (`color` as 'r,g,b')
  smoke(x, y, n, { color = '255,255,255', size = 16, life = 0.6, speed = 60, alpha = 0.3, layer = 'arena' } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      const l = life * (0.7 + Math.random() * 0.5);
      this.parts.push({ k: 'smoke', x: x + Math.cos(a) * size * 0.3, y: y + Math.sin(a) * size * 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 25, life: l, max: l, c: color, s: size * (0.7 + Math.random() * 0.6), o: alpha, layer });
    }
    this.cap();
  }

  // a flare: a four-pointed star of light that flashes up and is gone (the moment of impact; `color` as 'r,g,b')
  flare(x, y, size, color = '255,255,255', { life = 0.2, layer = 'arena' } = {}) {
    this.parts.push({ k: 'flare', x, y, vx: 0, vy: 0, life, max: life, c: color, s: size, r: Math.random() * 0.8, layer });
    this.cap();
  }

  // confetti: little paper rectangles that burst up, tumble and flutter down
  confetti(x, y, n, colors, { speed = 520, life = 1.6, layer = 'arena' } = {}) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;
      const v = speed * (0.35 + Math.random() * 0.65);
      const l = life * (0.7 + Math.random() * 0.5);
      this.parts.push({ k: 'confetti', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: l, max: l, c: colors[i % colors.length], s: 8 + Math.random() * 6, r: Math.random() * 6, spin: (Math.random() - 0.5) * 14, flip: 7 + Math.random() * 9, wob: Math.random() * 6, layer });
    }
    this.cap();
  }

  cap() {
    if (this.parts.length > 1100) this.parts.splice(0, this.parts.length - 1100);
  }

  // an enemy that was just killed: its emoji pops up, spins and falls away
  corpse(x, y, icon, size, { life = 0.55, grow = 0, spin = null, vy = -260, gravity = true } = {}) {
    this.parts.push({ x, y, vx: (Math.random() - 0.5) * 160, vy, life, max: life, c: '#fff', s: 0, e: icon, size, spin: spin ?? (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 6), grow, ghost: !gravity, r: 0, layer: 'arena' });
  }

  float(txt, x, y, { color = '#ffe14d', size = 26, layer = 'arena', life = 1 } = {}) {
    this.texts.push({ txt, x, y, color, size, life, max: life, layer });
  }

  update(dt) {
    for (const p of this.parts) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.k === 'spark') {
        // (air drag, hard: they shoot out and stop; a little gravity bends them)
        const d = Math.pow(0.015, dt);
        p.vx *= d;
        p.vy = p.vy * d + 220 * dt;
      } else if (p.k === 'smoke') {
        p.vx *= Math.pow(0.15, dt);
        p.vy = p.vy * Math.pow(0.3, dt) - 18 * dt;
      } else if (p.k === 'confetti') {
        // (paper: it flies up, then floats down slowly, swaying)
        p.vx *= Math.pow(0.12, dt);
        p.vy = Math.min(p.vy + 700 * dt, 95);
        p.x += Math.sin((p.max - p.life) * 5 + p.wob) * 50 * dt;
      } else if (p.k !== 'flare') {
        if (!p.ghost) p.vy += 500 * dt;
        p.vx *= Math.pow(0.3, dt);
      }
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const f of this.texts) {
      f.life -= dt;
      // (it jumps up, then settles: fast, slowing)
      f.vy = (f.vy ?? 130) * Math.pow(0.06, dt);
      f.y -= f.vy * dt;
    }
    this.texts = this.texts.filter((f) => f.life > 0);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    this.shake = Math.max(0, this.shake - dt * 50);
  }

  draw(ctx, k, layer) {
    let glow = false;
    for (const p of this.parts) {
      if (p.layer !== layer) continue;
      const a = p.life / p.max;
      if (p.k === 'spark' || p.k === 'flare') {
        glow = true; // (drawn below, as light)
        continue;
      }
      if (p.k === 'smoke') {
        ctx.globalAlpha = p.o * a * a;
        ctx.fillStyle = `rgb(${p.c})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.s * (1 + (1 - a) * 1.8), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (p.k === 'confetti') {
        const age = p.max - p.life;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r + p.spin * age);
        ctx.scale(1, Math.cos(age * p.flip)); // (a flat piece of paper turning over)
        ctx.globalAlpha = Math.min(1, a * 4);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.s / 2, -p.s * 0.3, p.s, p.s * 0.6);
        ctx.restore();
        continue;
      }
      if (p.e && p.size) {
        // a corpse: the enemy itself spinning away, shrinking (or a boss swelling up before it bursts)
        const age = p.max - p.life;
        emo(ctx, k, p.e, p.x, p.y, p.size * (p.grow ? 1 + age * p.grow : 0.4 + 0.6 * a), { rot: (p.spin || 0) * age, alpha: p.grow ? Math.min(1, a * 3) : a });
      } else if (p.e) emo(ctx, k, p.e, p.x, p.y, 18 + p.s * 2, { rot: p.r * (1 - a), alpha: a });
      else {
        ctx.globalAlpha = a;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.s * a + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (glow) {
      // light: sparks and flares add up (a white-hot core where they cross)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const p of this.parts) {
        if (p.layer !== layer || (p.k !== 'spark' && p.k !== 'flare')) continue;
        const a = p.life / p.max;
        if (p.k === 'spark') {
          ctx.globalAlpha = Math.min(1, a * 1.5);
          ctx.strokeStyle = p.c;
          ctx.lineWidth = p.s * (0.35 + a * 0.65);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
          ctx.stroke();
        } else {
          // up in a flash, then shrinking away
          const u = 1 - a;
          const sz = p.s * (u < 0.25 ? 0.4 + (u / 0.25) * 0.6 : 1 - ((u - 0.25) / 0.75) * 0.7);
          ctx.globalAlpha = 1;
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, sz * 0.55);
          g.addColorStop(0, `rgba(${p.c},${0.85 * a})`);
          g.addColorStop(1, `rgba(${p.c},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, sz * 0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(255,255,255,${a})`;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.r);
          for (let i = 0; i < 2; i++) {
            const w = sz * (i ? 0.06 : 0.08);
            const h = sz * (i ? 0.7 : 1);
            ctx.beginPath();
            ctx.moveTo(-h, 0);
            ctx.lineTo(0, -w);
            ctx.lineTo(h, 0);
            ctx.lineTo(0, w);
            ctx.closePath();
            ctx.fill();
            ctx.rotate(Math.PI / 2);
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }
    for (const f of this.texts) {
      if (f.layer !== layer) continue;
      // (it pops in, overshooting a little, and fades out at the end)
      const age = f.max - f.life;
      const pop = age < 0.16 ? Math.max(0.3, easeOutBack(age / 0.16)) : 1;
      ctx.globalAlpha = Math.min(1, (f.life / f.max) * 2.5);
      text(ctx, f.txt, f.x, f.y, f.size * pop, { color: f.color });
    }
    ctx.globalAlpha = 1;
  }
}
