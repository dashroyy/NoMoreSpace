// The Emojii Game 2. The match screen: runs your own arena (it reacts to the mouse instantly), keeps it in step
// with the server's clock, sends attacks and a little picture of it to everybody else, and draws the whole screen.
/* global EmojiRules */
import { store, socket, send, serverNow, player, smoothMini, saved } from './net.js';
import * as S from './sound.js';
import { layout, useField, backdrop, drawArena, drawArenaOverlay, drawMini, drawWideStage, drawFieldEdges, panel, emo, sticker, text, Fx, FONT, PIXEL, THEMES, themeFor } from './render.js';
import * as Book from './book.js';

const R = EmojiRules;
// the field: the usual one, or (🖥️ Big Screen) the widescreen one (see setWide)
let FIELD = R.FIELD;
let AREA = R.AREA;
let wide = false;

const TARGETS = [
  { mode: 'random', icon: '🎲', name: 'Random' },
  { mode: 'leader', icon: '👑', name: 'Leader' },
  { mode: 'revenge', icon: '😤', name: 'Revenge' },
  { mode: 'weakest', icon: '🩹', name: 'Weakest' },
];
const BURST_COLORS = {
  poo: ['#8b5a2b', '#c68642', '#ffd27f'],
  germ: ['#7dff8a', '#3ed16a', '#d6ffb0'],
  ghost: ['#ffffff', '#d8e6ff', '#b9c8ff'],
  invader: ['#c77dff', '#9d4edd', '#ffd6ff'],
  ufo: ['#5ee6ff', '#c0f6ff', '#ffe14d'],
  aub: ['#9d4edd', '#c77dff', '#7dff8a'],
  bomb: ['#ff9f1c', '#ff4d4d', '#ffe14d'],
  bee: ['#ffd23f', '#fff3a0', '#ffffff'],
  butterfly: ['#ff9ad9', '#7fe0ff', '#ffffff'],
  rock: ['#c9c9d6', '#8d8d9c', '#ffffff'],
  mine: ['#ff4d6d', '#ffe14d', '#ffffff'],
  puffer: ['#ffd28a', '#ffe9b0', '#ffffff'],
  squid: ['#ff7ad9', '#c9a0ff', '#ffffff'],
  snake: ['#7ee06b', '#c8ff9a', '#ffe15a'],
  snowman: ['#ffffff', '#cfe8ff', '#ff8a3c'],
  penguin: ['#2b2f45', '#ffffff', '#ffb52e'],
  flake: ['#e6faff', '#9fe8ff', '#ffffff'],
  boss: ['#ff5ab4', '#ffe14d', '#ffffff', '#5ee6ff'],
  you: ['#ffe14d', '#ff9f1c', '#ffffff'],
  loot: ['#b46bff', '#4da6ff', '#ffc83d', '#ffffff'],
};

let canvas;
let ctx;
let L = null;
let dpr = 1;
let running = false;
let arena = null;
let fx = new Fx();
let screenFx = new Fx();
let banner = null;
let warn = null;
let rings = [];
let warpT = 0;
let stageWipe = null; // a sweep of light in the stage's colour when a stage starts
let redFlash = 0; // the screen flashes red when you are hit // seconds of warp speed left (a new round)
const hud = { score: 0, coins: 0, coinBump: 0, scoreBump: 0, broken: [], multPop: 0, multLost: 0 };
const MULT_COLORS = { 1: '#9a92c4', 1.5: '#7dffb0', 2: '#5ee6ff', 3: '#ffe14d', 4: '#ff9f4a', 5: '#ff5ab4' }; // the panel's own animations
let slashes = []; // the Ninja's dash cut
let hitStop = 0; // a crit freezes the arena for a few hundredths of a second
let slowmo = 0; // seconds of slow motion left (specials, a boss going down)
let punch = 0; // the camera punches in, then settles
let beamsUp = []; // columns of light straight up (the Super Punch, level-ups, chests, relics)
let bolts = []; // the Storm Cloud's lightning (and a Thunderbolt's)
let reel = null; // a lucky box spinning: { items, luck, last } (the arena's own spin says how far it has got)
let modeWas = null; // the lucky mode we were in last frame (a Mega Burger, a Rainbow Rush), to hear it start and stop
let aubWas = false; // an aubergine was after you last frame (a new one laughs)
let loot = null; // a loot box 📦 being opened at the side of the screen (see openLoot)
let synFx = null; // a synergy: its two pictures fly together
let rageTint = 0; // the arena flushes red when a boss gets angry
const combo = { n: 0, pop: 0 }; // the combo counter's own animation
const RARITY_RGB = { common: '127,216,255', rare: '199,125,255', legendary: '255,210,63' };
let beams = [];
let emotes = [];
let hits = []; // clickable places this frame: { x, y, w, h, fn }
let tiles = new Map(); // player id -> rect (virtual px) of their tile this frame
const pointer = { vx: 0, vy: 0, ax: FIELD.w / 2, ay: FIELD.h * 0.8, touch: false, inArena: false };
let wantFire = false;
let wantSpecial = false;
let wantBuy = null; // a shop slot bought with Q W E R T Y
let wantPick = null; // an upgrade card taken with 1 2 3
let wantBomb = false; // a smart bomb (X, or the middle mouse button)
let wantStrike = false; // ⚡ a strike for the timing game (click, Space or Z: see R.BEAT)
const SHOP_KEYS = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY'];
let lastSnap = 0;
let lastT = 0;
let lastTick = -1;
let watching = null; // when you are out (or only watching): whose arena fills the middle
let applied = ''; // the server phase we have already applied to the arena
// 📺 the Big view (V, or the 📺 button): the normal game look, your arena big and the others as a scoreboard; the
// Party view (the default) shows everybody's arena around yours. Remembered on the device.
let bigView = saved.get('view') === 'big';
let onExit = () => {};

export function initGame({ el, exit }) {
  canvas = el;
  ctx = canvas.getContext('2d');
  onExit = exit;
  window.addEventListener('resize', resize);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKey);
  document.body.classList.toggle('big-view', bigView);
  const vb = document.querySelector('#view');
  if (vb) {
    vb.textContent = bigView ? '👥' : '📺';
    vb.addEventListener('click', toggleView);
  }

  socket.on('incoming', ({ kind, n, dur, from }) => {
    if (arena && arena.alive) arena.applyAttack(kind, n, from, dur);
  });
  socket.on('zap', ({ from, to, kind }) => beams.push({ from, to, kind, t: 0 }));
  socket.on('bonus', ({ score, why, of }) => {
    if (!arena) return;
    arena.addScore(score, true);
    if (why === 'ko') {
      Book.knockout();
      const who = player(of);
      showBanner({ text: 'KNOCKOUT!', sub: who ? `You finished off ${who.name} · +${score}` : `+${score}`, icon: '⭐', color: '#ffe14d', life: 2.2 });
      S.sfx('chime');
    }
  });
  socket.on('emote', ({ id, emote }) => emotes.push({ id, emote, t: 0 }));
  socket.on('phase', () => sync());
}

export function startGame() {
  running = true;
  resize();
  lastT = performance.now();
  requestAnimationFrame(frame);
}

export function stopGame() {
  running = false;
  S.overlay(null);
  S.score(null);
}

export const gameRunning = () => running;

function resize() {
  if (!canvas) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  L = layout(w, h, bigView || wide, wide);
}

// 🖥️ Big Screen: this match is played on the widescreen field (it is the whole screen; on a phone held upright it
// is drawn like the Big view)
function setWide(on) {
  if (on === wide) return;
  wide = on;
  FIELD = on ? R.WIDE_FIELD : R.FIELD;
  AREA = on ? R.WIDE_AREA : R.AREA;
  useField(on);
  document.body.classList.toggle('wide', on);
  document.body.classList.toggle('big-view', bigView || on);
  pointer.ax = FIELD.w / 2;
  pointer.ay = FIELD.h * 0.8;
  resize();
}

export function toggleView() {
  if (wide) return; // (Big Screen is already as big as it goes)
  bigView = !bigView;
  saved.set('view', bigView ? 'big' : 'party');
  document.body.classList.toggle('big-view', bigView);
  resize();
  S.sfx('click');
  const b = document.querySelector('#view');
  if (b) b.textContent = bigView ? '👥' : '📺';
  if (arena) fx.float(bigView ? '📺 BIG VIEW' : '👥 PARTY VIEW', FIELD.w / 2, FIELD.h * 0.4, { color: '#ffe14d', size: 40, life: 1.2 });
}

// ---------------------------------------------------------------------------
// Keeping the arena in step with the server
// ---------------------------------------------------------------------------
export function sync() {
  const st = store.state;
  if (!st) return;
  const you = st.you || {};
  const ph = st.phase;
  setWide(ph !== 'lobby' && !!st.wide);
  if (ph === 'lobby') {
    arena = null;
    applied = '';
    return;
  }
  if (you.spectator) {
    arena = null;
    return;
  }
  // a fresh arena for a fresh match (or after coming back to the page mid-match)
  if (!arena || (ph === 'countdown' && applied !== 'countdown')) {
    const meP = player(store.me);
    arena = new R.Arena({ hero: meP?.hero || 'classic', name: meP?.name || '', mutator: st.mutator, classic: !!st.classic, nightmare: !!st.nightmare, wide: !!st.wide, loot: lootChance() });
    arena.hat = meP?.hat || null; // (just for looks)
    Book.begin(arena, `${st.code}:${st.seed}`); // (📒 this game counts towards the Sticker Book as it goes)
    stickerCards = [];
    fx = new Fx();
    bolts = [];
    reel = null;
    loot = null;
    modeWas = null;
    S.overlay(null);
    synFx = null;
    rageTint = 0;
    rings = [];
    // the panel's animations and the time-bending effects start fresh too
    hud.score = 0;
    hud.coins = 0;
    hud.broken = [];
    warpT = 0;
    redFlash = 0;
    slowmo = 0;
    hitStop = 0;
    punch = 0;
    banner = null;
    warn = null;
    watching = null;
    if (meP && !meP.alive) {
      arena.alive = false;
      arena.phase = 'dead';
    }
  }
  const key = `${ph}:${st.round}`;
  if (key === applied) return;
  applied = ph === 'countdown' ? 'countdown' : key;
  const a = arena;
  const round = R.ROUNDS[st.round];
  const plan = st.nightmare
    ? R.nightmarePlan(st.round, st.tier ?? st.round)
    : st.seed && !st.classic
      ? R.planRound(st.seed, st.roundIdx, st.round, st.tier ?? st.round)
      : R.classicPlan(st.round, st.tier ?? st.round);
  if (ph === 'countdown') {
    const mut = R.MUTATORS[st.mutator];
    if (st.nightmare) showBanner({ text: 'NIGHTMARE', sub: 'Only the dot can be hit · ✨ graze for 💣', icon: '💀', life: 3.5, color: '#ff4d6d', font: PIXEL, size: 40 });
    else if (st.classic) showBanner({ text: 'CLASSIC', sub: 'Catch 🆙 · click for a 💣', icon: '🕹️', life: 3.5, color: '#7dffb0', font: PIXEL, size: 40 });
    else if (st.wide && !mut) showBanner({ text: 'BIG SCREEN', sub: 'The whole screen is your battlefield', icon: '🖥️', life: 3.5, color: '#ffe14d' });
    else showBanner(mut ? { text: mut.name.toUpperCase(), sub: mut.text, icon: mut.icon, life: 3.5, color: '#7dffb0' } : { text: 'GET READY', sub: 'Move with the mouse · your weapons fire by themselves', icon: R.HEROES[a.hero].icon, life: 3.5, color: '#ffe14d' });
    S.score({ style: st.classic ? 'chipbreak' : 'intro', round: 0, roundIdx: 0 });
  } else if (ph === 'wave') {
    if (a.alive) {
      if (a.cards) a.autoPick();
      a.startRound(st.round, st.tier ?? st.round, plan);
    }
    const grace = st.roundIdx === 0 && st.rounds.length > 3;
    const th = themeFor(st.round, plan.look);
    // a stage card in the stage's own colours (and its own music)
    showBanner({ text: `STAGE ${st.roundIdx + 1}`, sub: grace ? `${round.name} · 🕊️ no sabotage yet` : round.name, icon: th.decor[0], life: 2.8, color: th.accent, ...(st.classic ? { font: PIXEL, size: 44 } : {}) });
    stageWipe = { t: 0, color: th.accent };
    // (Classic: all 8-bit, a little faster every stage; Nightmare: darker and faster still)
    S.score(st.classic ? { style: st.nightmare ? 'nightwave' : 'chip', round: st.round, roundIdx: st.roundIdx, climb: true } : { style: round.music || 'wave', round: st.round, roundIdx: st.roundIdx, variant: plan.music });
    S.stinger('round');
    warpT = 1.1;
  } else if (ph === 'boss') {
    if (a.alive && (a.phase === 'wave' || a.phase === 'break')) {
      if (a.phase === 'break' || a.round !== st.round) a.startRound(st.round, st.tier ?? st.round, plan);
      a.startBoss();
    }
    if (st.classic) S.score({ style: R.BOSSES[round.boss].final ? 'chipfinal' : st.nightmare ? 'nightboss' : 'chipboss', round: st.round, roundIdx: st.roundIdx, urgent: true, climb: true });
    else S.score({ style: R.BOSSES[round.boss].final ? 'final' : 'boss', boss: round.boss, round: st.round, roundIdx: st.roundIdx, urgent: true, variant: plan.music });
  } else if (ph === 'cleared') {
    /* the moment between the boss and the break */
  } else if (ph === 'break') {
    if (a.alive && a.phase !== 'break') a.startBreak();
    if (a.alive) {
      if (st.classic) showBanner({ text: 'CLEARED!', sub: st.roundIdx + 1 < (st.rounds?.length || 6) ? 'Next stage coming up' : 'That was the last one!', icon: st.nightmare ? '💀' : '🕹️', life: 2.4, color: '#7dffb0', font: PIXEL, size: 44 });
      else showBanner({ text: 'ROUND CLEARED', sub: 'Pick upgrades · shop at the bottom', icon: '🎉', life: 2.4, color: '#7dffb0', ...(wide ? { y: 720 } : {}) }); // (🖥️ under the big cards, not on them)
    }
    S.score({ style: st.classic ? 'chipbreak' : 'break', round: st.round, roundIdx: st.roundIdx });
  } else if (ph === 'ended') {
    a.finish();
    S.score(null);
  }
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------
function toVirtual(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left - L.ox) / L.scale, y: (e.clientY - r.top - L.oy) / L.scale };
}

function onMove(e) {
  if (!L) return;
  const v = toVirtual(e);
  pointer.vx = v.x;
  pointer.vy = v.y;
  pointer.touch = e.pointerType === 'touch';
  const A = L.arena;
  let ax = (v.x - A.x) / A.s;
  let ay = (v.y - A.y) / A.s;
  pointer.inArena = ax >= -40 && ax <= FIELD.w + 40 && ay >= -40 && ay <= AREA.h + 40;
  if (pointer.touch) ay -= 90; // keep the face above the finger
  if (pointer.inArena) {
    pointer.ax = Math.max(0, Math.min(FIELD.w, ax));
    pointer.ay = Math.max(0, Math.min(AREA.h, ay));
  }
}

function onDown(e) {
  S.unlock();
  onMove(e);
  const v = toVirtual(e);
  if (e.button === 2) {
    wantSpecial = true;
    return;
  }
  if (e.button === 1) {
    wantBomb = true;
    e.preventDefault();
    return;
  }
  for (const h of hits) {
    if (v.x >= h.x && v.x <= h.x + h.w && v.y >= h.y && v.y <= h.y + h.h) {
      h.fn();
      return;
    }
  }
  if (pointer.inArena && !pointer.touch) wantFire = true;
  if (pointer.inArena) wantStrike = true; // (on a phone: tap as a ring closes)
}

function onKey(e) {
  if (!running || e.target.closest?.('input,textarea')) return;
  if (e.code === 'Space') {
    wantFire = true;
    if (!e.repeat) wantStrike = true;
    e.preventDefault();
  }
  if (e.repeat) return; // holding a key down must not buy twice
  if (e.code === 'KeyZ') wantStrike = true; // (a strike only: it never fires your power-up)
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyF') wantSpecial = true;
  if (e.code === 'KeyX') wantBomb = true;
  if (e.code === 'KeyV') toggleView();
  const card = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code);
  if (card >= 0) wantPick = card % 3;
  const slot = SHOP_KEYS.indexOf(e.code);
  if (slot >= 0) wantBuy = slot;
  if (e.code === 'Tab') {
    // cycle whom your attacks go to
    e.preventDefault();
    const me = player(store.me);
    const i = TARGETS.findIndex((x) => x.mode === me?.targetMode);
    setTarget({ mode: TARGETS[(i + 1) % TARGETS.length].mode });
  }
}

function setTarget(t) {
  S.sfx('click');
  send('target', t).catch(() => {});
}

// ---------------------------------------------------------------------------
// The arena's own news: sounds, effects, and what the server needs to hear
// ---------------------------------------------------------------------------
function showBanner(b) {
  banner = { max: b.life, ...b };
}

function handle(e) {
  const a = arena;
  Book.note(e);
  switch (e.type) {
    case 'sfx':
      S.sfx(e.name, e.x, e.name === 'kill' ? a.chain : e.name.startsWith('beat') ? a.beatCombo || 0 : 0);
      break;
    case 'attack':
      send('attack', { kind: e.kind, n: e.n, dur: e.dur, via: e.via }).catch(() => {});
      if (e.via !== 'streak' && e.via !== 'bounce') fx.float(`${R.POWERS[e.kind].icon} SENT!`, a.player.x, a.player.y - 70, { color: '#ff8fb1', size: 30 });
      break;
    case 'ko':
      send('ko').catch(() => {});
      fx.burst(a.player.x, a.player.y, 30, BURST_COLORS.you, { speed: 420, emoji: '💫' });
      fx.flare(a.player.x, a.player.y, 240, '255,120,120', { life: 0.35 });
      fx.smoke(a.player.x, a.player.y, 8, { color: '60,50,70', size: 28, life: 1.4, speed: 120, alpha: 0.4 });
      showBanner({ text: 'KNOCKED OUT', sub: `by ${hitIcon(e.by, a)} · score ${a.score.toLocaleString('en-US')}`, icon: '😵', color: '#ff8a8a', life: 3.5 });
      S.sfx('laugh');
      S.stinger('ko');
      S.score({ style: a.classic ? 'chipbreak' : 'break', round: a.round, roundIdx: store.state.roundIdx }); // quiet music while you watch
      break;
    case 'bossDown':
      slowmo = 0.8;
      punch = 1.4;
      send('boss-down').catch(() => {});
      S.stinger('victory');
      {
        // the boss swells up, then bursts into a shower of confetti
        const def = R.BOSSES[e.boss];
        const bx = a.lastBossX ?? FIELD.w / 2;
        const by = a.lastBossY ?? 200;
        fx.corpse(bx, by, def.icon, def.size, { life: 0.7, grow: 0.9, spin: 0.6, vy: 0, gravity: false });
        for (const [d, c] of [[0, '255,225,77'], [0.12, '255,122,217'], [0.24, '94,230,255']]) rings.push({ x: bx, y: by, r0: 40, r1: 420, life: 0.8 + d, max: 0.8 + d, color: c });
        fx.burst(bx, by, 24, ['#ffe14d', '#ff7ad9', '#5ee6ff', '#7dffb0'], { speed: 620, life: 1.3, size: 8, emoji: '🎉' });
        fx.burst(bx, by, 10, ['#fff'], { speed: 420, life: 1.2, emoji: '⭐' });
        // a white-hot flash, a starburst of sparks, a cloud of smoke and a storm of confetti
        fx.flare(bx, by, 460, '255,240,200', { life: 0.45 });
        fx.sparks(bx, by, 40, '#ffe14d', { speed: 980, life: 0.7, width: 4 });
        fx.sparks(bx, by, 20, '#ffffff', { speed: 760, life: 0.5, width: 3 });
        fx.smoke(bx, by, 10, { size: 46, life: 1.3, speed: 180, alpha: 0.22 });
        fx.confetti(bx, by, 80, ['#ffe14d', '#ff7ad9', '#5ee6ff', '#7dffb0', '#ffffff'], { speed: 820, life: 2.6 });
      }
      S.score({ style: a.classic ? 'chipbreak' : 'break', round: a.round, roundIdx: store.state.roundIdx }); // a victory lap
      showBanner({ text: 'BOSS DOWN!', sub: `+${(R.SCORE.boss * (a.round + 1)).toLocaleString('en-US')}`, icon: '🏆', color: '#ffe14d', life: 2.6 });
      screenFx.flash = 1;
      break;
    case 'boss': {
      const def = R.BOSSES[e.boss];
      // the old arcade warning: a huge something is approaching fast
      const twists = (e.mods || []).map((m) => R.BOSS_MODS[m]).filter(Boolean);
      showBanner({ text: def.name, sub: twists.length ? twists.map((m) => `${m.icon} ${m.name}`).join(' · ') : 'IS APPROACHING FAST!', icon: def.icon, color: def.color || '#ff7ab6', life: twists.length ? 3.8 : 3.2, size: 58 });
      warn = { text: '⚠  WARNING  ⚠', life: 2.8 };
      if (e.boss === 'aubergine') setTimeout(() => S.sfx('laugh'), 900);
      S.stinger('boss');
      S.sfx(`voice_${e.boss}`);
      break;
    }
    case 'hurt': {
      redFlash = 1;
      S.muffle(0.45);
      // say what hit you, so a hit never feels random
      const icon = hitIcon(e.by, a);
      fx.float(`${icon} OUCH!`, a.player.x, a.player.y - 70, { color: '#ff6b81', size: 32, life: 1.1 });
      if (e.saved) {
        // 🛟 (the Warm-up) that would have been your last heart: a lifebuoy catches you instead
        rings.push({ x: a.player.x, y: a.player.y, r0: 30, r1: 150, life: 0.6, max: 0.6, color: '125,255,176' });
        fx.flare(a.player.x, a.player.y, 150, '125,255,176', { life: 0.25 });
        fx.float('🛟 SAVED!', a.player.x, a.player.y - 120, { color: '#7dffb0', size: 44, life: 1.5 });
        S.sfx('shield', a.player.x);
        break;
      }
      if (e.hearts === 1) showBanner({ text: 'LAST HEART!', sub: a.safeRound() ? '🛟 You are safe in the Warm-up' : a.nightmare ? 'Beat a boss without a hit for ❤️' : a.classic ? 'High-five 👋 to heal' : 'High-five 👋 to heal · buy ❤️ with a key', icon: '💔', color: '#ff6b81', life: 2.2, y: FIELD.h * 0.3 });
      hud.broken.push({ i: a.hearts, t: 0 }); // the heart you lost breaks in the panel
      fx.burst(a.player.x, a.player.y, 10, ['#ff4d6d', '#ffd0d8'], { speed: 300 });
      fx.flare(a.player.x, a.player.y, 140, '255,70,100', { life: 0.22 });
      fx.sparks(a.player.x, a.player.y, 14, '#ff6b81', { speed: 560, life: 0.3, width: 3 });
      break;
    }
    case 'shake':
      fx.shake = Math.max(fx.shake, e.n);
      break;
    case 'flash':
      screenFx.flash = 1;
      break;
    case 'refill':
      // 🛟 the Warm-up is over: every heart back (said on the ROUND CLEARED banner: the upgrade cards cover the field)
      if (banner) banner.sub = '❤️ Every heart is back!';
      else showBanner({ text: 'FULL HEARTS', sub: 'Every heart is back!', icon: '❤️', life: 2.4, color: '#7dffb0' });
      break;
    case 'shieldPop':
      rings.push({ x: a.player.x, y: a.player.y, r0: 30, r1: 120, life: 0.5, max: 0.5, color: '120,220,255' });
      fx.sparks(a.player.x, a.player.y, 16, '#9be7ff', { speed: 520, life: 0.35, width: 3 });
      fx.flare(a.player.x, a.player.y, 130, '120,220,255', { life: 0.2 });
      // say so when the shield has just saved your multiplier
      if (e.mult > 1) fx.float(`🛡️ ×${e.mult} SAVED!`, a.player.x, a.player.y - 90, { color: '#9be7ff', size: 30, life: 1.3 });
      break;
    case 'levelUp':
      fx.float(`LEVEL ${e.level}!`, a.player.x, a.player.y - 60, { color: '#7dffb0', size: 32, life: 1.3 });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 160, life: 0.6, max: 0.6, color: '125,255,176' });
      beamsUp.push({ x: a.player.x, y: a.player.y, life: 0.55, max: 0.55, color: '125,255,176', w: 44 }); // a pillar of light
      fx.sparks(a.player.x, a.player.y, 16, '#7dffb0', { speed: 640, life: 0.45, dir: -Math.PI / 2, spread: 1.4 });
      S.stinger('level');
      break;
    case 'picked': {
      const c = e.card;
      const def = c.kind === 'weapon' ? R.WEAPONS[c.id] : c.kind === 'evolve' ? R.EVOLUTIONS[c.id] : c.kind === 'relic' ? R.RELICS[c.id] : c.kind === 'pact' ? R.PACTS[c.id] : R.PASSIVES[c.id];
      fx.burst(a.player.x, a.player.y, 16, ['#ffe14d', '#ffffff'], { emoji: def?.icon || '✨' });
      break;
    }
    case 'chestDrop': {
      // the boss drops a treasure chest
      const rar = R.RARITY[e.rarity] || R.RARITY.common;
      rings.push({ x: e.x, y: e.y, r0: 20, r1: 220, life: 0.6, max: 0.6, color: RARITY_RGB[e.rarity] || RARITY_RGB.common });
      fx.float('🧰 TREASURE!', e.x, e.y - 70, { color: rar.color, size: 36, life: 1.8 });
      S.sfx('chestdrop', e.x);
      break;
    }
    case 'chest': {
      // it bursts open: light in the colour of its rarity, coins and sparkles
      const rar = R.RARITY[e.rarity] || R.RARITY.common;
      const rgb = RARITY_RGB[e.rarity] || RARITY_RGB.common;
      for (const [d, c] of [[0, rgb], [0.15, '255,255,255'], [0.3, rgb]]) rings.push({ x: e.x, y: e.y, r0: 20, r1: 360, life: 0.7 + d, max: 0.7 + d, color: c });
      fx.burst(e.x, e.y, 20, [rar.color, '#ffffff', '#ffe14d'], { speed: 540, life: 1.1, size: 7, emoji: '✨' });
      fx.confetti(e.x, e.y, e.rarity === 'legendary' ? 70 : e.rarity === 'rare' ? 45 : 25, [rar.color, '#ffffff', '#ffe14d'], { speed: 700, life: 2 });
      fx.flare(e.x, e.y, 260, rgb, { life: 0.35 });
      beamsUp.push({ x: e.x, y: e.y, life: 1, max: 1, color: rgb, w: 80 });
      fx.float(`${rar.name} CHEST!`, e.x, e.y - 90, { color: rar.color, size: 40, life: 1.8 });
      if (e.rarity !== 'common') {
        punch = 1.2;
        screenFx.flash = e.rarity === 'legendary' ? 1 : 0.5;
      }
      S.stinger(e.rarity === 'common' ? 'level' : 'victory');
      break;
    }
    case 'relic': {
      const d = R.RELICS[e.id];
      if (!d) break;
      const rar = R.RARITY[d.rarity];
      const rgb = RARITY_RGB[d.rarity];
      showBanner({ text: d.name.toUpperCase(), sub: d.desc, icon: d.icon, color: rar.color, life: 2.6, size: 46, y: a.phase === 'break' ? FIELD.h * 0.8 : undefined });
      fx.burst(a.player.x, a.player.y, 14, [rar.color, '#ffffff'], { speed: 420, emoji: d.icon });
      fx.confetti(a.player.x, a.player.y, d.rarity === 'legendary' ? 60 : 30, [rar.color, '#ffffff', '#ffe14d'], { speed: 640, life: 1.8 });
      fx.flare(a.player.x, a.player.y, 200, rgb, { life: 0.3 });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 240, life: 0.7, max: 0.7, color: rgb });
      beamsUp.push({ x: a.player.x, y: a.player.y, life: 0.8, max: 0.8, color: rgb, w: 64 });
      hud.relicPop = { id: e.id, t: 0 };
      S.sfx('relic');
      break;
    }
    case 'pact': {
      // a deal is struck: the screen goes red, and something laughs
      const d = R.PACTS[e.id];
      if (!d) break;
      showBanner({ text: `${d.name.toUpperCase()}!`, sub: `${d.good}  ·  ${d.bad}`, icon: '😈', color: '#ff4d6d', life: 2.8, size: 46, y: a.phase === 'break' ? FIELD.h * 0.8 : undefined });
      rageTint = Math.max(rageTint, 0.8);
      fx.burst(a.player.x, a.player.y, 30, ['#ff2a4a', '#2b0010', '#ff9a00'], { speed: 400, emoji: '🔥' });
      rings.push({ x: a.player.x, y: a.player.y, r0: 260, r1: 10, life: 0.6, max: 0.6, color: '255,42,74' });
      hud.relicPop = { id: `pact:${e.id}`, t: 0 };
      S.sfx('pact');
      break;
    }
    case 'synergy':
      synFx = { id: e.id, t: 0, low: a.phase === 'break' || !!a.cards };
      S.sfx('synergy');
      break;
    case 'erupt':
      // the Volcano: a burst of fire where an enemy died
      fx.burst(e.x, e.y, 6, ['#ff5a1f', '#ffb347', '#ffe14d'], { speed: 240, size: 6, life: 0.5 });
      if (fx.parts.length < 600) fx.parts.push({ x: e.x, y: e.y, vx: 0, vy: -70, life: 0.45, max: 0.45, c: '#fff', s: 14, e: '🔥', r: 0, layer: 'arena' });
      rings.push({ x: e.x, y: e.y, r0: 10, r1: 72, life: 0.3, max: 0.3, color: '255,120,40' });
      S.sfx('rocketboom', e.x);
      break;
    case 'strike':
      // the Storm Cloud: a bolt from the sky
      bolts.push({ x: e.x, y: e.y, life: 0.28, max: 0.28, pts: boltPath(e.x, e.y) });
      fx.burst(e.x, e.y, 10, ['#bfe8ff', '#ffffff'], { speed: 280, size: 5, life: 0.4 });
      S.sfx('zap', e.x);
      break;
    case 'teddy':
      fx.float('🧸 SHRUGGED OFF!', e.x, e.y - 70, { color: '#ffd9a0', size: 30, life: 1.2 });
      rings.push({ x: e.x, y: e.y, r0: 30, r1: 140, life: 0.5, max: 0.5, color: '255,217,160' });
      break;
    case 'reborn':
      // the Phoenix Egg hatches
      showBanner({ text: 'REBORN!', sub: 'The Phoenix Egg hatched: 2 hearts', icon: '🐣', color: '#ffd23f', life: 2.8 });
      screenFx.flash = 1;
      slowmo = 0.6;
      punch = 1.4;
      redFlash = 0;
      for (const [d, c] of [[0, '255,210,63'], [0.15, '255,255,255'], [0.3, '255,140,60']]) rings.push({ x: e.x, y: e.y, r0: 20, r1: 420, life: 0.8 + d, max: 0.8 + d, color: c });
      fx.burst(e.x, e.y, 40, ['#ffd23f', '#ff9f1c', '#ffffff'], { speed: 540, life: 1.2, emoji: '🔥' });
      beamsUp.push({ x: e.x, y: e.y, life: 1.1, max: 1.1, color: '255,210,63', w: 96 });
      S.stinger('ascend');
      break;
    case 'pong':
      fx.float(`🏓 ${R.POWERS[e.kind]?.icon || ''} RETURNED!`, e.x, e.y - 70, { color: '#9be7ff', size: 30, life: 1.3 });
      S.sfx('boing', e.x);
      break;
    case 'eat':
      fx.burst(e.x, e.y, 4, ['#b98bff', '#ffffff'], { speed: 120, size: 4, life: 0.35 });
      break;
    case 'shrine': {
      const [label, col] = { relic: ['✨ BLESSED!', '#ffd23f'], gifts: ['🎁 GIFTS!', '#ff9ad9'], heal: ['❤️ HEALED!', '#ff6b81'], nothing: ['🙃 NOTHING...', '#b0a8d0'] }[e.gift] || ['⛩️', '#fff'];
      fx.float(label, e.x, e.y - 80, { color: col, size: 36, life: 1.6 });
      if (e.gift !== 'nothing') {
        rings.push({ x: e.x, y: e.y, r0: 20, r1: 240, life: 0.6, max: 0.6, color: '255,180,90' });
        fx.burst(e.x, e.y, 22, ['#ffb35a', '#ffe14d', '#ffffff'], { speed: 360, emoji: '✨' });
        beamsUp.push({ x: e.x, y: e.y, life: 0.7, max: 0.7, color: '255,180,90', w: 60 });
      } else S.sfx('laugh');
      break;
    }
    case 'enraged':
      // the boss gets angry: it swells, the sky flushes red, shockwaves roll out
      if (a.boss) a.boss.pop = 1;
      for (const [d, c] of [[0, '255,48,48'], [0.12, '255,150,60'], [0.24, '255,48,48']]) rings.push({ x: e.x, y: e.y, r0: 40, r1: 560, life: 0.6 + d, max: 0.6 + d, color: c });
      fx.burst(e.x, e.y, 24, ['#ff3030', '#ff9f1c', '#2b0000'], { speed: 460, emoji: '💢' });
      fx.shake = Math.max(fx.shake, 20);
      rageTint = 1;
      S.duck(0.4);
      if (a.boss && a.boss.id === 'aubergine') S.sfx('laugh');
      break;
    case 'bought':
      fx.float(`-🪙${e.price}`, a.player.x, FIELD.h - 20, { color: '#ffe14d', size: 26 });
      fx.burst(a.player.x, FIELD.h + 40, 12, ['#ffe14d', '#ffffff'], { emoji: R.POWERS[e.item].icon });
      break;
    case 'spin':
      // a lucky box: a reel of what you might get, ending on what you did get
      reel = makeReel(e.item, e.luck);
      break;
    case 'power': {
      const def = R.POWERS[e.kind];
      hud.powerPop = 1;
      if (e.big) {
        // a big win: it bursts out of the box
        showBanner({ text: def.name.toUpperCase() + '!', icon: def.icon, life: 1.6, color: e.kind === 'unicorn' ? '#ff9af0' : e.kind === 'thunder' ? '#ffe14d' : '#ffb347', size: 60 });
        fx.burst(a.player.x, a.player.y - 60, 30, ['#ffe14d', '#ff9af0', '#7fe0ff', '#ffffff'], { speed: 420, emoji: def.icon });
        rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 190, life: 0.45, max: 0.45, color: '255,225,77' });
      } else fx.float(`${def.icon} ${def.name.toUpperCase()}!`, a.player.x, a.player.y - 70, { color: def.attack ? '#ff8fb1' : '#9be7ff', size: 30, life: 1.4 });
      break;
    }
    case 'mode': {
      // a Mega Burger or a Rainbow Rush starts: its own music, and you light up
      const giant = e.kind === 'burger';
      showBanner({ text: giant ? 'MEGA!' : 'RAINBOW RUSH!', icon: giant ? '🍔' : '🦄', life: 1.4, color: giant ? '#ffb347' : '#ff9af0', size: 64 });
      fx.burst(e.x, e.y, 40, giant ? ['#ffb347', '#ffe14d', '#ff5a1f'] : ['#ff5a5a', '#ffb347', '#ffe14d', '#7dffb0', '#7fe0ff', '#b98bff'], { speed: 520, size: 8 });
      rings.push({ x: e.x, y: e.y, r0: 20, r1: 260, life: 0.5, max: 0.5, color: giant ? '255,180,71' : '255,154,240' });
      fx.shake = Math.max(fx.shake, giant ? 18 : 8);
      S.sfx(giant ? 'grow' : 'rush');
      break;
    }
    case 'lootIn':
      // a loot box 📦 flies in: a flash where it comes from, and a nudge to go and get it
      rings.push({ x: e.x, y: e.y, r0: 10, r1: 110, life: 0.45, max: 0.45, color: '180,107,255' });
      fx.float('📦 GRAB IT!', e.x < FIELD.w / 2 ? 150 : FIELD.w - 150, e.y - 70, { color: '#d9b8ff', size: 30, life: 1.4 });
      break;
    case 'loot':
      openLoot(e);
      break;
    case 'jackpot':
      showBanner({ text: 'JACKPOT!', icon: '💰', life: 1.4, color: '#ffe14d', size: 60 });
      fx.burst(e.x, e.y, 26, ['#ffe14d', '#ffd23f', '#ffffff'], { speed: 460, emoji: '🪙' });
      S.sfx('jackpot');
      break;
    case 'bolt':
      // a Thunderbolt strikes: a great jagged bolt down the whole lane
      bolts.push({ x: e.x, y: FIELD.h, life: 0.45, max: 0.45, pts: boltPath(e.x, FIELD.h), gold: true });
      bolts.push({ x: e.x, y: FIELD.h, life: 0.3, max: 0.3, pts: boltPath(e.x, FIELD.h), gold: true });
      fx.burst(e.x, a.player.y, 18, ['#ffe14d', '#ffffff'], { speed: 380, size: 6, life: 0.5 });
      redFlash = Math.max(redFlash, e.hit ? 0.5 : 0);
      punch = Math.max(punch, 0.6);
      if (!e.hit) fx.float('⚡ DODGED!', a.player.x, a.player.y - 70, { color: '#7dffb0', size: 34, life: 1.3 });
      break;
    case 'gulp':
      // (a Mega Burger, a Rainbow Rush) bullets that touch you just vanish
      fx.burst(e.x, e.y - 20, Math.min(8, e.n * 2), ['#ffffff', '#fff3a0'], { speed: 160, size: 4, life: 0.3 });
      break;
    case 'crush':
      // (a Mega Burger, a Rainbow Rush) squashing whatever you touch
      if (e.giant || e.boss) {
        fx.shake = Math.max(fx.shake, e.boss ? 10 : 6);
        S.sfx('stomp', e.x);
      }
      if (e.boss) fx.float('💥 STOMP!', e.x + (Math.random() - 0.5) * 60, e.y - 90, { color: '#ffb347', size: 30, life: 0.7 });
      break;
    case 'incoming': {
      const from = player(e.from);
      warn = { text: `${R.POWERS[e.kind].icon} INCOMING${e.n > 1 ? ' ×' + e.n : ''}${from ? ' from ' + from.name : ''}`, life: 1.6 };
      break;
    }
    case 'burst':
      // the enemy itself spins away
      if (e.kind && R.ENEMIES[e.kind] && e.kind !== 'bomb' && !e.big) fx.corpse(e.x, e.y, R.ENEMIES[e.kind].icon, R.ENEMIES[e.kind].size);
      if (e.n >= 10 && !e.big) rings.push({ x: e.x, y: e.y, r0: 8, r1: 48, life: 0.22, max: 0.22, color: '255,255,255' }); // a death pop
      {
        const cols = BURST_COLORS[e.kind] || BURST_COLORS.boss;
        // the moment of the kill: a flash of light, sparks in its colours, a puff of smoke (and gold paper for an elite)
        const busy = fx.parts.length > 650; // (a screen full of kills: fewer frills each)
        fx.flare(e.x, e.y, e.big ? 180 : e.elite ? 130 : 74);
        fx.sparks(e.x, e.y, busy ? 3 : e.big ? 18 : e.elite ? 14 : 7, cols[0], { speed: e.big ? 640 : 460 });
        if (!busy) fx.smoke(e.x, e.y, e.big ? 6 : 2, { size: e.big ? 26 : 14, life: e.big ? 0.9 : 0.5 });
        if (e.elite) fx.confetti(e.x, e.y, 22, ['#ffe14d', '#fff3a0', '#ffd23f', '#ffffff'], { speed: 460, life: 1.3 });
        fx.burst(e.x, e.y, Math.min(e.n, busy ? 8 : 24), cols, { speed: e.big ? 520 : 300, size: e.big ? 9 : 6, emoji: e.big ? '⭐' : null });
      }
      break;
    case 'text':
      fx.float(e.text, e.x, e.y, { color: e.color || '#ffe14d', size: e.big ? 38 : 26, life: e.big ? 1.3 : 1 });
      break;
    case 'highfive':
      fx.float(`+${R.SCORE.hand} HIGH FIVE!`, e.x, e.y - 40, { color: '#ffe14d', size: 28 });
      fx.burst(e.x, e.y, 18, ['#ffe14d', '#ff9f1c', '#ffffff'], { emoji: '✋' });
      break;
    case 'special': {
      const sp = R.HEROES[e.hero].special;
      slowmo = 0.35; // a beat of slow motion and a punch of the camera
      punch = 1;
      if (e.super) {
        // ⚡ a SUPER: longer slow motion, a harder punch, pink and cyan shock rings
        slowmo = 0.7;
        punch = 1.6;
        screenFx.flash = 0.8;
        fx.float(`💥 SUPER ${sp.name.toUpperCase()}!`, a.player.x, a.player.y - 90, { color: '#ff7ad9', size: 40, life: 1.8 });
        for (const [d, c] of [[0, '255,122,217'], [0.12, '255,255,255'], [0.24, '94,230,255']]) rings.push({ x: a.player.x, y: a.player.y, r0: 30, r1: 380, life: 0.7 + d, max: 0.7 + d, color: c });
        fx.burst(a.player.x, a.player.y, 36, ['#ff7ad9', '#5ee6ff', '#ffffff'], { speed: 560, life: 1.1, size: 7, emoji: '✨' });
        fx.flare(a.player.x, a.player.y, 320, '255,122,217', { life: 0.35 });
        fx.sparks(a.player.x, a.player.y, 30, '#ff9ae4', { speed: 900, life: 0.55, width: 3.5 });
        fx.sparks(a.player.x, a.player.y, 16, '#8ff0ff', { speed: 700, life: 0.45, width: 3 });
      } else fx.float(`${sp.icon} ${sp.name.toUpperCase()}!`, a.player.x, a.player.y - 80, { color: '#ffe14d', size: 32, life: 1.4 });
      break;
    }
    case 'beat': {
      // ⚡ a beat ring struck (or missed): the grade, big, where it was
      const G = BEAT_GRADES[e.grade];
      const tx = Math.max(130, Math.min(FIELD.w - 130, e.x)); // (the words stay inside the arena)
      fx.float(G.text, tx, e.y - 46 - (e.n % 2) * 26, { color: G.color, size: G.size, life: e.grade === 'miss' ? 0.7 : 0.95 });
      if (e.grade === 'miss') {
        fx.burst(e.x, e.y, 6, ['#8f86b5', '#5a5080'], { speed: 120, size: 4, life: 0.4 });
        break;
      }
      if (e.combo >= 3) fx.float(`×${e.combo}`, Math.min(FIELD.w - 30, e.x + 52), e.y - 14, { color: '#ffffff', size: 22, life: 0.8 });
      rings.push({ x: e.x, y: e.y, r0: 30, r1: e.grade === 'perfect' ? 130 : 90, life: 0.4, max: 0.4, color: G.rgb, fill: e.grade === 'perfect' });
      rings.push({ x: e.x, y: e.y, r0: 30, r1: 60, life: 0.25, max: 0.25, color: '255,255,255' });
      fx.burst(e.x, e.y, e.grade === 'perfect' ? 22 : 12, [G.color, '#ffffff'], { speed: e.grade === 'perfect' ? 420 : 260, size: 6, emoji: e.grade === 'perfect' ? '✨' : null });
      fx.sparks(e.x, e.y, e.grade === 'perfect' ? 14 : 7, G.color, { speed: e.grade === 'perfect' ? 620 : 420, life: 0.35, width: 3 });
      if (e.grade === 'perfect') {
        hitStop = Math.max(hitStop, 0.06); // (a perfect lands with a tiny freeze)
        punch = Math.max(punch, 0.5);
        fx.flare(e.x, e.y, 170, G.rgb, { life: 0.22 });
      }
      break;
    }
    case 'fullCombo':
      showBanner({ text: 'FULL COMBO!', sub: `${e.n} PERFECTS IN A ROW`, icon: '💯', color: '#ff7ad9', life: 1.8, size: 46 });
      for (const [d, c] of [[0, '255,122,217'], [0.1, '94,230,255'], [0.2, '255,225,77'], [0.3, '125,255,176']]) rings.push({ x: e.x, y: e.y, r0: 30, r1: 300, life: 0.6 + d, max: 0.6 + d, color: c });
      fx.burst(e.x, e.y, 34, ['#ff7ad9', '#5ee6ff', '#ffe14d', '#7dffb0'], { speed: 520, life: 1.1, size: 7, emoji: '💯' });
      break;
    case 'parry':
      // 💗 a parry: the arena freezes for a beat (the cartoon parry's famous freeze-frame), then the heart flies back
      hitStop = Math.max(hitStop, 0.12);
      punch = Math.max(punch, 0.8);
      screenFx.flash = Math.max(screenFx.flash || 0, 0.35);
      fx.float('PARRY!', e.x, e.y - 40, { color: '#ff7ad9', size: 42, life: 1 });
      rings.push({ x: e.x, y: e.y, r0: 10, r1: 110, life: 0.35, max: 0.35, color: '255,122,217', fill: true });
      rings.push({ x: e.x, y: e.y, r0: 10, r1: 170, life: 0.5, max: 0.5, color: '255,255,255' });
      fx.burst(e.x, e.y, 12, ['#ff7ad9', '#ffd1f2', '#ffffff'], { speed: 380, size: 6, emoji: '💗' });
      fx.flare(e.x, e.y, 200, '255,122,217', { life: 0.25 });
      fx.sparks(e.x, e.y, 18, '#ffb3ec', { speed: 700, life: 0.35, width: 3 });
      break;
    case 'chord':
      // 🎸 the Power Chord: a shockwave of sound rings out from you (three rings, like a chord's three notes)
      for (const [d, c] of [[0, '255,225,77'], [0.06, '255,122,217'], [0.12, '94,230,255']]) rings.push({ x: e.x, y: e.y, r0: 20, r1: e.r + 30 * (d * 10), life: 0.45 + d, max: 0.45 + d, color: c });
      rings.push({ x: e.x, y: e.y, r0: 10, r1: e.r, life: 0.3, max: 0.3, color: '255,255,255', fill: true });
      fx.burst(e.x, e.y, 10, ['#ffe14d', '#ff7ad9', '#5ee6ff'], { speed: 420, size: 5, life: 0.5, emoji: '🎵' });
      punch = Math.max(punch, 0.35);
      break;
    case 'squidZap':
      // 🦑 a squid's shock: crackling bolts out to the edge of its ring
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
        const tx = e.x + Math.cos(ang) * e.r;
        const ty = e.y + Math.sin(ang) * e.r;
        bolts.push({ x: tx, y: ty, life: 0.22, max: 0.22, pts: [{ x: e.x, y: e.y }, { x: (e.x + tx) / 2 + (Math.random() - 0.5) * 24, y: (e.y + ty) / 2 + (Math.random() - 0.5) * 24 }, { x: tx, y: ty }] });
      }
      rings.push({ x: e.x, y: e.y, r0: 10, r1: e.r, life: 0.3, max: 0.3, color: '160,220,255', fill: true });
      break;
    case 'splat':
      // ⛄ a snowball lands: a white burst, a puff of powder and a ring where it hit
      rings.push({ x: e.x, y: e.y, r0: 10, r1: e.r + 26, life: 0.3, max: 0.3, color: '235,248,255', fill: true });
      fx.burst(e.x, e.y, 16, ['#ffffff', '#e6f4ff', '#bcd8f0'], { speed: 300, size: 7, life: 0.5 });
      fx.smoke(e.x, e.y, 5, { color: '240,248,255', size: 20, life: 0.6, speed: 50, alpha: 0.45 });
      fx.shake = Math.max(fx.shake, 3);
      break;
    case 'poof': {
      // ☃️🛷 one of yours lands: a snowy puff (or a burst of present paper and gold)
      const gift = e.kind === 'gift';
      rings.push({ x: e.x, y: e.y, r0: 10, r1: e.r, life: 0.28, max: 0.28, color: gift ? '255,107,214' : '94,230,255' });
      fx.burst(e.x, e.y, gift ? 14 : 9, gift ? ['#ff6bd6', '#ffffff', '#ffd23f'] : ['#ffffff', '#e6faff', '#5ee6ff'], { speed: gift ? 320 : 240, size: 6, life: 0.45 });
      if (gift) fx.confetti(e.x, e.y, 10, ['#ff6bd6', '#ffffff', '#ffd23f', '#5ee6ff'], { speed: 320, life: 1 });
      else fx.smoke(e.x, e.y, 3, { color: '240,250,255', size: 14, life: 0.45, speed: 40, alpha: 0.4 });
      break;
    }
    case 'chill':
      // ❄️ a snowflake melts on you (⛸️ Ice Skates: it just bounces off)
      fx.burst(e.x, e.y, 8, ['#e6faff', '#9fe8ff', '#ffffff'], { speed: 200, size: 5, life: 0.45, emoji: e.skates ? null : '❄️' });
      if (!e.skates) fx.float('❄️ BRRR', a.player.x, a.player.y - 64, { color: '#bfeaff', size: 24, life: 0.8 });
      break;
    case 'bell':
      // 🔔 the Jingle Bell: a golden ring, and the bullets it caught turn into coins
      rings.push({ x: e.x, y: e.y, r0: 20, r1: e.r, life: 0.5, max: 0.5, color: '255,215,90', fill: true });
      fx.flare(e.x, e.y, 150, '255,225,120', { life: 0.25 });
      fx.float(e.n ? `🔔 +${Math.min(12, e.n)} 🪙` : '🔔', e.x, e.y - 80, { color: '#ffd23f', size: 30, life: 1.1 });
      break;
    case 'bossStomp':
      // 🦣 the mammoth lands a stomp: the screen shakes and snow flies up round its feet
      fx.shake = Math.max(fx.shake, 7);
      fx.smoke(e.x, e.y, 6, { color: '235,245,255', size: 26, life: 0.7, speed: 90, alpha: 0.45 });
      fx.burst(e.x, e.y, 10, ['#ffffff', '#dceeff'], { speed: 260, size: 6, life: 0.5 });
      S.sfx('stompThud', e.x);
      break;
    case 'pufferPop':
      // 🐡 a puffer bursts: a pop of water and spines
      rings.push({ x: e.x, y: e.y, r0: 16, r1: 120, life: 0.35, max: 0.35, color: '255,190,40' });
      fx.burst(e.x, e.y, 14, ['#bdf3ff', '#ffffff', '#ffe7a8'], { speed: 320, size: 6, life: 0.5 });
      break;
    case 'freeze':
      // ❄️ a freeze: a frosty ring (all of it, from an alarm clock: the whole arena goes blue for a moment)
      if (e.all) {
        screenFx.flash = Math.max(screenFx.flash || 0, 0.25);
        showBanner({ text: 'FREEZE!', icon: '⏰', color: '#9fe8ff', life: 1.2, size: 50 });
      }
      rings.push({ x: e.x, y: e.y, r0: 20, r1: e.all ? 520 : e.r, life: 0.5, max: 0.5, color: '170,235,255', fill: true });
      fx.burst(e.x, e.y, e.all ? 26 : 12, ['#e6faff', '#9fe8ff', '#ffffff'], { speed: e.all ? 520 : 300, size: 6, life: 0.7, emoji: '❄️' });
      break;
    case 'superReady':
      fx.float('⚡ SUPER READY!', a.player.x, a.player.y - 96, { color: '#ff7ad9', size: 34, life: 1.6 });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 200, life: 0.6, max: 0.6, color: '255,122,217' });
      break;
    case 'meteors':
      for (let i = 0; i < 16; i++) {
        fx.parts.push({ x: Math.random() * FIELD.w - 100, y: -60 - Math.random() * 300, vx: 260, vy: 1100, life: 0.9, max: 0.9, c: '#ff9f1c', s: 20, e: '☄️', r: 0, layer: 'arena' });
      }
      screenFx.flash = 0.7;
      break;
    case 'shockwave':
      rings.push({ x: e.x, y: e.y, r0: 30, r1: 230, life: 0.6, max: 0.6, color: '255,215,90' });
      break;
    case 'blink':
      fx.burst(e.x, e.y, 20, ['#2b2140', '#6b5a8e', '#ffffff'], { speed: 260, emoji: '💨' });
      if (e.fromX != null) {
        // afterimages along the dash, and a slash through everything on the way
        for (let i = 1; i <= 6; i++) {
          const f = i / 7;
          fx.parts.push({ x: e.fromX + (e.x - e.fromX) * f, y: e.fromY + (e.y - e.fromY) * f, vx: 0, vy: 0, life: 0.35 + f * 0.2, max: 0.55, c: '#fff', s: 10, e: R.HEROES[a.hero].icon, r: 0, layer: 'arena', ghost: true });
        }
        slashes.push({ x0: e.fromX, y0: e.fromY, x1: e.x, y1: e.y, life: 0.3, max: 0.3 });
        S.sfx('slash');
      }
      break;
    case 'dmg': {
      // damage numbers (not too many at once); a critical hit is big, yellow and loud
      if (e.crit) {
        fx.float(`${Math.max(1, Math.round(e.n))}!`, e.x + (Math.random() - 0.5) * 20, e.y - 10, { color: '#ffe14d', size: 34, life: 0.8 });
        fx.burst(e.x, e.y, 4, ['#ffe14d', '#ffffff'], { speed: 260, size: 5 });
        fx.flare(e.x, e.y, 90, '255,225,77', { life: 0.16 });
        fx.sparks(e.x, e.y, 6, '#ffe14d', { speed: 520, life: 0.25 });
        S.sfx('crit');
        hitStop = Math.max(hitStop, 0.035);
      } else {
        if (fx.texts.length < 34) fx.float(String(Math.max(1, Math.round(e.n))), e.x + (Math.random() - 0.5) * 24, e.y, { color: e.boss ? '#ffb3d9' : '#ffffff', size: 20, life: 0.55 });
        // a chip of light where the shot landed (shots come from below: they splash back down and out)
        if (fx.parts.length < 600) fx.sparks(e.x + (Math.random() - 0.5) * 16, e.y + 6, 2, e.boss ? '#ffb3d9' : '#fff6d0', { speed: 300, life: 0.16, dir: Math.PI / 2, spread: 2.4, width: 2 });
      }
      break;
    }
    case 'blast':
      fx.burst(e.x, e.y, e.big ? 20 : 6, ['#ff9f1c', '#ffe14d', '#ff4d4d'], { speed: e.big ? 480 : 260, emoji: e.big ? '💥' : null });
      if (e.big) {
        fx.flare(e.x, e.y, 220, '255,170,60', { life: 0.3 });
        fx.sparks(e.x, e.y, 18, '#ffb347', { speed: 700, life: 0.45, width: 3 });
        fx.smoke(e.x, e.y, 7, { color: '90,70,80', size: 30, life: 1.1, speed: 130, alpha: 0.35 });
      } else if (fx.parts.length < 600) fx.sparks(e.x, e.y, 4, '#ffb347', { speed: 360, life: 0.25 });
      if (!e.big && Math.random() < 0.35) fx.parts.push({ x: e.x, y: e.y, vx: 0, vy: -40, life: 0.4, max: 0.4, c: '#fff', s: 16, e: '💥', r: 0, layer: 'arena' });
      break;
    case 'happening': {
      // a surprise in the middle of the wave
      const ev = R.EVENTS[e.id];
      if (ev) {
        warn = { text: `${ev.icon}  ${ev.name}  ${ev.icon}`, life: 2.2, good: !!ev.good };
        fx.float(ev.icon, FIELD.w / 2, 300, { size: 80, life: 1.2, color: '#fff' });
      }
      break;
    }
    case 'bossBlink':
      // (the Blinking twist: a puff where it was, and a swirl closing in where it pops up, so the jump is plainly on purpose)
      fx.burst(e.fromX, e.fromY, 16, ['#b9a6ff', '#ffffff'], { speed: 260, emoji: '💨' });
      if (e.x != null) {
        rings.push({ x: e.x, y: e.y, r0: 170, r1: 30, life: 0.35, max: 0.35, color: '185,166,255' });
        fx.burst(e.x, e.y, 10, ['#b9a6ff', '#ffffff'], { speed: 160, emoji: '🌀' });
        if (a.boss) a.boss.pop = Math.max(a.boss.pop || 0, 0.5);
      }
      S.sfx('slash', e.fromX);
      break;
    case 'smartbomb': {
      // every bullet on screen turns into a sparkle, and a ring of light rolls out
      screenFx.flash = 1;
      punch = 1.2;
      slowmo = Math.max(slowmo, 0.25);
      for (const [d, c] of [[0, '255,240,200'], [0.1, '255,180,80'], [0.2, '255,90,140']]) rings.push({ x: e.x, y: e.y, r0: 30, r1: 900, life: 0.7 + d, max: 0.7 + d, color: c });
      for (const [x, y] of e.cleared || []) fx.burst(x, y, 3, ['#ffe14d', '#ffffff'], { speed: 120, size: 4, life: 0.5 });
      fx.float('💣 BOMB!', e.x, e.y - 80, { color: '#ffe14d', size: 36, life: 1 });
      S.duck(0.8);
      break;
    }
    case 'graze':
      fx.burst(e.x, e.y, 3, ['#ffffff', '#bfe8ff'], { speed: 160, size: 3, life: 0.25 });
      S.sfx('graze', e.x);
      if (a.nightmare) hud.grazePop = 1;
      break;
    case 'grazeBomb':
      // (Nightmare) enough grazes: a bomb
      fx.float('✨ +1 💣', a.player.x, a.player.y - 80, { color: '#bfe8ff', size: 34, life: 1.3 });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 150, life: 0.55, max: 0.55, color: '191,232,255' });
      hud.bombPop = 1;
      break;
    case 'tell':
      // (Nightmare) a boss winds up a big attack (the ring itself is drawn on the boss)
      S.sfx('tick', e.x);
      break;
    case 'flawless':
      // (Nightmare) a boss beaten without a scratch: a heart back, and a lot of points
      showBanner({ text: 'FLAWLESS!', sub: `+${e.pts.toLocaleString('en-US')} · ❤️`, icon: '🏅', color: '#ffe14d', life: 2.6, y: FIELD.h * 0.3, font: PIXEL, size: 44 });
      fx.burst(e.x, e.y, 30, ['#ffe14d', '#ffffff', '#ff9ab0'], { speed: 460, emoji: '🏅' });
      S.stinger('level');
      break;
    // the gun range: a kick you can feel for each one ('blast' above is the smart bomb's)
    case 'blasterFire':
      // (the Blaster) a muzzle flash and a little kick
      fx.burst(e.x, e.y, e.big ? 12 : 8, ['#ffffff', '#c8f4ff', '#8fe6ff'], { speed: 320, size: 4, life: 0.18 });
      rings.push({ x: e.x, y: e.y, r0: 6, r1: e.big ? 64 : 42, life: 0.12, max: 0.12, color: '200,245,255' });
      fx.shake = Math.max(fx.shake, e.big ? 4 : 2.5);
      break;
    case 'snipe': {
      // (the Sniper Laser) sparks all along the line, and a jolt
      const n = 6;
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        fx.burst(e.x0 + (e.x1 - e.x0) * f, e.y0 + (e.y1 - e.y0) * f, 3, e.noon ? ['#c8afff', '#ffffff'] : e.evo ? ['#ff7ad9', '#ffffff'] : ['#5ee6ff', '#ffffff'], { speed: 220, size: 4, life: 0.3 });
      }
      fx.shake = Math.max(fx.shake, 5);
      punch = Math.max(punch, 0.25);
      if (e.hits >= 3) fx.float(`×${e.hits}!`, e.x0 + (e.x1 - e.x0) * 0.35, e.y0 + (e.y1 - e.y0) * 0.35, { color: e.noon ? '#d9c8ff' : e.evo ? '#ff9ae6' : '#9ff0ff', size: 32, life: 0.9 });
      break;
    }
    case 'moonFire':
      // (the Moon Cannon) it goes with a whoomp: a ring of light and a shove
      rings.push({ x: e.x, y: e.y, r0: 10, r1: e.big ? 130 : 90, life: 0.3, max: 0.3, color: e.big ? '255,190,110' : '200,225,255' });
      fx.burst(e.x, e.y, 14, e.big ? ['#ffd08a', '#ffffff'] : ['#cfe2ff', '#ffffff'], { speed: 300, size: 5, life: 0.35 });
      fx.shake = Math.max(fx.shake, e.big ? 9 : 6);
      punch = Math.max(punch, 0.35);
      break;
    case 'moonBoom':
      // ...and bursts in a shower of light
      rings.push({ x: e.x, y: e.y, r0: e.r * 0.4, r1: e.r * 1.15, life: 0.3, max: 0.3, color: e.big ? '255,200,120' : '215,232,255', fill: true });
      for (const [d, c] of [[0, e.big ? '255,190,110' : '200,225,255'], [0.1, '255,255,255']]) rings.push({ x: e.x, y: e.y, r0: 10, r1: e.r * 1.2, life: 0.4 + d, max: 0.4 + d, color: c });
      fx.burst(e.x, e.y, e.big ? 40 : 30, e.big ? ['#ffd08a', '#ffb347', '#ffffff'] : ['#cfe2ff', '#9fc4ff', '#ffffff'], { speed: e.big ? 560 : 440, size: 8, life: 0.65, emoji: '✨' });
      fx.shake = Math.max(fx.shake, e.big ? 12 : 7);
      if (e.big) screenFx.flash = Math.max(screenFx.flash, 0.25);
      break;
    case 'rocketBoom':
      rings.push({ x: e.x, y: e.y, r0: 6, r1: e.r, life: 0.3, max: 0.3, color: '255,170,60' });
      fx.burst(e.x, e.y, 10, ['#ff9f1c', '#ffe14d', '#ff4d4d'], { speed: 260, size: 5, life: 0.45 });
      break;
    case 'wavecannon':
      screenFx.flash = 0.5;
      punch = 0.9;
      S.sfx('wavecannon', e.x);
      S.duck(0.6);
      break;
    case 'warp':
      for (const d of [0, 0.15, 0.3]) rings.push({ x: e.x, y: e.y, r0: 900, r1: 20, life: 0.6 + d, max: 0.6 + d, color: '120,200,255' });
      S.sfx('warp', e.x);
      S.warp(e.relic ? 3 : 4);
      break;
    case 'gunUp': {
      // (Classic) POWER UP: a pillar of light, and the panel's pips pop; the Mega Grin and MAX POWER get a banner, and
      // past the Mega Grin it says which gun it brought
      const top = e.level >= a.gunTop();
      const max = top || e.level === 6;
      hud.gunPop = 1;
      if (top) showBanner({ text: 'MAX POWER!', sub: '😁 🌟 🛩️ Everything!', icon: '🆙', color: '#ffe14d', life: 2.4, y: FIELD.h * 0.3, font: PIXEL, size: 40 });
      else if (max) showBanner({ text: 'MEGA GRIN!', sub: '😁 and there is more to come', icon: '🆙', color: '#ffe14d', life: 2.2, y: FIELD.h * 0.3, font: PIXEL, size: 40 });
      else fx.float(e.icon ? `POWER ${e.level}! ${e.icon} ${e.name}` : `POWER ${e.level}!`, a.player.x, a.player.y - 70, { color: '#7dffb0', size: e.icon ? 30 : 34, life: e.icon ? 1.8 : 1.2 });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: max ? 300 : 170, life: 0.6, max: 0.6, color: max ? '255,225,77' : '125,255,176' });
      beamsUp.push({ x: a.player.x, y: a.player.y, life: 0.55, max: 0.55, color: max ? '255,225,77' : '125,255,176', w: max ? 70 : 44 });
      fx.burst(a.player.x, a.player.y, max ? 30 : 16, ['#7dffb0', '#ffe14d', '#ffffff'], { speed: max ? 480 : 320, emoji: max ? '😁' : '✨' });
      if (max) S.stinger('level');
      break;
    }
    case 'gunDown':
      fx.float(`POWER ${e.level} · CATCH IT!`, a.player.x, a.player.y - 100, { color: '#ff9ab0', size: 26, life: 1.4 });
      break;
    case 'multUp': {
      const col = MULT_COLORS[e.mult] || '#ffe14d';
      fx.float(`×${e.mult} NO-HIT BONUS!`, a.player.x, a.player.y - 90, { color: col, size: e.mult >= 3 ? 36 : 30, life: 1.4 });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 140, life: 0.5, max: 0.5, color: '255,225,77' });
      hud.multPop = 1;
      if (e.mult >= 3) S.stinger('level');
      break;
    }
    case 'multLost':
      fx.float(`×${e.mult} LOST`, a.player.x, a.player.y - 105, { color: '#ff6b81', size: 28, life: 1.3 });
      hud.multLost = 1;
      break;
    case 'star': {
      // ★ a power star: that weapon hits harder and fires faster
      const ev = a.evolved?.[e.id] ? R.EVOLUTIONS[e.id] : null;
      fx.float(`${ev ? ev.icon : R.WEAPONS[e.id].icon} ★${e.n} POWER!`, a.player.x, a.player.y - 80, { color: '#ffe14d', size: 34, life: 1.4 });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 180, life: 0.5, max: 0.5, color: '255,210,63' });
      fx.burst(a.player.x, a.player.y, 14, ['#ffe14d', '#ffb000', '#ffffff'], { speed: 340 });
      break;
    }
    case 'evolved': {
      const ev = R.EVOLUTIONS[e.id];
      showBanner({ text: `${ev.name.toUpperCase()}!`, sub: 'EVOLVED', icon: ev.icon, color: '#ff9ad9', life: 2.4 });
      fx.burst(a.player.x, a.player.y, 30, ['#ff7ad9', '#ffe14d', '#ffffff'], { speed: 460, emoji: ev.icon });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 260, life: 0.8, max: 0.8, color: '255,122,217' });
      S.sfx('chime');
      break;
    }
    case 'punch':
      fx.burst(e.x, e.y - 60, 24, ['#ffe14d', '#ff9f1c', '#ffffff'], { speed: 520, emoji: '💥' });
      beamsUp.push({ x: e.x, life: 0.45, max: 0.45 });
      S.sfx('boom');
      break;
    case 'halfHeal':
      fx.float('½ ❤️', e.x, e.y - 50, { color: '#ffb3c0', size: 24, life: 0.8 });
      break;
    case 'got':
      // a coin or a gem collected: a twinkle of its colour
      if (fx.parts.length < 700) {
        fx.flare(e.x, e.y, e.kind === 'coin' ? 46 : 36, e.kind === 'coin' ? '255,215,80' : e.kind === 'gem5' ? '185,139,255' : '94,230,255', { life: 0.16 });
        fx.sparks(e.x, e.y, 2, e.kind === 'coin' ? '#ffe14d' : '#9ff0ff', { speed: 220, life: 0.2, width: 2 });
      }
      break;
    case 'healed':
      fx.float('+1 ❤️', e.x, e.y - 50, { color: '#ff6b81', size: 30, life: 1 });
      fx.flare(a.player.x, a.player.y, 130, '125,255,176', { life: 0.25 });
      fx.burst(e.x, e.y, 10, ['#ff6b81', '#ffd0d8'], { speed: 220, emoji: '❤️' });
      rings.push({ x: a.player.x, y: a.player.y, r0: 20, r1: 90, life: 0.4, max: 0.4, color: '255,107,129' });
      S.sfx('heal');
      break;
    case 'ascended':
      showBanner({ text: 'YOU HAVE ASCENDED', sub: `You have become stone · +${R.SCORE.ascend.toLocaleString('en-US')}`, icon: '🗿', color: '#ffe14d', life: 4.5, size: 44 });
      fx.confetti(a.player.x, a.player.y, 120, ['#ffe14d', '#ff7ad9', '#5ee6ff', '#7dffb0', '#ffffff'], { speed: 900, life: 3 });
      fx.flare(a.player.x, a.player.y, 380, '255,230,150', { life: 0.5 });
      S.sfx('chime');
      S.stinger('ascend');
      break;
    default:
  }
}

// ---------------------------------------------------------------------------
// The frame
// ---------------------------------------------------------------------------
function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  frameOnce(now);
}

function frameOnce(now) {
  const realDt = Math.max(0, Math.min(0.05, (now - lastT) / 1000 || 0)); // (never backwards, never a big leap)
  // hit-stop and slow motion bend time for your own arena only (the match clock is the server's)
  let dt = realDt;
  if (hitStop > 0) {
    hitStop -= realDt;
    dt = 0;
  } else if (slowmo > 0) {
    slowmo -= realDt;
    dt = realDt * 0.35;
  }
  punch = Math.max(0, punch - realDt * 3.5);
  slashes = slashes.filter((s) => (s.life -= realDt) > 0);
  lastT = now;
  const t = now / 1000;
  const st = store.state;
  if (!st || !L) return;
  sync();

  const a = arena;
  if (a) {
    const input = { x: pointer.ax, y: pointer.ay, fire: wantFire, special: wantSpecial, buy: wantBuy, pick: wantPick, bomb: wantBomb, strike: wantStrike };
    if (a.phase === 'idle' && a.alive) a.movePlayer(dt, input); // the countdown: you can already fly around
    if (a.boss) {
      a.lastBossX = a.boss.x;
      a.lastBossY = a.boss.y;
    }
    a.standing = standingNow(a); // (how lucky your boxes are)
    a.update(dt, input);
    for (const e of a.drain()) handle(e);
    // 🍆 an aubergine turns up (in a wave, or sent at you): it laughs, as it did in the original game
    const aub = a.alive && a.enemies.some((e) => e.kind === 'aub' && e.hp > 0);
    if (aub && !aubWas) S.sfx('laugh');
    aubWas = aub;
    luckFrame(a);
    lootFrame(a, realDt);
    stickerFrame(realDt);
    S.intensity(musicIntensity(a, st));
    S.danger(a.alive && a.hearts === 1 && ['wave', 'boss'].includes(a.phase));
    if (now - lastSnap > 110) {
      lastSnap = now;
      socket.volatile.emit('snap', a.snapshot());
    }
  }
  wantFire = false;
  wantStrike = false;
  wantBuy = null;
  wantBomb = false;
  wantPick = null;
  wantSpecial = false;
  fx.update(dt);
  screenFx.update(realDt);
  if (banner && (banner.life -= realDt) <= 0) banner = null;
  if (warn && (warn.life -= realDt) <= 0) warn = null;
  rings = rings.filter((r) => (r.life -= dt) > 0);
  warpT = Math.max(0, warpT - realDt);
  if (stageWipe && (stageWipe.t += realDt) > 1.1) stageWipe = null;
  redFlash = Math.max(0, redFlash - realDt * 1.6);
  if (a) {
    // the panel's numbers count up, and bump when they change
    if (a.score > hud.score + 0.5) hud.scoreBump = 1;
    if (a.coins !== hud.coins) hud.coinBump = 1;
    hud.score += (a.score - hud.score) * Math.min(1, realDt * 9);
    if (Math.abs(a.score - hud.score) < 1) hud.score = a.score;
    hud.coins = a.coins;
  }
  hud.scoreBump = Math.max(0, hud.scoreBump - realDt * 4);
  hud.coinBump = Math.max(0, hud.coinBump - realDt * 5);
  hud.multPop = Math.max(0, hud.multPop - realDt * 2.5);
  hud.multLost = Math.max(0, hud.multLost - realDt * 1.5);
  hud.gunPop = Math.max(0, (hud.gunPop || 0) - realDt * 3);
  hud.powerPop = Math.max(0, (hud.powerPop || 0) - realDt * 2.5);
  hud.luckPop = Math.max(0, (hud.luckPop || 0) - realDt * 2);
  hud.bombPop = Math.max(0, (hud.bombPop || 0) - realDt * 2.5);
  hud.grazePop = Math.max(0, (hud.grazePop || 0) - realDt * 6);
  hud.broken = hud.broken.filter((b) => (b.t += realDt) < 0.8);
  beamsUp = beamsUp.filter((b) => (b.life -= dt) > 0);
  bolts = bolts.filter((b) => (b.life -= realDt) > 0);
  rageTint = Math.max(0, rageTint - realDt * 1.2);
  combo.pop = Math.max(0, combo.pop - realDt * 5);
  if (hud.relicPop && (hud.relicPop.t += realDt) > 0.7) hud.relicPop = null;
  if (a && a.boss && a.boss.pop) a.boss.pop = Math.max(0, a.boss.pop - realDt * 2.2);
  if (synFx) {
    const before = synFx.t;
    synFx.t += realDt;
    if (before < 0.5 && synFx.t >= 0.5) {
      // the two pictures slam together
      const cy = synFx.low ? SYN_LOW_Y : FIELD.h * 0.42;
      for (const [d, c] of [[0, '125,255,176'], [0.12, '255,255,255'], [0.24, '255,225,77']]) rings.push({ x: FIELD.w / 2, y: cy, r0: 20, r1: 300, life: 0.6 + d, max: 0.6 + d, color: c });
      fx.burst(FIELD.w / 2, cy, 30, ['#7dffb0', '#ffffff', '#ffe14d'], { speed: 480, emoji: '✨' });
      screenFx.flash = Math.max(screenFx.flash, 0.6);
      punch = Math.max(punch, 1);
      S.sfx('chime');
    }
    if (synFx.t > 3) synFx = null;
  }
  beams = beams.filter((b) => (b.t += realDt) < 0.9);
  emotes = emotes.filter((m) => (m.t += realDt) < 2);

  // the countdown beeps
  if (st.phase === 'countdown' && st.endsAt) {
    const left = Math.ceil((st.endsAt - serverNow()) / 1000);
    if (left !== lastTick && left >= 0 && left <= 3) {
      lastTick = left;
      S.sfx(left === 0 ? 'go' : 'tick');
    }
  }

  draw(t, dt);
}

// How hard the music should be going: more as the game goes on, a lot in a boss fight, and more again when the
// screen is full of enemies or you are on a streak.
function musicIntensity(a, st) {
  if (!a.alive) return 0.15;
  if (a.unstoppable()) return 1; // (a Mega Burger, a Rainbow Rush: the whole band)
  if (['break', 'cleared', 'idle'].includes(a.phase)) return 0.2;
  const prog = st.roundIdx / Math.max(1, (st.rounds?.length || 6) - 1);
  let v = 0.25 + prog * 0.35;
  if (a.phase === 'boss') v += 0.3;
  v += Math.min(1, (a.enemies.length + a.foes.length / 4) / 18) * 0.2;
  v += Math.min(1, a.chain / 25) * 0.15;
  return v;
}

// the picture of whatever just hit you
// The no-hit multiplier badge: ×N in a coin that gets hotter, with a ring filling up to the next step
function drawMultiplier(a, cx, cy, t, k) {
  const m = a.noHitMult();
  const { f, next } = a.noHitProgress();
  const col = MULT_COLORS[m] || '#ffe14d';
  const fighting = a.phase === 'wave' || a.phase === 'boss';
  const pop = 1 + hud.multPop * 0.35 + (m >= 4 ? Math.sin(t * 8) * 0.04 : 0);
  const shake = hud.multLost > 0 ? (Math.random() - 0.5) * 8 * hud.multLost : 0;
  ctx.save();
  ctx.translate(cx + shake, cy);
  ctx.scale(pop, pop);
  if (m > 1) {
    ctx.shadowColor = col;
    ctx.shadowBlur = 10 + m * 5;
  }
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, Math.PI * 2);
  ctx.stroke();
  if (next) {
    ctx.strokeStyle = fighting ? MULT_COLORS[next] : 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.arc(0, 0, 38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f);
    ctx.stroke();
  }
  text(ctx, `×${m}`, 0, 2, m === 1.5 ? 30 : 36, { color: hud.multLost > 0.3 ? '#ff6b81' : col });
  ctx.restore();
  void k;
}

// ⚡ the timing game's grades: what they say and in which colour (yours: pink, cyan, white; never red or yellow)
const BEAT_GRADES = {
  perfect: { text: 'PERFECT!', color: '#ff7ad9', rgb: '255,122,217', size: 44 },
  great: { text: 'GREAT', color: '#5ee6ff', rgb: '94,230,255', size: 36 },
  ok: { text: 'OK', color: '#b9c4ff', rgb: '185,196,255', size: 30 },
  miss: { text: '✖ MISS', color: '#8f86b5', rgb: '143,134,181', size: 30 },
};

function hitIcon(by, a) {
  if (R.ENEMIES[by]) return R.ENEMIES[by].icon;
  if (by === 'boss') return R.BOSSES[a.boss?.id || R.ROUNDS[a.round].boss]?.icon || '💥';
  if (by === 'laser') return '🔆';
  if (by === 'bolt') return '⚡';
  if (by === 'snowball') return '⛄';
  if (by === 'bullet') return a.boss?.def.sweat ? '💦' : '🔴';
  return '💥';
}

function draw(t) {
  const st = store.state;
  const a = arena;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(L.scale * dpr, 0, 0, L.scale * dpr, L.ox * dpr, L.oy * dpr);
  const k = L.scale * dpr;
  hits = [];
  tiles = new Map();
  const mood = a?.boss ? 'boss' : st.phase === 'break' ? 'break' : st.round >= 3 ? 'aub' : 'normal';
  const look = a?.plan?.look;
  if (L.big && !L.wide) drawWideStage(ctx, k, L, a, a ? a.round : st.round, look, t);
  else backdrop(ctx, L, t, mood);

  // ---- the middle: your arena (or the one you are watching) ----
  const A = L.arena;
  const out = !a || !a.alive;
  const shake = fx.shake > 0 ? fx.shake : 0;
  ctx.save();
  ctx.translate(A.x + (Math.random() - 0.5) * shake * 0.6, A.y + (Math.random() - 0.5) * shake * 0.6);
  ctx.scale(A.s, A.s);
  if (punch > 0) {
    // zoom in a touch on yourself
    const z = 1 + Math.sin(Math.min(punch, 1) * Math.PI) * 0.035;
    const px = a ? a.player.x : AREA.w / 2;
    const py = a ? a.player.y : AREA.h / 2;
    ctx.translate(px, py);
    ctx.scale(z, z);
    ctx.translate(-px, -py);
  }
  const ka = k * A.s;
  if (!out || (a && a.phase === 'dead' && !watchTarget())) {
    drawArena(ctx, ka, a, fx, t, { warn, warp: Math.min(1, warpT / 0.6) });
    if (stageWipe) {
      // a band of light in the stage's colour sweeps down the field
      const f = stageWipe.t / 1.1;
      const yy = -200 + f * (AREA.h + 400);
      const g = ctx.createLinearGradient(0, yy - 140, 0, yy + 140);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, stageWipe.color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save();
      ctx.globalAlpha = 0.35 * (1 - f * 0.5);
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(0, yy - 140, FIELD.w, 280);
      ctx.restore();
    }
    for (const r of rings) {
      const f = 1 - r.life / r.max;
      if (r.fill) {
        // a flash of light filling the ring (the Moon Cannon's burst)
        const rad = r.r0 + (r.r1 - r.r0) * f;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, rad);
        g.addColorStop(0, `rgba(${r.color},${0.85 * (1 - f)})`);
        g.addColorStop(1, `rgba(${r.color},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }
      ctx.strokeStyle = `rgba(${r.color},${1 - f})`;
      ctx.lineWidth = 8 * (1 - f) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * f, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const b of beamsUp) {
      const f = b.life / b.max;
      const hw = b.w || 90;
      const col = b.color || '255,245,200';
      const g = ctx.createLinearGradient(b.x - hw, 0, b.x + hw, 0);
      g.addColorStop(0, `rgba(${col},0)`);
      g.addColorStop(0.5, `rgba(${col},${0.85 * f})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.save();
      if (b.color) ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(b.x - hw * (b.color ? 0.6 + 0.4 * f : 1), 0, hw * 2 * (b.color ? 0.6 + 0.4 * f : 1), b.y ?? a.player.y);
      ctx.restore();
    }
    for (const b of bolts) {
      const f = b.life / b.max;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = b.gold ? `rgba(255,225,90,${f})` : `rgba(160,220,255,${f})`;
      ctx.shadowColor = b.gold ? '#ffe14d' : '#9be7ff';
      ctx.shadowBlur = b.gold ? 34 : 20;
      ctx.lineWidth = (b.gold ? 16 : 7) * f + 2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      b.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${f})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    if (rageTint > 0) {
      ctx.fillStyle = `rgba(255,30,40,${rageTint * 0.22})`;
      ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    }
    for (const s of slashes) {
      ctx.save();
      ctx.globalAlpha = s.life / s.max;
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = '#b9a6ff';
      ctx.shadowBlur = 20;
      ctx.lineWidth = 10 * (s.life / s.max) + 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x0, s.y0);
      ctx.lineTo(s.x1, s.y1);
      ctx.stroke();
      ctx.restore();
    }
    // where the pointer is: a faint ring the face is chasing
    if (a.alive && pointer.inArena && !pointer.touch) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(a.effects.mirror ? FIELD.w - pointer.ax : pointer.ax, pointer.ay, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawSpinBubble(ka, a, t);
    drawCombo(ka, a, t);
    drawArenaOverlay(ctx, ka, a, banner, t);
    if (synFx) drawSynergy(ka, synFx);
  } else {
    // out (or only watching): somebody else's arena fills the middle
    const w = watchTarget();
    if (w) {
      drawMini(ctx, ka, { x: 0, y: 0, w: FIELD.w, h: AREA.h }, w, smoothMini(w.id), t, { you: false, bare: wide });
      text(ctx, `WATCHING ${w.name.toUpperCase()}`, FIELD.w / 2, AREA.h - 40, 26, { color: '#ffe14d' });
      tiles.set(w.id, { x: A.x, y: A.y, w: A.w, h: A.h });
    }
    if (a && banner) drawArenaOverlay(ctx, ka, { boss: null }, banner, t);
  }
  // the countdown
  if (st.phase === 'countdown' && st.endsAt) {
    const left = Math.max(0, (st.endsAt - serverNow()) / 1000);
    const n = Math.ceil(left);
    if (n <= 3) {
      const f = n - left;
      ctx.save();
      ctx.translate(FIELD.w / 2, FIELD.h / 2 + 40);
      ctx.scale(1.6 - f * 0.6, 1.6 - f * 0.6);
      ctx.globalAlpha = 1 - f * 0.5;
      text(ctx, n > 0 ? String(n) : 'GO!', 0, 0, 160, { color: '#ffe14d' });
      ctx.restore();
    }
  }
  // you are out
  if (a && !a.alive && !banner) {
    const me = player(store.me);
    panel(ctx, 60, 24, FIELD.w - 120, 80, { r: 18, fill: 'rgba(40,10,30,0.85)', line: 'rgba(255,120,150,0.6)' });
    text(ctx, `😵 OUT${me?.place ? ' · #' + me.place : ''} · ${a.score.toLocaleString('en-US')}`, FIELD.w / 2, 64, 30, { color: '#ffb0c0' });
  }
  ctx.restore();
  if (L.big && !L.wide) drawFieldEdges(ctx, L, a ? a.round : st.round, look, t);
  if (!out || !watchTarget()) tiles.set(store.me, { x: A.x, y: A.y, w: A.w, h: A.h });

  // ---- the sides ----
  drawHud(t, k);
  drawSide(t, k);
  drawLoot(t, k);
  drawStickers(t, k);

  // ---- attacks flying between arenas ----
  for (const b of beams) drawBeam(b, k);
  for (const m of emotes) {
    const r = tiles.get(m.id);
    if (!r) continue;
    const f = m.t / 2;
    emo(ctx, k, m.emote, r.x + r.w / 2, r.y + r.h * 0.4 - f * 60, Math.min(r.w, 160) * 0.5 * (f < 0.15 ? f / 0.15 : 1), { alpha: 1 - Math.max(0, f - 0.7) / 0.3 });
  }
  screenFx.draw(ctx, k, 'screen');

  // health you cannot miss: a red flash when hit, red edges when low (pulsing on the last heart), and the arena's
  // border throbs red on your last heart. The middle of the screen stays clear.
  const low = a && a.alive ? (a.hearts === 1 ? 0.6 + Math.sin(t * 6) * 0.25 : a.hearts === 2 ? 0.25 : 0) : 0;
  const red = Math.max(redFlash, low);
  if (red > 0.01) {
    const x0 = -L.ox / L.scale;
    const y0 = -L.oy / L.scale;
    const W = L.vw + (2 * L.ox) / L.scale;
    const Hh = L.vh + (2 * L.oy) / L.scale;
    const band = 150 + redFlash * 80;
    const edge = (gx0, gy0, gx1, gy1, rx, ry, rw, rh) => {
      const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      g.addColorStop(0, `rgba(255,20,50,${0.7 * red})`);
      g.addColorStop(1, 'rgba(255,20,50,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rx, ry, rw, rh);
    };
    edge(x0, 0, x0 + band, 0, x0, y0, band, Hh);
    edge(x0 + W, 0, x0 + W - band, 0, x0 + W - band, y0, band, Hh);
    edge(0, y0, 0, y0 + band, x0, y0, W, band);
    edge(0, y0 + Hh, 0, y0 + Hh - band, x0, y0 + Hh - band, W, band);
    if (redFlash > 0.6) {
      ctx.fillStyle = `rgba(255,40,60,${(redFlash - 0.6) * 0.25})`;
      ctx.fillRect(x0, y0, W, Hh);
    }
    if (a && a.alive && a.hearts === 1) {
      const A2 = L.arena;
      ctx.save();
      ctx.strokeStyle = `rgba(255,40,70,${0.5 + Math.sin(t * 6) * 0.35})`;
      ctx.lineWidth = 8;
      ctx.shadowColor = '#ff2846';
      ctx.shadowBlur = 30;
      ctx.beginPath();
      ctx.roundRect(A2.x, A2.y, A2.w, A2.h, 26 * A2.s);
      ctx.stroke();
      ctx.restore();
    }
  }
  // flashes
  if (screenFx.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${screenFx.flash * 0.35})`;
    ctx.fillRect(-L.ox / L.scale, -L.oy / L.scale, L.vw + (2 * L.ox) / L.scale, L.vh + (2 * L.oy) / L.scale);
  }
  canvas.style.cursor = pointer.inArena && a?.alive && !pointer.touch ? 'none' : hitAt(pointer.vx, pointer.vy) ? 'pointer' : 'default';
}

// a zig-zag bolt from the top of the field down to (x, y)
// ---------------------------------------------------------------------------
// The lucky boxes: where you stand, the reel, and its music
// ---------------------------------------------------------------------------
// where you are in the match right now (everybody's score from their latest arena picture, yours from your own)
function standingNow(a) {
  const ps = store.state?.players;
  if (!ps || !ps.length) return null;
  return R.standingOf(ps.map((p) => ({ id: p.id, alive: p.alive, score: p.id === store.me ? a.score : (store.minis.get(p.id)?.sc ?? p.score) })), store.me);
}

const REEL_N = 14; // pictures that flick past before the one you get
const LUCK_RGB = ['155,231,255', '125,255,176', '255,225,77', '255,122,217']; // in the lead .. at the back
// the reel: pictures drawn by the same odds as the box itself, then what you got, then one more just past it
function makeReel(item, luck) {
  const odds = R.boxOdds(luck);
  const ids = Object.keys(odds);
  const draw = () => {
    let r = Math.random();
    for (const id of ids) if ((r -= odds[id]) < 0) return id;
    return ids[ids.length - 1];
  };
  const items = [];
  while (items.length < REEL_N) {
    const id = draw();
    if (id !== items[items.length - 1]) items.push(id);
  }
  items.push(item, draw());
  return { items, luck, last: -1 };
}

// how far round the reel is (it starts fast and slows right down onto your prize), or null when none is spinning
function reelPos(a) {
  const s = a.spin;
  if (!s || !reel) return null;
  const u = Math.min(1, s.t / s.dur);
  return REEL_N * (1 - Math.pow(1 - u, 3));
}

function luckFrame(a) {
  // the reel clicks as each picture goes past
  const pos = reelPos(a);
  if (pos != null) {
    const i = Math.round(pos);
    if (i !== reel.last) {
      reel.last = i;
      S.sfx('reel');
    }
  } else if (reel && !a.spin) reel = null;
  // a Mega Burger or a Rainbow Rush: its own music while it lasts, and a puff when it wears off
  const mode = a.alive && a.effects.burger ? 'burger' : a.alive && a.effects.unicorn ? 'unicorn' : null;
  if (mode !== modeWas) {
    if (mode) S.overlay({ style: mode === 'burger' ? 'mega' : 'rush' });
    else {
      S.overlay(null);
      if (a.alive) {
        fx.burst(a.player.x, a.player.y, 18, ['#ffffff', '#d8d0ff', '#ffe14d'], { speed: 280, size: 6 });
        S.sfx('shrink');
      }
    }
    modeWas = mode;
  }
  if (mode === 'unicorn' && Math.random() < 0.6) {
    const c = `hsl(${Math.floor(Math.random() * 360)},100%,65%)`;
    fx.burst(a.player.x + (Math.random() - 0.5) * 50, a.player.y + (Math.random() - 0.5) * 50, 1, [c], { speed: 90, size: 5, life: 0.5 });
  }
  // the clovers pop when your luck changes
  const luck = a.luck();
  if (hud.luck != null && luck !== hud.luck) hud.luckPop = 1;
  hud.luck = luck;
}

// the reel's pictures through a window at (x, y): they come in at the top and go out at the bottom
function drawReelStrip(k, x, y, size, gap, pos) {
  const base = Math.floor(pos);
  for (let i = base - 1; i <= base + 2; i++) {
    if (i < 0 || i >= reel.items.length) continue;
    const off = (pos - i) * gap;
    emo(ctx, k, R.POWERS[reel.items[i]].icon, x, y + off, size, { alpha: Math.max(0, 1 - Math.abs(off) / (gap * 1.15)) });
  }
}

// a box spinning over your head
function drawSpinBubble(k, a, t) {
  const pos = reelPos(a);
  if (pos == null || !a.alive) return;
  const p = a.player;
  const x = p.x;
  const y = p.y - 50 - (R.PLAYER.size / 2) * (1 + (R.LUCKY.giant - 1) * (a.giantK || 0));
  const r = 32;
  const col = LUCK_RGB[reel.luck] || LUCK_RGB[1];
  ctx.save();
  ctx.fillStyle = 'rgba(24,14,48,0.85)';
  ctx.strokeStyle = `rgb(${col})`;
  ctx.lineWidth = 4;
  ctx.shadowColor = `rgb(${col})`;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.clip();
  drawReelStrip(k, x, y, 44, 52, pos);
  ctx.restore();
}

// your luck: three clovers, lit up the further behind you are
function drawLuck(k, a, x, y, size, t) {
  const luck = hud.luck ?? a.luck();
  const pop = hud.luckPop || 0;
  for (let i = 0; i < 3; i++) {
    const on = i < luck;
    emo(ctx, k, '🍀', x - i * (size + 2), y, size * (on ? 1 + pop * 0.4 : 0.9), { alpha: on ? 1 : 0.18, rot: on ? Math.sin(t * 3 + i) * 0.12 : 0 });
  }
}

// ---------------------------------------------------------------------------
// Loot boxes 📦 (see R.LOOT): catch one and a rare hat rolls along a strip at the side of the screen while you
// keep playing. It slows right down onto the one you got; a new one then flies onto your head, and one you already
// have pays tickets 🎟️ instead. It is yours the moment you catch the box (the roll only shows it off).
// ---------------------------------------------------------------------------
const LOOT_N = 24; // hats that roll past before yours
const LOOT_SPIN = 3.6; // seconds of rolling
const LOOT_FLY = 0.6; // (a new hat) seconds to fly onto your head, after half a second to admire it
const LOOT_END = 6.4; // when the card slides away again
const LOOT_GAP = 100; // (px between hats on the strip)
const LOOT_RGB = { rare: '77,166,255', epic: '180,107,255', legendary: '255,200,61' };
// the chance of a box each round: better until you have opened your first one
const lootChance = () => (Number(saved.get('lootN', 0)) > 0 ? R.LOOT.chance : R.LOOT.first);

function openLoot(e) {
  const owned = R.lootOwned(saved.get('lootHats', ''));
  const roll = R.lootRoll(Math.random(), Math.random(), owned);
  Book.lootHat(roll.rarity);
  if (roll.dupe) saved.set('tickets', String((Number(saved.get('tickets', 0)) || 0) + roll.tickets));
  else {
    saved.set('lootHats', [...owned, roll.hat].join(','));
    saved.set('hat', roll.hat); // (a new one goes straight on: everybody else sees it too)
    send('hat', { hat: roll.hat }).catch(() => {});
  }
  saved.set('lootN', String((Number(saved.get('lootN', 0)) || 0) + 1));
  // the strip: hats picked by the same odds, yours, then a few more just past it
  const items = [];
  for (let i = 0; i < LOOT_N + 4; i++) items.push(i === LOOT_N ? roll.hat : R.lootRoll(Math.random(), Math.random()).hat);
  loot = { ...roll, items, t: 0, last: -1, off: (Math.random() - 0.5) * 0.6, from: { x: e.x, y: e.y }, shown: false, worn: false };
  rings.push({ x: e.x, y: e.y, r0: 16, r1: 180, life: 0.5, max: 0.5, color: '255,255,255' });
}

// how far along the strip has rolled: fast at first, then slower and slower onto your hat (it stops a little off
// the middle, then settles onto it)
function lootPos() {
  const u = Math.min(1, loot.t / LOOT_SPIN);
  if (u < 1) return (LOOT_N + loot.off) * (1 - Math.pow(1 - u, 4));
  return LOOT_N + loot.off * Math.max(0, 1 - (loot.t - LOOT_SPIN) / 0.25);
}

// the card: over the bottom of the right-hand panel (the kill feed and its buttons), or on a tall screen just under
// your arena; it slides in from the right and back out again
function lootCard() {
  const M = L.minis;
  const r = L.wide ? wideCard(226, 0) : L.portrait ? { x: (L.vw - 640) / 2, y: L.big ? L.vh - 226 - 8 : M.y + 4, w: 640, h: 226 } : { x: M.x, y: M.y + M.h - 226, w: M.w, h: 226 };
  const inF = Math.min(1, loot.t / 0.3);
  const outF = Math.min(1, Math.max(0, (loot.t - LOOT_END) / 0.35));
  const slide = 1 - Math.pow(1 - inF, 3) - outF * outF;
  r.x += (L.vw - r.x + 40) * (1 - slide);
  return r;
}

// (🖥️ Big Screen) a card on the right of the screen, just above the strip (`above`: px higher, over another card)
function wideCard(h, above) {
  const A = L.arena;
  return { x: A.x + A.w - 14 - 460, y: A.y + FIELD.h * A.s - 40 - h - above, w: 460, h };
}

// where your hat sits on screen (it flies there)
function hatSpot(a) {
  const A = L.arena;
  return { x: A.x + a.player.x * A.s, y: A.y + (a.player.y - 30) * A.s, size: 36 * A.s };
}

function lootFrame(a, dt) {
  if (!loot) return;
  loot.t += dt;
  // the strip clicks as each hat goes past
  const i = Math.round(lootPos());
  if (loot.t < LOOT_SPIN && i !== loot.last) {
    loot.last = i;
    S.sfx('lootTick');
  }
  const rar = R.LOOT_RARITY[loot.rarity];
  if (!loot.shown && loot.t >= LOOT_SPIN) {
    // it stops: a fanfare as big as its rarity
    loot.shown = true;
    S.sfx(loot.rarity === 'legendary' ? 'lootLegend' : loot.rarity === 'epic' ? 'lootEpic' : 'lootRare');
    const c = lootCard();
    const big = loot.rarity === 'legendary';
    screenFx.burst(c.x + c.w / 2, c.y + c.h / 2, big ? 44 : loot.rarity === 'epic' ? 30 : 20, [rar.color, '#ffffff', '#ffe14d'], { layer: 'screen', speed: big ? 560 : 400, life: big ? 1.1 : 0.8, emoji: '✨' });
    if (big) screenFx.flash = Math.max(screenFx.flash, 0.5);
    if (!a.alive) {
      loot.worn = true;
      a.hat = loot.hat;
    }
  }
  if (!loot.dupe && !loot.worn && loot.t >= LOOT_SPIN + 0.5 + LOOT_FLY) {
    // it lands on your head
    loot.worn = true;
    a.hat = loot.hat;
    fx.burst(a.player.x, a.player.y - 34, 22, [rar.color, '#ffffff'], { speed: 340, emoji: '✨' });
    rings.push({ x: a.player.x, y: a.player.y - 30, r0: 10, r1: 140, life: 0.5, max: 0.5, color: LOOT_RGB[loot.rarity] });
    S.sfx('pick');
  }
  if (loot.t >= LOOT_END + 0.35) loot = null;
}

function drawLoot(t, k) {
  if (!loot) return;
  const a = arena;
  const c = lootCard();
  const rar = R.LOOT_RARITY[loot.rarity];
  const rgb = LOOT_RGB[loot.rarity];
  const shown = loot.t >= LOOT_SPIN;
  const since = loot.t - LOOT_SPIN;
  hits.unshift({ x: c.x, y: c.y, w: c.w, h: c.h, fn: () => {} }); // (a click on the card does nothing underneath)
  panel(ctx, c.x, c.y, c.w, c.h, { r: 20, fill: '#160a30', line: shown ? rar.color : '#b46bff', glow: shown ? `rgba(${rgb},${0.6 + 0.3 * Math.sin(t * 8)})` : 'rgba(180,107,255,0.5)' });
  // the box, shaking while it rolls; the rarity's name once it stops
  emo(ctx, k, '📦', c.x + 40, c.y + 36, 42, { rot: shown ? 0 : Math.sin(t * 34) * 0.14 });
  if (shown) {
    const pop = Math.min(1, since / 0.18);
    text(ctx, rar.name + '!', c.x + c.w / 2, c.y + 36, 38 * (0.6 + 0.4 * pop) * (1 + Math.max(0, 0.25 - since) * 1.2), { color: rar.color });
  }
  // the strip, through a window
  const wx = c.x + 14;
  const wy = c.y + 70;
  const ww = c.w - 28;
  const wh = 104;
  const cx = wx + ww / 2;
  const cy = wy + wh / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.roundRect(wx, wy, ww, wh, 14);
  ctx.fill();
  ctx.clip();
  const pos = lootPos();
  const flying = !loot.dupe && since >= 0.5 && a && a.alive;
  for (let i = Math.floor(pos - ww / 2 / LOOT_GAP) - 1; i <= Math.ceil(pos + ww / 2 / LOOT_GAP) + 1; i++) {
    if (i < 0 || i >= loot.items.length) continue;
    const id = loot.items[i];
    const h = R.HATS[id];
    const x = cx + (i - pos) * LOOT_GAP;
    const edge = Math.min(1, Math.abs(x - cx) / (ww / 2));
    const win = shown && i === LOOT_N;
    let alpha = 1 - edge * edge * edge;
    if (shown && !win) alpha *= Math.max(0.25, 1 - since * 3);
    const s = win ? 1 + 0.28 * Math.sin(Math.min(1, since / 0.3) * Math.PI) + 0.1 * Math.min(1, since / 0.3) : 1;
    const tc = LOOT_RGB[h.rarity];
    ctx.save();
    ctx.globalAlpha = alpha;
    if (win) {
      // light rays behind your hat
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x, cy);
      ctx.rotate(t * 1.6);
      for (let r = 0; r < 8; r++) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = `rgba(${tc},0.35)`;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-9, -80);
        ctx.lineTo(9, -80);
        ctx.fill();
      }
      ctx.restore();
    }
    const tw = 88 * s;
    ctx.fillStyle = `rgba(${tc},${win ? 0.5 : 0.28})`;
    ctx.strokeStyle = `rgb(${tc})`;
    ctx.lineWidth = win ? 4 : 3;
    ctx.beginPath();
    ctx.roundRect(x - tw / 2, cy - tw / 2, tw, tw, 14 * s);
    ctx.fill();
    ctx.stroke();
    if (!(win && flying)) emo(ctx, k, h.icon, x, cy, 64 * s);
    if (win && loot.dupe) emo(ctx, k, '🎟️', x + tw / 2 - 12, cy + tw / 2 - 12, 32);
    ctx.restore();
  }
  ctx.restore();
  // the marker: where your hat will stop
  ctx.save();
  ctx.fillStyle = '#ffe14d';
  ctx.shadowColor = '#ffe14d';
  ctx.shadowBlur = 10;
  ctx.fillRect(cx - 2, wy + 6, 4, wh - 12);
  for (const [y0, d] of [[wy - 2, 1], [wy + wh + 2, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx - 13, y0);
    ctx.lineTo(cx + 13, y0);
    ctx.lineTo(cx, y0 + d * 15);
    ctx.fill();
  }
  ctx.restore();
  // under it: the hat's name (it is new) or the tickets it paid (you had it already)
  if (shown) {
    const f = Math.min(1, since / 0.25);
    if (loot.dupe) text(ctx, `+${loot.tickets} 🎟️`, c.x + c.w / 2, c.y + c.h - 26, 32 * f, { color: '#ffe14d' });
    else text(ctx, `NEW! ${R.HATS[loot.hat].name}`, c.x + c.w / 2, c.y + c.h - 26, 28 * f, { color: '#ffffff' });
  }
  // the box flying in from where you caught it
  if (loot.t < 0.3 && a) {
    const f = loot.t / 0.3;
    const A = L.arena;
    const x0 = A.x + loot.from.x * A.s;
    const y0 = A.y + loot.from.y * A.s;
    emo(ctx, k, '📦', x0 + (c.x + 40 - x0) * f, y0 + (c.y + 36 - y0) * f - Math.sin(f * Math.PI) * 120, 60 - f * 18, { rot: f * 6 });
  }
  // (a new hat) it flies out of the strip and onto your head
  if (flying && !loot.worn) {
    const f = Math.min(1, (since - 0.5) / LOOT_FLY);
    const e = f * f * (3 - 2 * f);
    const to = hatSpot(a);
    const mx = (cx + to.x) / 2;
    const my = Math.min(cy, to.y) - 220;
    const x = (1 - e) * (1 - e) * cx + 2 * (1 - e) * e * mx + e * e * to.x;
    const y = (1 - e) * (1 - e) * cy + 2 * (1 - e) * e * my + e * e * to.y;
    ctx.save();
    ctx.shadowColor = rar.color;
    ctx.shadowBlur = 24;
    emo(ctx, k, R.HATS[loot.hat].icon, x, y, 72 + (to.size - 72) * e, { rot: (1 - e) * Math.PI * 2 });
    ctx.restore();
    if (Math.random() < 0.7) screenFx.burst(x, y, 1, [rar.color, '#ffffff'], { layer: 'screen', speed: 90, size: 6, life: 0.45 });
  }
}

// ---------------------------------------------------------------------------
// 📒 Stickers (see book.js): reach a goal and a sticker slaps onto a card at the side, over the other players'
// arenas (just above where a loot box's card goes), then the card slides away again
// ---------------------------------------------------------------------------
const STK_SLAP = 0.32; // seconds until the first sticker lands
const STK_GAP = 0.26; // and between one landing and the next
const STK_HOLD = 2.5; // seconds the card stays after the last one has landed
const STK_MAX = 4; // stickers on one card (more: another card after it)
const STK_H = 196;
const STK_RGB = { common: '255,255,255', rare: '77,166,255', gold: '255,200,61' };
let stickerCards = []; // cards to show, the first one showing: { ids, t, slapped, shake }
let stickerLook = 0; // seconds until the next look for new stickers

const stickerEnd = (c) => STK_SLAP + (c.ids.length - 1) * STK_GAP + STK_HOLD;
function stickerCard(c) {
  const M = L.minis;
  // (on a phone: under the loot box's card; in the Big view at the bottom, or over the top bar while a loot box's
  // card has the bottom, so neither covers your shop)
  const py = L.big ? (loot ? L.hud.y : L.vh - 8 - STK_H) : Math.min(M.y + 240, L.vh - 8 - STK_H);
  const r = L.wide ? wideCard(STK_H, loot ? 226 + 12 : 0) : L.portrait ? { x: (L.vw - 640) / 2, y: py, w: 640, h: STK_H } : { x: M.x, y: M.y + M.h - 226 - 16 - STK_H, w: M.w, h: STK_H };
  const inF = Math.min(1, c.t / 0.28);
  const outF = Math.min(1, Math.max(0, (c.t - stickerEnd(c)) / 0.35));
  const slide = 1 - Math.pow(1 - inF, 3) - outF * outF;
  r.x += (L.vw - r.x + 40) * (1 - slide);
  return r;
}
function stickerSpot(c, i, r) {
  const n = c.ids.length;
  const gap = Math.min(150, (r.w - 60) / n);
  return { x: r.x + r.w / 2 + (i - (n - 1) / 2) * gap, y: r.y + 104 };
}
const bestRarity = (ids) => (ids.some((id) => R.STICKERS[id].rarity === 'gold') ? 'gold' : ids.some((id) => R.STICKERS[id].rarity === 'rare') ? 'rare' : 'common');

function stickerFrame(dt) {
  if ((stickerLook -= dt) <= 0) {
    stickerLook = 0.5;
    const fresh = Book.check();
    for (let i = 0; i < fresh.length; i += STK_MAX) stickerCards.push({ ids: fresh.slice(i, i + STK_MAX), t: 0, slapped: 0, shake: 0 });
  }
  const c = stickerCards[0];
  if (!c || !L) return;
  if (c.t === 0) S.sfx('stickerPeel');
  c.t += dt;
  c.shake = Math.max(0, c.shake - dt * 5);
  // each one lands with a slap: a thwack, a puff of white and a ring in its colour
  while (c.slapped < c.ids.length && c.t >= STK_SLAP + c.slapped * STK_GAP) {
    const i = c.slapped++;
    const d = R.STICKERS[c.ids[i]];
    const at = stickerSpot(c, i, stickerCard(c));
    S.sfx(d.rarity === 'gold' ? 'stickerGold' : d.rarity === 'rare' ? 'stickerShiny' : 'sticker');
    screenFx.burst(at.x, at.y, d.rarity === 'common' ? 12 : 22, ['#ffffff', `rgb(${STK_RGB[d.rarity]})`, '#ffe14d'], { layer: 'screen', speed: d.rarity === 'common' ? 260 : 380, life: 0.55, size: 6, emoji: d.rarity === 'gold' ? '✨' : null });
    c.shake = 1;
  }
  if (c.t >= stickerEnd(c) + 0.35) stickerCards.shift();
}

function drawStickers(t, k) {
  const c = stickerCards[0];
  if (!c || c.t <= 0) return;
  const r = stickerCard(c);
  const top = bestRarity(c.ids);
  const rgb = STK_RGB[top];
  hits.unshift({ x: r.x, y: r.y, w: r.w, h: r.h, fn: () => {} }); // (a click on the card does nothing underneath)
  ctx.save();
  ctx.translate(Math.sin(t * 95) * 6 * c.shake, Math.cos(t * 80) * 3 * c.shake);
  panel(ctx, r.x, r.y, r.w, r.h, { r: 20, fill: '#1d0f45', line: `rgb(${rgb})`, glow: `rgba(${rgb},${0.45 + 0.25 * Math.sin(t * 6)})` });
  // a sheet of paper behind them, like the book's own page
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.roundRect(r.x + 14, r.y + 56, r.w - 28, r.h - 70, 14);
  ctx.fill();
  emo(ctx, k, '📒', r.x + 34, r.y + 30, 34, { rot: Math.sin(t * 3) * 0.08 });
  text(ctx, c.ids.length > 1 ? 'NEW STICKERS!' : 'NEW STICKER!', r.x + 62, r.y + 31, 28, { align: 'left', color: '#ffe14d' });
  const paid = c.ids.slice(0, c.slapped).reduce((s, id) => s + R.STICKER_RARITY[R.STICKERS[id].rarity].tickets, 0);
  if (paid) text(ctx, `+${paid} 🎟️`, r.x + r.w - 18, r.y + 31, 26, { align: 'right', color: '#ffe14d' });
  const size = c.ids.length > 2 ? 80 : 96;
  for (let i = 0; i < c.ids.length; i++) {
    const d = R.STICKERS[c.ids[i]];
    const land = c.t - (STK_SLAP + i * STK_GAP); // (seconds since it landed: below 0, still flying in)
    if (land < -0.22) continue;
    const at = stickerSpot(c, i, r);
    const rest = (R.stickerTilt(d.id) * Math.PI) / 180;
    let s = 1;
    let rot = rest;
    let sx = 1;
    let sy = 1;
    let alpha = 1;
    if (land < 0) {
      // flying in: huge and spinning, then down onto the card
      const u = 1 + land / 0.22;
      s = 2.7 - 1.7 * u * u;
      rot = rest + (1 - u) * (i % 2 ? 1.1 : -1.1);
      alpha = Math.min(1, u * 3);
    } else {
      // slapped down: it squashes flat, then springs back
      const q = Math.exp(-land * 11) * Math.cos(land * 34) * 0.24;
      sx = 1 + q;
      sy = 1 - q;
      // a shiny one keeps glinting
      if (d.rarity !== 'common') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, size * 0.85);
        g.addColorStop(0, `rgba(${STK_RGB[d.rarity]},${0.35 + 0.15 * Math.sin(t * 5 + i)})`);
        g.addColorStop(1, `rgba(${STK_RGB[d.rarity]},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(at.x - size, at.y - size, size * 2, size * 2);
        ctx.restore();
      }
    }
    sticker(ctx, k, d.icon, at.x, at.y, size * s, { rot, sx, sy, alpha });
    if (land >= 0 && d.rarity === 'gold')
      for (let j = 0; j < 3; j++) {
        const a2 = t * 1.7 + (j * Math.PI * 2) / 3;
        emo(ctx, k, '✨', at.x + Math.cos(a2) * size * 0.62, at.y + Math.sin(a2) * size * 0.5, 22, { alpha: 0.5 + 0.5 * Math.sin(t * 7 + j * 2) });
      }
    // (one or two: their names under them)
    if (land >= 0 && c.ids.length <= 2) text(ctx, d.name, at.x, r.y + r.h - 20, 22 * Math.min(1, land / 0.15), { color: d.rarity === 'common' ? '#ffffff' : `rgb(${STK_RGB[d.rarity]})` });
  }
  ctx.restore();
}

function boltPath(x, y) {
  const pts = [{ x: x + (Math.random() - 0.5) * 80, y: -10 }];
  const n = 8;
  for (let i = 1; i < n; i++) pts.push({ x: x + (Math.random() - 0.5) * 70 * (1 - i / n), y: (y * i) / n });
  pts.push({ x, y });
  return pts;
}

// the combo counter: a big number that grows with your streak, and a bar for the time left to keep it going
function drawCombo(k, a, t) {
  if (!a.alive || a.chain < 5 || a.phase === 'break') {
    combo.n = 0;
    return;
  }
  const n = a.chain;
  if (n > combo.n) combo.pop = 1;
  combo.n = n;
  const col = n >= 50 ? '#ff5ab4' : n >= 30 ? '#ff9f4a' : n >= 15 ? '#ffe14d' : '#ffffff';
  const size = 36 + Math.min(n, 60) * 0.4;
  const x = FIELD.w - 22;
  const y = 250;
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.translate(x, y);
  ctx.rotate(-0.08 + Math.sin(t * 3) * 0.02);
  ctx.scale(1 + combo.pop * 0.35, 1 + combo.pop * 0.35);
  text(ctx, `${n}`, 0, 0, size, { align: 'right', color: col });
  text(ctx, 'COMBO', 0, size * 0.62, 17, { align: 'right', color: col, weight: 800 });
  const win = R.CHAIN_WINDOW + (a.passives.streak || 0) * 0.5;
  const f = Math.max(0, Math.min(1, a.chainT / win));
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(-92, size * 0.62 + 14, 92, 6);
  ctx.fillStyle = col;
  ctx.fillRect(-92 * f, size * 0.62 + 14, 92 * f, 6);
  ctx.restore();
  void k;
}

// a synergy: its two pictures fly in from both sides and slam together, then its name
const SYN_LOW_Y = 640;
function drawSynergy(k, s) {
  const d = R.SYNERGIES[s.id];
  if (!d) return;
  const cy = s.low ? SYN_LOW_Y : FIELD.h * 0.42;
  if (s.t < 0.5) {
    const e = (s.t / 0.5) ** 2;
    const gap = (1 - e) * (FIELD.w / 2 + 80);
    emo(ctx, k, d.icons[0], FIELD.w / 2 - 46 - gap, cy, 92, { rot: (1 - e) * -3 });
    emo(ctx, k, d.icons[1], FIELD.w / 2 + 46 + gap, cy, 92, { rot: (1 - e) * 3 });
    return;
  }
  const f = Math.min(1, (s.t - 0.5) / 2.5);
  const sc = 1 + Math.sin(Math.min(1, (s.t - 0.5) * 4) * Math.PI) * 0.3;
  ctx.save();
  ctx.globalAlpha = Math.min(1, (1 - f) * 4);
  const g = ctx.createRadialGradient(FIELD.w / 2, cy, 0, FIELD.w / 2, cy, 200);
  g.addColorStop(0, 'rgba(125,255,176,0.35)');
  g.addColorStop(1, 'rgba(125,255,176,0)');
  ctx.fillStyle = g;
  ctx.fillRect(FIELD.w / 2 - 200, cy - 200, 400, 400);
  emo(ctx, k, d.icons[0], FIELD.w / 2 - 46, cy, 92 * sc, { rot: -0.15 });
  emo(ctx, k, d.icons[1], FIELD.w / 2 + 46, cy, 92 * sc, { rot: 0.15 });
  text(ctx, 'SYNERGY!', FIELD.w / 2, cy + 84, 46, { color: '#7dffb0' });
  text(ctx, d.name, FIELD.w / 2, cy + 128, 30, { color: '#ffffff' });
  text(ctx, d.desc, FIELD.w / 2, cy + 164, 20, { color: '#c9f7d9', weight: 700 });
  ctx.restore();
}

function hitAt(x, y) {
  return hits.some((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
}

function watchTarget() {
  const st = store.state;
  const alive = st.players.filter((p) => p.alive && p.id !== store.me);
  if (watching) {
    const w = alive.find((p) => p.id === watching);
    if (w) return w;
  }
  const best = [...alive].sort((x, y) => y.score - x.score)[0] || null;
  watching = best?.id || null;
  return best;
}

// a player's score right now (the server's list only catches up now and then; their pictures come 8 times a second)
function liveScore(p) {
  if (p.id === store.me && arena) return arena.score;
  return store.minis.get(p.id)?.sc ?? p.score ?? 0;
}

function rankOf(id) {
  const ranked = [...store.state.players].sort((x, y) => liveScore(y) - liveScore(x));
  return ranked.findIndex((p) => p.id === id) + 1;
}

function fmtTime(s) {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// The left panel: you
// ---------------------------------------------------------------------------
function drawHud(t, k) {
  const st = store.state;
  const a = arena;
  const H = L.hud;
  const me = player(store.me);
  if (L.wide) return drawHudWide(t, k);
  if (L.portrait) return drawHudPortrait(t, k);
  let y = H.y;
  const x = H.x;
  const w = H.w;
  // the name of the game
  text(ctx, 'THE EMOJII GAME', x + w / 2 - 22, y + 40, 44, { color: '#ffe14d' });
  text(ctx, '2', x + w / 2 + 196, y + 40, 72, { color: '#ff7ad9' });
  y += 108;

  // the round and the clock
  panel(ctx, x, y, w, 132);
  const total = st.rounds?.length || 6;
  const round = R.ROUNDS[st.round];
  const phaseName = { countdown: 'GET READY', wave: 'WAVE', boss: 'BOSS FIGHT', cleared: 'CLEARED!', break: 'BREAK', ended: 'FINISHED' }[st.phase] || '';
  const phaseColor = { boss: '#ff5ab4', break: '#7dffb0', cleared: '#7dffb0', countdown: '#ffe14d' }[st.phase] || '#9be7ff';
  text(ctx, `ROUND ${Math.min(total, st.roundIdx + 1)} / ${total}`, x + 24, y + 34, 24, { align: 'left', color: '#c9bfff' });
  text(ctx, round?.name || '', x + 24, y + 72, 32, { align: 'left' });
  text(ctx, phaseName, x + 24, y + 108, 22, { align: 'left', color: phaseColor });
  const mut = R.MUTATORS[st.mutator];
  if (st.classic) {
    emo(ctx, k, st.nightmare ? '💀' : '🕹️', x + w - 196, y + 108, 24);
    text(ctx, st.nightmare ? 'NIGHTMARE' : 'CLASSIC', x + w - 178, y + 109, 14, { align: 'left', color: st.nightmare ? '#ff6b81' : '#7dffb0', font: PIXEL, weight: 400 });
  } else if (mut) {
    // this match's twist, as a little badge
    emo(ctx, k, mut.icon, x + w - 196, y + 108, 24);
    text(ctx, mut.name, x + w - 178, y + 109, 18, { align: 'left', color: '#7dffb0', weight: 800 });
  }
  if (st.endsAt) text(ctx, fmtTime((st.endsAt - serverNow()) / 1000), x + w - 24, y + 72, 58, { align: 'right', color: st.phase === 'boss' ? '#ff9ac8' : '#fff' });
  y += 148;

  if (!a) {
    panel(ctx, x, y, w, 140);
    text(ctx, '👀 WATCHING', x + w / 2, y + 70, 40, { color: '#ffe14d' });
    return;
  }

  // score
  panel(ctx, x, y, w, 112, { glow: 'rgba(255,225,77,0.25)' });
  ctx.save();
  ctx.translate(x + 24, y + 58);
  ctx.scale(1 + hud.scoreBump * 0.08, 1 + hud.scoreBump * 0.08);
  text(ctx, Math.round(hud.score).toLocaleString('en-US'), 0, 0, 64, { align: 'left', color: '#ffe14d' });
  ctx.restore();
  const rank = rankOf(store.me);
  drawMultiplier(a, x + w - 150, y + 56, t, k);
  text(ctx, `#${rank}`, x + w - 24, y + 46, 46, { align: 'right', color: rank === 1 ? '#ffe14d' : '#fff' });
  text(ctx, `of ${st.players.length}`, x + w - 24, y + 86, 20, { align: 'right', color: '#c9bfff', weight: 700 });
  for (let i = 0; i < Math.min(me?.badges || 0, 6); i++) emo(ctx, k, '⭐', x + 30 + i * 28, y + 98, 22);
  y += 128;
  if (a.classic) return drawHudClassic(t, k, x, y, w);

  // hearts and coins
  panel(ctx, x, y, w, 84);
  for (let i = 0; i < a.maxHearts; i++) emo(ctx, k, i < a.hearts ? '❤️' : '🖤', x + 34 + i * 44, y + 42, 38, { alpha: i < a.hearts ? 1 : 0.45, sx: i === a.hearts - 1 && a.hearts === 1 ? 1 + Math.sin(t * 10) * 0.12 : 1 });
  for (let i = 0; i < a.shield; i++) emo(ctx, k, '🛡️', x + 34 + (a.maxHearts + i) * 44, y + 42, 36);
  for (const b of hud.broken) {
    // a broken heart falls out of its slot
    const f = b.t / 0.8;
    emo(ctx, k, '💔', x + 34 + b.i * 44 + f * 20, y + 42 + f * f * 70, 40 * (1 + f * 0.3), { rot: f * 1.2, alpha: 1 - f });
  }
  emo(ctx, k, '🪙', x + w - 140, y + 42 - hud.coinBump * 8, 38 * (1 + hud.coinBump * 0.25), { sx: Math.cos(hud.coinBump * Math.PI * 2) });
  text(ctx, String(a.coins), x + w - 112, y + 44, 40 * (1 + hud.coinBump * 0.12), { align: 'left', color: '#ffe14d' });
  y += 100;

  // level
  const need = R.xpFor(a.level);
  text(ctx, `LV ${a.level}`, x + 4, y + 16, 26, { align: 'left', color: '#7dffb0' });
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(x + 92, y + 6, w - 92, 20, 10);
  ctx.fill();
  const xg = ctx.createLinearGradient(x + 92, 0, x + w, 0);
  xg.addColorStop(0, '#3ed16a');
  xg.addColorStop(1, '#7dffb0');
  ctx.fillStyle = xg;
  ctx.beginPath();
  ctx.roundRect(x + 92, y + 6, Math.max(8, (w - 92) * Math.min(1, a.xp / need)), 20, 10);
  ctx.fill();
  if (a.picks > 0) text(ctx, a.phase === 'break' ? `${a.picks} upgrade${a.picks > 1 ? 's' : ''} to pick` : (a.boss ? '⬇️ fly down to pick an upgrade' : '⬆️ fly up to pick an upgrade'), x + 92 + (w - 92) / 2, y + 44, 17, { color: '#7dffb0', weight: 700 });
  y += 62;

  // the power-up you hold, and your hero's special
  const bw = (w - 16) / 2;
  const touch = pointer.touch;
  // power
  const pw = a.power ? R.POWERS[a.power] : null;
  const BH = 168; // (the boxes' height)
  const spin = reelPos(a);
  const lucky = spin != null ? LUCK_RGB[reel.luck] : null;
  panel(ctx, x, y, bw, BH, { glow: lucky ? `rgba(${lucky},0.6)` : pw ? (pw.attack ? 'rgba(255,90,140,0.6)' : 'rgba(90,230,255,0.6)') : null, line: lucky ? `rgb(${lucky})` : pw ? (pw.attack ? '#ff7aa8' : '#7fe0ff') : 'rgba(255,255,255,0.14)' });
  if (spin != null) {
    // a box spinning: the reel, slowing down
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 8, y + 8, bw - 16, 126);
    ctx.clip();
    drawReelStrip(k, x + bw / 2, y + 70, 80, 96, spin);
    ctx.restore();
  } else if (pw) {
    const pop = hud.powerPop || 0;
    emo(ctx, k, pw.icon, x + bw / 2, y + 70, 80 * (1 + pop * 0.45), { rot: Math.sin(t * 5) * 0.1, sx: 1 + Math.sin(t * 8) * 0.04 });
    text(ctx, pw.name, x + bw / 2, y + 124, 22);
    text(ctx, touch ? 'TAP' : 'CLICK / SPACE', x + bw / 2, y + 150, 17, { color: pw.attack ? '#ff9ac0' : '#9be7ff' });
    hits.push({ x, y, w: bw, h: BH, fn: () => (wantFire = true) });
  } else {
    emo(ctx, k, '🎁', x + bw / 2, y + 70, 66, { alpha: 0.3 });
    text(ctx, 'NO POWER-UP', x + bw / 2, y + 136, 18, { color: '#8f86b5', weight: 700 });
  }
  if (!a.classic) drawLuck(k, a, x + bw - 22, y + 22, 22, t);
  // special
  const hero = R.HEROES[a.hero];
  const sx = x + bw + 16;
  const sup = !a.classic && (a.meter || 0) >= R.BEAT.max;
  const ready = a.specialCd <= 0 || sup;
  panel(ctx, sx, y, bw, BH, { glow: sup ? 'rgba(255,122,217,0.6)' : ready ? 'rgba(255,225,77,0.5)' : null, line: sup ? '#ff7ad9' : ready ? '#ffe14d' : 'rgba(255,255,255,0.14)' });
  emo(ctx, k, hero.special.icon, sx + bw / 2, y + 70, sup ? 84 + Math.sin(t * 8) * 4 : 76, { alpha: ready ? 1 : 0.35, rot: ready ? Math.sin(t * 4) * 0.08 : 0 });
  if (!a.classic) drawMeter(k, a, sx + 26, y + 70, t, 1, true);
  if (!ready) {
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(sx + bw / 2, y + 70, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - a.specialCd / hero.special.cd));
    ctx.stroke();
    text(ctx, String(Math.ceil(a.specialCd)), sx + bw / 2, y + 72, 40);
  }
  text(ctx, hero.special.name, sx + bw / 2, y + 124, 22);
  text(ctx, sup ? (touch ? 'SUPER! TAP' : 'SUPER! RIGHT-CLICK') : ready ? (touch ? 'TAP' : 'RIGHT-CLICK / SHIFT') : 'CHARGING', sx + bw / 2, y + 150, 17, { color: sup ? '#ff7ad9' : ready ? '#ffe14d' : '#8f86b5' });
  hits.push({ x: sx, y, w: bw, h: BH, fn: () => (wantSpecial = true) });
  y += BH + 16;

  // weapons and passives, then relics, deals and synergies
  panel(ctx, x, y, w, 186);
  let ix = x + 44;
  for (const [id, lv] of Object.entries(a.weapons)) {
    const evo = a.evolved?.[id];
    if (evo) {
      ctx.save();
      ctx.shadowColor = '#ff7ad9';
      ctx.shadowBlur = 18;
    }
    emo(ctx, k, evo ? R.EVOLUTIONS[id].icon : R.WEAPONS[id].icon, ix, y + 38, evo ? 50 : 44, { rot: evo ? Math.sin(t * 3) * 0.1 : 0 });
    if (evo) ctx.restore();
    if (a.stars?.[id]) text(ctx, `★${a.stars[id]}`, ix + 24, y + 14, 17, { color: '#ffe14d', weight: 800 });
    for (let i = 0; i < R.WEAPONS[id].max; i++) {
      ctx.fillStyle = evo ? '#ff7ad9' : i < lv ? '#ffe14d' : 'rgba(255,255,255,0.18)';
      ctx.fillRect(ix - 24 + i * 10, y + 66, 7, 7);
    }
    ix += 66;
  }
  ix = x + 40;
  for (const [id, lv] of Object.entries(a.passives)) {
    emo(ctx, k, R.PASSIVES[id].icon, ix, y + 104, 34);
    text(ctx, String(lv), ix + 18, y + 120, 16, { color: '#9be7ff' });
    ix += 54;
  }
  if (!Object.keys(a.passives).length) text(ctx, 'upgrades go here', x + w / 2 - 60, y + 106, 18, { color: '#6f6796', weight: 700 });
  // synergies found: a little pair of pictures each, on the right
  Object.keys(a.syn || {}).forEach((id, i) => {
    const d = R.SYNERGIES[id];
    if (!d) return;
    const sx2 = x + w - 40 - i * 62;
    ctx.save();
    ctx.shadowColor = '#7dffb0';
    ctx.shadowBlur = 12;
    emo(ctx, k, d.icons[0], sx2 - 11, y + 100, 24);
    emo(ctx, k, d.icons[1], sx2 + 11, y + 110, 24);
    ctx.restore();
  });
  // relics (and deals, with a red glow): the treasure of this run
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x + 16, y + 132, w - 32, 2);
  const treasure = [...Object.keys(a.relics || {}).map((id) => ['r', id]), ...Object.keys(a.pacts || {}).map((id) => ['p', id])];
  const step = Math.min(42, (w - 50) / Math.max(1, treasure.length));
  treasure.forEach(([kind, id], i) => {
    const d = kind === 'r' ? R.RELICS[id] : R.PACTS[id];
    if (!d) return;
    const pop = hud.relicPop && hud.relicPop.id === (kind === 'r' ? id : `pact:${id}`) ? 1 - hud.relicPop.t / 0.7 : 0;
    const rx = x + 36 + i * step;
    ctx.save();
    ctx.shadowColor = kind === 'p' ? '#ff2a4a' : R.RARITY[d.rarity].color;
    ctx.shadowBlur = kind === 'p' || d.rarity !== 'common' ? 14 : 6;
    emo(ctx, k, d.icon, rx, y + 160, 32 * (1 + pop * 0.7), { alpha: id === 'chick' && kind === 'r' && a.chick ? 0.3 : 1, rot: pop * Math.sin(t * 20) * 0.2 });
    ctx.restore();
  });
  if (!treasure.length) {
    emo(ctx, k, '🧰', x + 36, y + 160, 28, { alpha: 0.3 });
    text(ctx, 'beat a boss for treasure', x + 62, y + 161, 17, { align: 'left', color: '#6f6796', weight: 700 });
  }
  y += 202;

  // the streak meter: keep killing and it sends things at your target all by itself
  const next = R.STREAK_ATTACKS.find(([n]) => n > a.streakSent && a.chain < n) || [a.chain + 20 - (a.chain % 20), 'aub', 1];
  const f = Math.min(1, a.chain / next[0]);
  panel(ctx, x, y, w, Math.min(84, H.y + H.h - y));
  emo(ctx, k, '🔥', x + 34, y + 42, 40, { alpha: a.chain ? 1 : 0.4, sx: 1 + (a.chain ? Math.sin(t * 12) * 0.08 : 0) });
  text(ctx, `${a.chain}`, x + 64, y + 44, 34, { align: 'left', color: a.chain ? '#ffb347' : '#8f86b5' });
  const bx = x + 130;
  const bwid = w - 330;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(bx, y + 34, bwid, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#ff9f1c';
  ctx.beginPath();
  ctx.roundRect(bx, y + 34, Math.max(6, bwid * f), 18, 9);
  ctx.fill();
  emo(ctx, k, R.POWERS[next[1]].icon, x + w - 176, y + 42, 34, { alpha: 0.5 + f * 0.5 });
  // smart bombs (X): one 💣 for each, and the key
  const bombsX = x + w - 140;
  for (let i = 0; i < Math.min(a.bombs, 4); i++) emo(ctx, k, '💣', bombsX + 14 + i * 22, y + 42, 30, { alpha: a.bombs ? 1 : 0.3 });
  if (!a.bombs) emo(ctx, k, '💣', bombsX + 14, y + 42, 30, { alpha: 0.25 });
  if (a.bombs > 4) text(ctx, `+${a.bombs - 4}`, bombsX + 110, y + 44, 20, { color: '#ffe14d' });
  text(ctx, pointer.touch ? 'TAP' : 'X', x + w - 24, y + 72, 16, { align: 'right', color: a.bombs ? '#ffe14d' : '#8f86b5' });
  hits.push({ x: bombsX, y, w: 140, h: 84, fn: () => (wantBomb = true) });
}

// Classic's panel: big and simple. Your hearts, your gun's power (and how close the next 🆙 is), your bombs, your streak.
function drawHudClassic(t, k, x, y, w) {
  const a = arena;
  const H = L.hud;
  // hearts
  panel(ctx, x, y, w, 84);
  for (let i = 0; i < a.maxHearts; i++) emo(ctx, k, i < a.hearts ? '❤️' : '🖤', x + 36 + i * 50, y + 42, 42, { alpha: i < a.hearts ? 1 : 0.45, sx: i === a.hearts - 1 && a.hearts === 1 ? 1 + Math.sin(t * 10) * 0.12 : 1 });
  for (const b of hud.broken) {
    const f = b.t / 0.8;
    emo(ctx, k, '💔', x + 36 + b.i * 50 + f * 20, y + 42 + f * f * 70, 42 * (1 + f * 0.3), { rot: f * 1.2, alpha: 1 - f });
  }
  // (Nightmare) still flawless against this boss? Then it will give a heart back
  if (a.nightmare && a.boss) emo(ctx, k, '🏅', x + w - 44, y + 42, 40, { alpha: a.bossHit ? 0.18 : 1, sx: a.bossHit ? 1 : 1 + Math.sin(t * 6) * 0.06 });
  y += 100;
  // the gun: twelve bars; from the sixth (the Mega Grin) on they are pink
  const gun = a.gun();
  const max = gun >= a.gunTop();
  const mega = gun >= 6;
  panel(ctx, x, y, w, 214, { glow: max ? 'rgba(255,225,77,0.45)' : null, line: max ? '#ffe14d' : 'rgba(255,255,255,0.14)' });
  text(ctx, max ? 'MAX POWER' : `POWER ${gun}`, x + 24, y + 36, 22, { align: 'left', color: max ? '#ffe14d' : '#7dffb0', font: PIXEL, weight: 400 });
  emo(ctx, k, gun >= 7 ? R.CLASSIC_EXTRAS[gun - 7].icon : mega ? '😁' : '✨', x + w - 52, y + 36, 46, { rot: mega ? Math.sin(t * 6) * 0.15 : 0 });
  const n = a.gunTop();
  const pw = (w - 48 - (n - 1) * 5) / n;
  for (let i = 0; i < n; i++) {
    const pop = hud.gunPop && i === gun - 1 ? hud.gunPop : 0;
    const bh = 30 + i * 4.5 + pop * 14; // (each bar a little taller, like a signal meter)
    ctx.fillStyle = i < gun ? (i >= 5 ? '#ff7ad9' : '#ffe14d') : 'rgba(255,255,255,0.12)';
    if (i < gun) {
      ctx.save();
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = max ? 16 : 8;
    }
    ctx.beginPath();
    ctx.roundRect(x + 24 + i * (pw + 5), y + 128 - bh, pw, bh, 6);
    ctx.fill();
    if (i < gun) ctx.restore();
  }
  // the next 🆙: a bar that fills up with every kill
  const f = Math.min(1, a.upKills / a.upNeed());
  emo(ctx, k, '🆙', x + 44, y + 172, 46, { sx: 1 + (f > 0.85 ? Math.sin(t * 12) * 0.08 : 0) });
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(x + 84, y + 162, w - 108, 20, 10);
  ctx.fill();
  ctx.fillStyle = '#7dffb0';
  ctx.beginPath();
  ctx.roundRect(x + 84, y + 162, Math.max(10, (w - 108) * f), 20, 10);
  ctx.fill();
  y += 230;
  // bombs: the only button
  const BH = 150;
  panel(ctx, x, y, w, BH, { glow: a.bombs ? 'rgba(255,225,77,0.3)' : null, line: a.bombs ? '#ffe14d' : 'rgba(255,255,255,0.14)' });
  const nm = a.nightmare;
  const shown = Math.max(a.bombs, nm ? R.NIGHTMARE.bombMax : R.CLASSIC.bombs);
  const pop = nm ? hud.bombPop || 0 : 0;
  for (let i = 0; i < Math.min(shown, 6); i++) emo(ctx, k, '💣', x + 56 + i * 74, y + (nm ? 50 : 62), (nm ? 54 : 62) * (i === a.bombs - 1 ? 1 + pop * 0.3 : 1), { alpha: i < a.bombs ? 1 : 0.18, rot: i < a.bombs ? Math.sin(t * 3 + i) * 0.06 : 0 });
  if (nm) {
    // (Nightmare) grazes fill this bar: full, it gives a bomb
    const gf = Math.min(1, a.grazeBank / R.NIGHTMARE.grazeBomb);
    emo(ctx, k, '✨', x + 38, y + 96, 28, { sx: 1 + (hud.grazePop || 0) * 0.25 });
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(x + 62, y + 88, w - 86, 16, 8);
    ctx.fill();
    ctx.fillStyle = a.bombs >= R.NIGHTMARE.bombMax ? '#ffe14d' : '#bfe8ff';
    ctx.beginPath();
    ctx.roundRect(x + 62, y + 88, Math.max(8, (w - 86) * gf), 16, 8);
    ctx.fill();
  }
  text(ctx, pointer.touch ? 'TAP FOR A BOMB' : 'CLICK · SPACE · X', x + w / 2, y + (nm ? 132 : 124), 18, { color: a.bombs ? '#ffe14d' : '#8f86b5', font: PIXEL, weight: 400 });
  hits.push({ x, y, w, h: BH, fn: () => (wantBomb = true) });
  y += BH + 16;
  // the streak: kills in a row send things at your target all by themselves
  const next = R.STREAK_ATTACKS.find(([s]) => s > a.streakSent && a.chain < s) || [a.chain + 20 - (a.chain % 20), 'aub', 1];
  const sf = Math.min(1, a.chain / next[0]);
  panel(ctx, x, y, w, Math.min(84, H.y + H.h - y));
  emo(ctx, k, '🔥', x + 34, y + 42, 40, { alpha: a.chain ? 1 : 0.4, sx: 1 + (a.chain ? Math.sin(t * 12) * 0.08 : 0) });
  text(ctx, `${a.chain}`, x + 64, y + 44, 34, { align: 'left', color: a.chain ? '#ffb347' : '#8f86b5' });
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(x + 130, y + 34, w - 210, 18, 9);
  ctx.fill();
  ctx.fillStyle = '#ff9f1c';
  ctx.beginPath();
  ctx.roundRect(x + 130, y + 34, Math.max(6, (w - 210) * sf), 18, 9);
  ctx.fill();
  emo(ctx, k, R.POWERS[next[1]].icon, x + w - 44, y + 42, 36, { alpha: 0.5 + sf * 0.5 });
}

function drawHudPortrait(t, k) {
  const st = store.state;
  const a = arena;
  const H = L.hud;
  panel(ctx, H.x, H.y, H.w, H.h);
  const round = R.ROUNDS[st.round];
  text(ctx, `R${st.roundIdx + 1} ${round?.name || ''}`, H.x + 24, H.y + 36, 28, { align: 'left', color: '#c9bfff' });
  if (st.endsAt) text(ctx, fmtTime((st.endsAt - serverNow()) / 1000), H.x + 24, H.y + 92, 48, { align: 'left', color: st.phase === 'boss' ? '#ff9ac8' : '#fff' });
  if (!a) return;
  text(ctx, a.score.toLocaleString('en-US'), H.x + H.w / 2 - 60, H.y + 44, 52, { color: '#ffe14d' });
  // (Classic's five hearts sit a little further left, clear of the power meter)
  for (let i = 0; i < a.maxHearts; i++) emo(ctx, k, i < a.hearts ? '❤️' : '🖤', H.x + H.w / 2 - (a.classic ? 210 : 160) + i * 40, H.y + 98, 34, { alpha: i < a.hearts ? 1 : 0.45 });
  if (a.classic) {
    const gun = a.gun();
    emo(ctx, k, '🆙', H.x + H.w / 2 + 24, H.y + 98, 32);
    // (twelve little bars, as many as fit between the 🆙 and the bombs)
    const gx = H.x + H.w / 2 + 50;
    const step = Math.min(26, (H.x + H.w - 140 - gx) / a.gunTop());
    for (let i = 0; i < a.gunTop(); i++) {
      ctx.fillStyle = i < gun ? (i >= 5 ? '#ff7ad9' : '#ffe14d') : 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.roundRect(gx + i * step, H.y + 84 - (hud.gunPop && i === gun - 1 ? hud.gunPop * 6 : 0), step * 0.75, 30, 4);
      ctx.fill();
    }
    const bx = H.x + H.w - 128;
    panel(ctx, bx, H.y + 10, 110, 110, { line: a.bombs ? '#ffe14d' : 'rgba(255,255,255,0.14)', glow: a.bombs ? 'rgba(255,225,77,0.35)' : null });
    emo(ctx, k, '💣', bx + 55, H.y + 56, 58, { alpha: a.bombs ? 1 : 0.3 });
    text(ctx, `×${a.bombs}`, bx + 55, H.y + 102, 26, { color: a.bombs ? '#ffe14d' : '#8f86b5' });
    if (a.nightmare) {
      // (Nightmare) the grazes towards the next bomb
      ctx.fillStyle = '#bfe8ff';
      ctx.beginPath();
      ctx.roundRect(bx + 10, H.y + 112, Math.max(4, 90 * Math.min(1, a.grazeBank / R.NIGHTMARE.grazeBomb)), 5, 3);
      ctx.fill();
    }
    hits.push({ x: bx, y: H.y + 10, w: 110, h: 110, fn: () => (wantBomb = true) });
    return;
  }
  emo(ctx, k, '🪙', H.x + H.w / 2 + 110, H.y + 98, 32);
  text(ctx, String(a.coins), H.x + H.w / 2 + 132, H.y + 100, 32, { align: 'left', color: '#ffe14d' });
  // power and special buttons
  const pw = a.power ? R.POWERS[a.power] : null;
  const bx = H.x + H.w - 250;
  const spin = reelPos(a);
  panel(ctx, bx, H.y + 10, 110, 110, { line: spin != null ? `rgb(${LUCK_RGB[reel.luck]})` : pw ? '#ff7aa8' : 'rgba(255,255,255,0.14)' });
  if (spin != null) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx + 4, H.y + 14, 102, 102);
    ctx.clip();
    drawReelStrip(k, bx + 55, H.y + 65, 66, 78, spin);
    ctx.restore();
  } else emo(ctx, k, pw ? pw.icon : '🎁', bx + 55, H.y + 65, 66 * (pw ? 1 + (hud.powerPop || 0) * 0.45 : 1), { alpha: pw ? 1 : 0.3 });
  if (!a.classic) drawLuck(k, a, bx + 96, H.y + 26, 16, t);
  if (pw) hits.push({ x: bx, y: H.y + 10, w: 110, h: 110, fn: () => (wantFire = true) });
  const hero = R.HEROES[a.hero];
  const sx = H.x + H.w - 128;
  const sup = !a.classic && (a.meter || 0) >= R.BEAT.max;
  const ready = a.specialCd <= 0 || sup;
  panel(ctx, sx, H.y + 10, 110, 110, { line: sup ? '#ff7ad9' : ready ? '#ffe14d' : 'rgba(255,255,255,0.14)' });
  emo(ctx, k, hero.special.icon, sx + 55, H.y + 65, 64, { alpha: ready ? 1 : 0.35 });
  if (!ready) text(ctx, String(Math.ceil(a.specialCd)), sx + 55, H.y + 66, 36);
  if (!a.classic) drawMeter(k, a, sx + 55, H.y + 106, t, 0.6);
  hits.push({ x: sx, y: H.y + 10, w: 110, h: 110, fn: () => (wantSpecial = true) });
}

function meterRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// ⚡ the super meter: five little cards that fill up pink as you hit PERFECTs and parry (half a card for a GREAT),
// in a row (or a column, filling from the bottom, centred on cx, cy)
function drawMeter(k, a, cx, cy, t, q = 1, column = false) {
  const n = R.BEAT.max;
  const m = a.meter || 0;
  const w = (column ? 24 : 17) * q;
  const h = (column ? 15 : 22) * q;
  const gap = (column ? 5 : 5) * q;
  const full = m >= n;
  for (let i = 0; i < n; i++) {
    const x = column ? cx - w / 2 : cx - (n * w + (n - 1) * gap) / 2 + i * (w + gap);
    const y = column ? cy + (n * h + (n - 1) * gap) / 2 - h - i * (h + gap) : cy - h / 2;
    const fill = Math.max(0, Math.min(1, m - i));
    const bob = full ? Math.sin(t * 9 + i * 0.8) * 3 * q : 0;
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2 + bob);
    ctx.rotate(full ? Math.sin(t * 6 + i) * 0.08 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    meterRect(-w / 2, -h / 2, w, h, 4 * q);
    ctx.fill();
    if (fill > 0) {
      ctx.fillStyle = full ? `hsl(${(t * 240 + i * 50) % 360},90%,72%)` : '#ff7ad9';
      meterRect(-w / 2, h / 2 - h * fill, w, h * fill, 4 * q);
      ctx.fill();
    }
    ctx.strokeStyle = fill >= 1 ? '#ffffff' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2 * q;
    meterRect(-w / 2, -h / 2, w, h, 4 * q);
    ctx.stroke();
    ctx.restore();
  }
  void k;
}

// ---------------------------------------------------------------------------
// The right panel: who you are aiming at, and everybody else's arena
// ---------------------------------------------------------------------------
function drawSide(t, k) {
  if (L.wide) return drawBoardWide(t, k);
  if (L.big) return drawBoard(t, k);
  const st = store.state;
  const M = L.minis;
  const you = st.you || {};
  const me = player(store.me);
  let y = M.y;
  // the target modes
  if (!you.spectator && me) {
    const bw = (M.w - 3 * 10) / 4;
    TARGETS.forEach((tg, i) => {
      const bx = M.x + i * (bw + 10);
      const on = me.targetMode === tg.mode && !me.target;
      panel(ctx, bx, y, bw, 78, { r: 16, fill: on ? 'rgba(255,77,109,0.45)' : 'rgba(20,10,48,0.72)', line: on ? '#ff4d6d' : 'rgba(255,255,255,0.14)', glow: on ? 'rgba(255,77,109,0.5)' : null });
      emo(ctx, k, tg.icon, bx + bw / 2, y + 30, 34);
      text(ctx, tg.name, bx + bw / 2, y + 62, 17, { color: on ? '#fff' : '#c9bfff', weight: 800 });
      hits.push({ x: bx, y, w: bw, h: 78, fn: () => setTarget({ mode: tg.mode }) });
    });
    y += 92;
  }
  // the tiles
  const others = st.players.filter((p) => p.id !== store.me);
  const feedH = L.portrait ? 0 : 236;
  const area = { x: M.x, y, w: M.w, h: M.y + M.h - y - feedH };
  const grid = fitGrid(others.length, area.w, area.h);
  const target = currentTarget(me);
  others.forEach((p, i) => {
    const c = i % grid.cols;
    const r = Math.floor(i / grid.cols);
    const rect = { x: area.x + c * (grid.w + 10), y: area.y + r * (grid.h + 10), w: grid.w, h: grid.h };
    tiles.set(p.id, rect);
    const hover = pointer.vx >= rect.x && pointer.vx <= rect.x + rect.w && pointer.vy >= rect.y && pointer.vy <= rect.y + rect.h;
    drawMini(ctx, k, rect, p, smoothMini(p.id), t, { target: target === p.id, hover });
    hits.push({
      ...rect,
      fn: () => {
        if (arena?.alive && !you.spectator) setTarget({ target: me?.target === p.id ? null : p.id });
        else watching = p.id;
      },
    });
  });
  // the kill feed
  if (feedH) drawFeed(M.x, M.y + M.h - feedH + 10, M.w, feedH - 10, k);
}

// 📺 (the Big view) everybody else as a scoreboard instead of their arenas: who is ahead, their hearts, who you are
// aiming at. Click a row to aim at them (or, once you are out, to watch them). A phone gets a strip of chips.
function drawBoard(t, k) {
  const st = store.state;
  const M = L.minis;
  const you = st.you || {};
  const me = player(store.me);
  let y = M.y;
  // the target modes, as in the Party view
  if (!you.spectator && me) {
    const bh = L.portrait ? 66 : 78;
    const bw = (M.w - 3 * 10) / 4;
    TARGETS.forEach((tg, i) => {
      const bx = M.x + i * (bw + 10);
      const on = me.targetMode === tg.mode && !me.target;
      panel(ctx, bx, y, bw, bh, { r: 16, fill: on ? 'rgba(255,77,109,0.45)' : 'rgba(20,10,48,0.72)', line: on ? '#ff4d6d' : 'rgba(255,255,255,0.14)', glow: on ? 'rgba(255,77,109,0.5)' : null });
      if (L.portrait) {
        emo(ctx, k, tg.icon, bx + 34, y + bh / 2, 30);
        text(ctx, tg.name, bx + 58, y + bh / 2 + 1, 20, { align: 'left', color: on ? '#fff' : '#c9bfff' });
      } else {
        emo(ctx, k, tg.icon, bx + bw / 2, y + 30, 34);
        text(ctx, tg.name, bx + bw / 2, y + 62, 17, { color: on ? '#fff' : '#c9bfff', weight: 800 });
      }
      hits.push({ x: bx, y, w: bw, h: bh, fn: () => setTarget({ mode: tg.mode }) });
    });
    y += bh + 12;
  }
  const target = currentTarget(me);
  const ranked = [...st.players].sort((p, q) => liveScore(q) - liveScore(p));
  const pick = (p) => () => {
    if (p.id === store.me) return;
    if (arena?.alive && !you.spectator) setTarget({ target: me?.target === p.id ? null : p.id });
    else watching = p.id;
  };
  if (L.portrait) {
    // a phone: a chip for everybody else (face, place, score, hearts), as big as the room allows, then the buttons
    const BH = 84;
    drawButtons(M.x, M.y + M.h - BH, M.w, k, BH);
    const others = ranked.filter((p) => p.id !== store.me);
    const room = M.y + M.h - BH - 10 - y;
    let best = null;
    for (const cols of [3, 4, 6]) {
      const rows = Math.max(1, Math.ceil(others.length / cols));
      const cw = (M.w - (cols - 1) * 8) / cols;
      const ch = Math.min(130, (room - (rows - 1) * 8) / rows);
      const size = Math.min(cw / 1.9, ch);
      if (!best || size > best.size) best = { cols, cw, ch, size };
    }
    const { cols, cw, ch } = best;
    others.forEach((p, i) => {
      const rect = { x: M.x + (i % cols) * (cw + 8), y: y + Math.floor(i / cols) * (ch + 8), w: cw, h: ch };
      chip(k, rect, p, ranked.indexOf(p) + 1, target === p.id, t);
      tiles.set(p.id, rect);
      hits.push({ ...rect, fn: pick(p) });
    });
    return;
  }
  // a big screen: one row each, best first (you in yellow)
  const feedH = 236;
  const rowH = Math.min(84, (M.y + M.h - feedH - y - 24) / Math.max(1, ranked.length) - 6);
  panel(ctx, M.x, y, M.w, ranked.length * (rowH + 6) + 14, { r: 20 });
  y += 10;
  ranked.forEach((p, i) => {
    const rect = { x: M.x + 8, y, w: M.w - 16, h: rowH };
    row(k, rect, p, i + 1, target === p.id, p.id === store.me, t);
    if (p.id !== store.me) {
      tiles.set(p.id, rect);
      hits.push({ ...rect, fn: pick(p) });
    }
    y += rowH + 6;
  });
  drawFeed(M.x, M.y + M.h - feedH + 10, M.w, feedH - 10, k);
}

// one player's row on the scoreboard: place, face (with hat), name, hearts, score
function row(k, r, p, place, aimed, mine, t) {
  const snap = store.minis.get(p.id);
  const alive = p.alive && (!snap || snap.al);
  const hover = !mine && pointer.vx >= r.x && pointer.vx <= r.x + r.w && pointer.vy >= r.y && pointer.vy <= r.y + r.h;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, 14);
  ctx.fillStyle = mine ? 'rgba(255,225,77,0.2)' : aimed ? 'rgba(255,77,109,0.22)' : hover ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.05)';
  ctx.fill();
  if (aimed || mine) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = aimed ? '#ff4d6d' : '#ffe14d';
    ctx.stroke();
  }
  ctx.restore();
  const cy = r.y + r.h / 2;
  const z = Math.max(0.8, Math.min(1.35, r.h / 62)); // (everything grows with the row)
  const medal = ['🥇', '🥈', '🥉'][place - 1];
  if (medal) emo(ctx, k, medal, r.x + 28, cy, 30 * z);
  else text(ctx, String(place), r.x + 28, cy + 1, 24 * z, { color: '#c9bfff' });
  const hero = R.HEROES[p.hero] || R.HEROES.classic;
  const face = !alive ? '😵' : snap?.asc ? '🗿' : hero.icon;
  const fx0 = r.x + 56 + 22 * z;
  emo(ctx, k, face, fx0, cy + 2, r.h * 0.7, { alpha: alive ? 1 : 0.55 });
  if (p.hat && R.HATS[p.hat] && alive) emo(ctx, k, R.HATS[p.hat].icon, fx0, cy - r.h * 0.3, r.h * 0.38, { rot: -0.15 });
  const nx = fx0 + r.h * 0.4 + 6;
  const sw = 150 * z; // (room for the score)
  ctx.save();
  ctx.beginPath();
  ctx.rect(nx, r.y, r.x + r.w - sw - nx, r.h);
  ctx.clip();
  text(ctx, p.name, nx + 2, cy - (alive && snap ? 9 * z : 0), 22 * z, { align: 'left', color: mine ? '#ffe14d' : alive ? '#fff' : '#8f86b5' });
  const hs = 19 * z;
  const nh = Math.min(snap?.mh || 0, 6);
  if (alive && snap) for (let i = 0; i < nh; i++) emo(ctx, k, i < snap.h ? '❤️' : '🖤', nx + 10 + i * hs, cy + 14 * z, 15 * z, { alpha: i < snap.h ? 1 : 0.4 });
  for (let i = 0; i < Math.min(p.badges || 0, 4); i++) emo(ctx, k, '⭐', nx + 10 + nh * hs + 8 + i * 17 * z, cy + 14 * z, 14 * z);
  ctx.restore();
  text(ctx, liveScore(p).toLocaleString('en-US'), r.x + r.w - 14, cy + 1, 26 * z, { align: 'right', color: mine ? '#ffe14d' : alive ? '#ffd36b' : '#8f86b5' });
  if (aimed) emo(ctx, k, '🎯', r.x + r.w - sw, cy, 26 * z, { rot: Math.sin(t * 4) * 0.15 });
}

// (a phone, in the Big view) one player's chip: face, score, hearts
function chip(k, r, p, place, aimed, t) {
  const snap = store.minis.get(p.id);
  const alive = p.alive && (!snap || snap.al);
  const z = Math.max(0.7, Math.min(1.5, r.h / 90)); // (everything grows with the chip)
  panel(ctx, r.x, r.y, r.w, r.h, { r: 16, fill: aimed ? 'rgba(255,77,109,0.35)' : 'rgba(20,10,48,0.72)', line: aimed ? '#ff4d6d' : 'rgba(255,255,255,0.14)' });
  const hero = R.HEROES[p.hero] || R.HEROES.classic;
  const fx0 = r.x + 14 + r.h * 0.3;
  emo(ctx, k, !alive ? '😵' : snap?.asc ? '🗿' : hero.icon, fx0, r.y + r.h * 0.42, r.h * 0.52, { alpha: alive ? 1 : 0.55 });
  if (p.hat && R.HATS[p.hat] && alive) emo(ctx, k, R.HATS[p.hat].icon, fx0, r.y + r.h * 0.14, r.h * 0.28, { rot: -0.15 });
  if (alive && snap) text(ctx, `❤️${snap.h}`, fx0, r.y + r.h - 16 * z, 20 * z, { color: '#ff9ab0' });
  else if (!alive) text(ctx, 'OUT', fx0, r.y + r.h - 16 * z, 18 * z, { color: '#8f86b5' });
  const medal = ['🥇', '🥈', '🥉'][place - 1];
  if (medal) emo(ctx, k, medal, r.x + r.w - 22 * z, r.y + 24 * z, 30 * z);
  else text(ctx, `#${place}`, r.x + r.w - 10, r.y + 22 * z, 24 * z, { align: 'right', color: '#c9bfff' });
  const sc = liveScore(p);
  text(ctx, sc >= 100000 ? `${Math.floor(sc / 1000)}k` : sc.toLocaleString('en-US'), r.x + r.w - 10, r.y + r.h - 24 * z, 30 * z, { align: 'right', color: alive ? '#ffd36b' : '#8f86b5' });
  if (aimed) emo(ctx, k, '🎯', r.x + r.w * 0.5, r.y + 24 * z, 26 * z, { rot: Math.sin(t * 4) * 0.15 });
}

// whom your attacks would go to right now (a guess for the modes that the server decides)
function currentTarget(me) {
  if (!me) return null;
  if (me.target) return me.target;
  const others = store.state.players.filter((p) => p.alive && p.id !== me.id);
  if (me.targetMode === 'leader') return [...others].sort((a, b) => b.score - a.score)[0]?.id || null;
  if (me.targetMode === 'weakest') return [...others].sort((a, b) => (store.minis.get(a.id)?.h ?? 9) - (store.minis.get(b.id)?.h ?? 9))[0]?.id || null;
  return null;
}

function fitGrid(n, w, h) {
  const aspect = (FIELD.h / FIELD.w);
  let best = { cols: 1, w: 0, h: 0 };
  for (let cols = 1; cols <= 6; cols++) {
    const rows = Math.max(1, Math.ceil(n / cols));
    let tw = (w - (cols - 1) * 10) / cols;
    let th = (tw - 8) * aspect + 34;
    if (rows * th + (rows - 1) * 10 > h) {
      th = (h - (rows - 1) * 10) / rows;
      tw = (th - 34) / aspect + 8;
    }
    if (tw > best.w) best = { cols, w: tw, h: th };
  }
  return best;
}

const EMOTES = ['😂', '😱', '😡', '🥳', '😈', '💩'];
// the row of buttons: emotes, the view, sound, leave (over the kill feed; at the bottom of a phone in the Big view)
function drawButtons(x, y, w, k, bh) {
  const n = EMOTES.length + (wide ? 2 : 3);
  const bw = (w - (n - 1) * 8) / n;
  const items = [
    ...EMOTES.map((e) => ({ icon: e, fn: () => send('emote', { emote: e }).catch(() => {}) })),
    ...(wide ? [] : [{ icon: bigView ? '👥' : '📺', fn: toggleView }]),
    { icon: S.isMuted() ? '🔇' : '🔊', fn: () => S.setMuted(!S.isMuted()) },
    { icon: '🚪', fn: () => confirm('Leave this match?') && leaveGame() },
  ];
  items.forEach((it, i) => {
    const bx = x + i * (bw + 8);
    const hover = pointer.vx >= bx && pointer.vx <= bx + bw && pointer.vy >= y && pointer.vy <= y + bh;
    panel(ctx, bx, y, bw, bh, { r: 14, fill: hover ? 'rgba(255,255,255,0.18)' : 'rgba(20,10,48,0.72)' });
    emo(ctx, k, it.icon, bx + bw / 2, y + bh / 2, (hover ? 38 : 32) * Math.min(1.4, bh / 56));
    hits.push({ x: bx, y, w: bw, h: bh, fn: it.fn });
  });
}

function drawFeed(x, y, w, h, k) {
  const st = store.state;
  drawButtons(x, y, w, k, 56);
  y += 66;
  h -= 66;
  panel(ctx, x, y, w, h, { r: 16 });
  const rows = (st.feed || []).slice(-4).reverse();
  if (!rows.length) {
    text(ctx, '⚔️  knockouts show up here', x + w / 2, y + h / 2, 18, { color: '#6f6796', weight: 700 });
    return;
  }
  rows.forEach((f, i) => {
    const ry = y + 24 + i * 36;
    const from = player(f.from);
    const to = player(f.to);
    ctx.globalAlpha = 1 - i * 0.18;
    if (f.kind === 'ko') {
      if (from) text(ctx, from.name, x + 20, ry, 20, { align: 'left', color: from.id === store.me ? '#ffe14d' : '#fff' });
      emo(ctx, k, from ? '💥' : '💀', x + w / 2, ry, 24);
      if (to) text(ctx, to.name, x + w - 20, ry, 20, { align: 'right', color: to.id === store.me ? '#ffe14d' : '#ff9ab0' });
    } else if (f.kind === 'boss' && from) {
      text(ctx, from.name, x + 20, ry, 20, { align: 'left', color: from.id === store.me ? '#ffe14d' : '#fff' });
      emo(ctx, k, '🏆', x + w / 2, ry, 24);
      text(ctx, 'boss down', x + w - 20, ry, 18, { align: 'right', color: '#7dffb0', weight: 700 });
    }
    ctx.globalAlpha = 1;
  });
}

function drawBeam(b, k) {
  const from = tiles.get(b.from);
  const to = tiles.get(b.to);
  if (!from || !to) return;
  const f = Math.min(1, b.t / 0.6);
  const x0 = from.x + from.w / 2;
  const y0 = from.y + from.h / 2;
  const x1 = to.x + to.w / 2;
  const y1 = to.y + to.h / 2;
  const cx = (x0 + x1) / 2;
  const cy = Math.min(y0, y1) - 160;
  const at = (s) => ({ x: (1 - s) * (1 - s) * x0 + 2 * (1 - s) * s * cx + s * s * x1, y: (1 - s) * (1 - s) * y0 + 2 * (1 - s) * s * cy + s * s * y1 });
  ctx.save();
  ctx.globalAlpha = b.t > 0.6 ? 1 - (b.t - 0.6) / 0.3 : 1;
  ctx.strokeStyle = '#ff4d6d';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#ff4d6d';
  ctx.shadowBlur = 20;
  ctx.setLineDash([14, 10]);
  ctx.lineDashOffset = -b.t * 200;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let s = 0.05; s <= f; s += 0.05) {
    const p = at(s);
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();
  const p = at(f);
  emo(ctx, k, R.POWERS[b.kind]?.icon || '💥', p.x, p.y, 56, { rot: b.t * 8 });
  if (f >= 1 && !b.hit && (b.hit = true)) screenFx.burst(x1, y1, 16, ['#ff4d6d', '#ffe14d', '#ffffff'], { layer: 'screen', speed: 360 });
}

// ---------------------------------------------------------------------------
// 🖥️ Big Screen: the field is the whole screen and everything you need sits on top of it, round the edges, like an
// arcade game: top left your score and kit, top middle the stage and the clock (the boss's bar under it), top right
// everybody else; along the bottom, either side of the shop, your hearts, coins and level, then your power-up,
// special, streak and bombs.
// ---------------------------------------------------------------------------
const GLASS = 'rgba(14,8,36,0.62)'; // (the panels over the field: see-through enough to spot a bullet behind)

function drawHudWide(t, k) {
  const st = store.state;
  const a = arena;
  const A = L.arena;
  const s = A.s;
  const me = player(store.me);
  // ---- top middle: the stage and the clock ----
  const total = st.rounds?.length || 6;
  const round = R.ROUNDS[st.round];
  const cx = A.x + A.w / 2;
  const phaseName = { countdown: 'GET READY', wave: 'WAVE', boss: 'BOSS FIGHT', cleared: 'CLEARED!', break: 'BREAK', ended: 'FINISHED' }[st.phase] || '';
  const phaseColor = { boss: '#ff5ab4', break: '#7dffb0', cleared: '#7dffb0', countdown: '#ffe14d' }[st.phase] || '#9be7ff';
  panel(ctx, cx - 300, A.y + 10, 600, 68, { r: 26, fill: GLASS });
  text(ctx, `STAGE ${Math.min(total, st.roundIdx + 1)}/${total} · ${phaseName}`, cx - 272, A.y + 30, 17, { align: 'left', color: phaseColor });
  text(ctx, round?.name || '', cx - 272, A.y + 57, 28, { align: 'left' });
  const mut = R.MUTATORS[st.mutator];
  if (mut) emo(ctx, k, mut.icon, cx + 120, A.y + 44, 34);
  if (st.endsAt) text(ctx, fmtTime((st.endsAt - serverNow()) / 1000), cx + 276, A.y + 46, 44, { align: 'right', color: st.phase === 'boss' ? '#ff9ac8' : '#fff' });

  // ---- top left: your score ----
  const x = A.x + 14;
  let y = A.y + 10;
  const w = 480;
  if (!a) {
    panel(ctx, x, y, w, 90, { r: 22, fill: GLASS });
    text(ctx, '👀 WATCHING', x + w / 2, y + 46, 38, { color: '#ffe14d' });
    return;
  }
  panel(ctx, x, y, w, 104, { r: 22, fill: GLASS, glow: 'rgba(255,225,77,0.18)' });
  ctx.save();
  ctx.translate(x + 22, y + 50);
  ctx.scale(1 + hud.scoreBump * 0.08, 1 + hud.scoreBump * 0.08);
  text(ctx, Math.round(hud.score).toLocaleString('en-US'), 0, 0, 58, { align: 'left', color: '#ffe14d' });
  ctx.restore();
  for (let i = 0; i < Math.min(me?.badges || 0, 6); i++) emo(ctx, k, '⭐', x + 30 + i * 26, y + 90, 20);
  drawMultiplier(a, x + w - 156, y + 52, t, k);
  const rank = rankOf(store.me);
  text(ctx, `#${rank}`, x + w - 20, y + 42, 44, { align: 'right', color: rank === 1 ? '#ffe14d' : '#fff' });
  text(ctx, `of ${st.players.length}`, x + w - 20, y + 80, 18, { align: 'right', color: '#c9bfff', weight: 700 });
  y += 114;

  // ...and your kit: weapons (with their levels), upgrades; under them relics, deals and synergies
  const treasure = [...Object.keys(a.relics || {}).map((id) => ['r', id]), ...Object.keys(a.pacts || {}).map((id) => ['p', id])];
  const syns = Object.keys(a.syn || {}).filter((id) => R.SYNERGIES[id]);
  const kitH = treasure.length || syns.length ? 116 : 72;
  panel(ctx, x, y, w, kitH, { r: 22, fill: GLASS });
  let ix = x + 34;
  for (const [id, lv] of Object.entries(a.weapons)) {
    const evo = a.evolved?.[id];
    if (evo) {
      ctx.save();
      ctx.shadowColor = '#ff7ad9';
      ctx.shadowBlur = 18;
    }
    emo(ctx, k, evo ? R.EVOLUTIONS[id].icon : R.WEAPONS[id].icon, ix, y + 30, evo ? 44 : 38, { rot: evo ? Math.sin(t * 3) * 0.1 : 0 });
    if (evo) ctx.restore();
    if (a.stars?.[id]) text(ctx, `★${a.stars[id]}`, ix + 21, y + 8, 15, { color: '#ffe14d', weight: 800 });
    for (let i = 0; i < R.WEAPONS[id].max; i++) {
      ctx.fillStyle = evo ? '#ff7ad9' : i < lv ? '#ffe14d' : 'rgba(255,255,255,0.18)';
      ctx.fillRect(ix - 22 + i * 9, y + 56, 6, 6);
    }
    ix += 58;
  }
  ix += 6;
  for (const [id, lv] of Object.entries(a.passives)) {
    if (ix > x + w - 24) break;
    emo(ctx, k, R.PASSIVES[id].icon, ix, y + 32, 30);
    text(ctx, String(lv), ix + 16, y + 48, 15, { color: '#9be7ff' });
    ix += 44;
  }
  if (kitH > 72) {
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 16, y + 70, w - 32, 2);
    const step = Math.min(36, (w - 60 - syns.length * 52) / Math.max(1, treasure.length));
    treasure.forEach(([kind, id], i) => {
      const d = kind === 'r' ? R.RELICS[id] : R.PACTS[id];
      if (!d) return;
      const pop = hud.relicPop && hud.relicPop.id === (kind === 'r' ? id : `pact:${id}`) ? 1 - hud.relicPop.t / 0.7 : 0;
      ctx.save();
      ctx.shadowColor = kind === 'p' ? '#ff2a4a' : R.RARITY[d.rarity].color;
      ctx.shadowBlur = kind === 'p' || d.rarity !== 'common' ? 14 : 6;
      emo(ctx, k, d.icon, x + 30 + i * step, y + 94, 28 * (1 + pop * 0.7), { alpha: id === 'chick' && kind === 'r' && a.chick ? 0.3 : 1, rot: pop * Math.sin(t * 20) * 0.2 });
      ctx.restore();
    });
    syns.forEach((id, i) => {
      const d = R.SYNERGIES[id];
      const sx2 = x + w - 34 - i * 52;
      ctx.save();
      ctx.shadowColor = '#7dffb0';
      ctx.shadowBlur = 12;
      emo(ctx, k, d.icons[0], sx2 - 10, y + 88, 22);
      emo(ctx, k, d.icons[1], sx2 + 10, y + 98, 22);
      ctx.restore();
    });
  }

  // ---- along the bottom: either side of the shop ----
  const rects = a.shopRects();
  const fieldB = A.y + FIELD.h * s; // (the strip starts here)
  const bh = A.y + A.h - fieldB;
  const shopL = A.x + (rects.length ? rects[0].x - 10 : FIELD.w / 2) * s;
  const shopR = A.x + (rects.length ? rects[rects.length - 1].x + rects[rects.length - 1].w + 10 : FIELD.w / 2) * s;
  // left: hearts (and shields), then coins and your level
  const lx = A.x + 22;
  const lw = shopL - 22 - lx;
  const n = a.maxHearts + a.shield;
  const hs = Math.min(46, lw / Math.max(1, n));
  for (let i = 0; i < a.maxHearts; i++) emo(ctx, k, i < a.hearts ? '❤️' : '🖤', lx + 20 + i * hs, fieldB + 36, 38, { alpha: i < a.hearts ? 1 : 0.45, sx: i === a.hearts - 1 && a.hearts === 1 ? 1 + Math.sin(t * 10) * 0.12 : 1 });
  for (let i = 0; i < a.shield; i++) emo(ctx, k, '🛡️', lx + 20 + (a.maxHearts + i) * hs, fieldB + 36, 36);
  for (const b of hud.broken) {
    const f = b.t / 0.8;
    emo(ctx, k, '💔', lx + 20 + b.i * hs + f * 20, fieldB + 36 + f * f * 70, 40 * (1 + f * 0.3), { rot: f * 1.2, alpha: 1 - f });
  }
  emo(ctx, k, '🪙', lx + 20, fieldB + 96 - hud.coinBump * 8, 34 * (1 + hud.coinBump * 0.25), { sx: Math.cos(hud.coinBump * Math.PI * 2) });
  text(ctx, String(a.coins), lx + 44, fieldB + 98, 34 * (1 + hud.coinBump * 0.12), { align: 'left', color: '#ffe14d' });
  const need = R.xpFor(a.level);
  const gx = lx + 150;
  text(ctx, `LV ${a.level}`, gx, fieldB + 98, 24, { align: 'left', color: '#7dffb0' });
  const bx0 = gx + 74;
  const bw0 = Math.max(40, lx + lw - bx0);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(bx0, fieldB + 88, bw0, 18, 9);
  ctx.fill();
  const xg = ctx.createLinearGradient(bx0, 0, bx0 + bw0, 0);
  xg.addColorStop(0, '#3ed16a');
  xg.addColorStop(1, '#7dffb0');
  ctx.fillStyle = xg;
  ctx.beginPath();
  ctx.roundRect(bx0, fieldB + 88, Math.max(8, bw0 * Math.min(1, a.xp / need)), 18, 9);
  ctx.fill();
  if (a.picks > 0) {
    const msg = a.phase === 'break' ? `⬆️ ${a.picks} upgrade${a.picks > 1 ? 's' : ''} to pick` : a.boss ? '⬇️ fly down for your upgrade' : '⬆️ fly up for your upgrade';
    text(ctx, msg, lx, fieldB - 24, 22, { align: 'left', color: '#7dffb0' });
  }

  // right: your power-up, your special, then your streak and bombs (none of it, once you are out)
  if (!a.alive) return;
  const touch = pointer.touch;
  const rx = shopR + 18;
  const BW = 124;
  const by = fieldB + 8;
  const BH = bh - 16;
  // power
  const pw = a.power ? R.POWERS[a.power] : null;
  const spin = reelPos(a);
  const lucky = spin != null ? LUCK_RGB[reel.luck] : null;
  panel(ctx, rx, by, BW, BH, { r: 18, glow: lucky ? `rgba(${lucky},0.6)` : pw ? (pw.attack ? 'rgba(255,90,140,0.6)' : 'rgba(90,230,255,0.6)') : null, line: lucky ? `rgb(${lucky})` : pw ? (pw.attack ? '#ff7aa8' : '#7fe0ff') : 'rgba(255,255,255,0.14)' });
  if (spin != null) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx + 6, by + 6, BW - 12, BH - 12);
    ctx.clip();
    drawReelStrip(k, rx + BW / 2, by + BH / 2 - 6, 62, 74, spin);
    ctx.restore();
  } else if (pw) {
    const pop = hud.powerPop || 0;
    emo(ctx, k, pw.icon, rx + BW / 2, by + 48, 62 * (1 + pop * 0.45), { rot: Math.sin(t * 5) * 0.1, sx: 1 + Math.sin(t * 8) * 0.04 });
    text(ctx, touch ? 'TAP' : 'SPACE', rx + BW / 2, by + BH - 16, 16, { color: pw.attack ? '#ff9ac0' : '#9be7ff' });
    hits.push({ x: rx, y: by, w: BW, h: BH, fn: () => (wantFire = true) });
  } else emo(ctx, k, '🎁', rx + BW / 2, by + BH / 2, 54, { alpha: 0.25 });
  drawLuck(k, a, rx + BW - 16, by + 16, 16, t);
  // special
  const hero = R.HEROES[a.hero];
  const sx = rx + BW + 10;
  const sup = (a.meter || 0) >= R.BEAT.max;
  const ready = a.specialCd <= 0 || sup;
  panel(ctx, sx, by, BW, BH, { r: 18, glow: sup ? 'rgba(255,122,217,0.6)' : ready ? 'rgba(255,225,77,0.5)' : null, line: sup ? '#ff7ad9' : ready ? '#ffe14d' : 'rgba(255,255,255,0.14)' });
  emo(ctx, k, hero.special.icon, sx + BW / 2 + 8, by + 48, sup ? 64 + Math.sin(t * 8) * 3 : 58, { alpha: ready ? 1 : 0.35, rot: ready ? Math.sin(t * 4) * 0.08 : 0 });
  drawMeter(k, a, sx + 16, by + 48, t, 0.62, true);
  if (!ready) {
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(sx + BW / 2 + 8, by + 48, 38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - a.specialCd / hero.special.cd));
    ctx.stroke();
    text(ctx, String(Math.ceil(a.specialCd)), sx + BW / 2 + 8, by + 50, 32);
  }
  text(ctx, sup ? 'SUPER!' : ready ? (touch ? 'TAP' : 'SHIFT') : '', sx + BW / 2, by + BH - 16, 16, { color: sup ? '#ff7ad9' : '#ffe14d' });
  hits.push({ x: sx, y: by, w: BW, h: BH, fn: () => (wantSpecial = true) });
  // streak (it sends things at your target all by itself) and bombs
  const qx = sx + BW + 10;
  const qw = Math.max(110, A.x + A.w - 22 - qx);
  panel(ctx, qx, by, qw, BH, { r: 18 });
  const next = R.STREAK_ATTACKS.find(([m]) => m > a.streakSent && a.chain < m) || [a.chain + 20 - (a.chain % 20), 'aub', 1];
  const f = Math.min(1, a.chain / next[0]);
  emo(ctx, k, '🔥', qx + 30, by + 30, 34, { alpha: a.chain ? 1 : 0.4, sx: 1 + (a.chain ? Math.sin(t * 12) * 0.08 : 0) });
  text(ctx, String(a.chain), qx + 54, by + 32, 30, { align: 'left', color: a.chain ? '#ffb347' : '#8f86b5' });
  emo(ctx, k, R.POWERS[next[1]].icon, qx + qw - 26, by + 30, 28, { alpha: 0.5 + f * 0.5 });
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(qx + 14, by + 56, qw - 28, 12, 6);
  ctx.fill();
  ctx.fillStyle = '#ff9f1c';
  ctx.beginPath();
  ctx.roundRect(qx + 14, by + 56, Math.max(6, (qw - 28) * f), 12, 6);
  ctx.fill();
  for (let i = 0; i < Math.min(Math.max(a.bombs, 1), 4); i++) emo(ctx, k, '💣', qx + 28 + i * 26, by + BH - 22, 28, { alpha: a.bombs ? 1 : 0.25 });
  if (a.bombs > 4) text(ctx, `+${a.bombs - 4}`, qx + 28 + 4 * 26, by + BH - 20, 18, { color: '#ffe14d' });
  text(ctx, touch ? 'TAP' : 'X', qx + qw - 16, by + BH - 20, 16, { align: 'right', color: a.bombs ? '#ffe14d' : '#8f86b5' });
  hits.push({ x: qx, y: by + BH / 2, w: qw, h: BH / 2, fn: () => (wantBomb = true) });
}

// (🖥️ Big Screen) everybody else, top right: the buttons, whom you aim at, then a slim scoreboard (the best seven,
// and you); under it, knockouts from the last few seconds
const BOARD_ROWS = 8;
// (it lies over the field, so it fades right down while the boss, or you, are behind it: last frame's box)
const boardBox = { x: 0, y: 0, w: 0, h: 0 };
let boardFade = 1;
let boardT = 0;
function boardAlpha(t) {
  const dt = Math.min(0.1, Math.max(0, t - boardT));
  boardT = t;
  const A = L.arena;
  const B = boardBox;
  const behind = (fx, fy, r) => {
    const cx = A.x + fx * A.s;
    const cy = A.y + fy * A.s;
    const cr = r * A.s;
    return cx + cr > B.x && cx - cr < B.x + B.w && cy + cr > B.y && cy - cr < B.y + B.h;
  };
  const a = arena;
  const under = !!a && a.alive && ((a.boss && a.boss.hp > 0 && behind(a.boss.x, a.boss.y, (a.boss.def?.size || 150) * 0.42)) || behind(a.player.x, a.player.y, 34));
  boardFade += ((under ? 0.18 : 1) - boardFade) * Math.min(1, dt * 9);
  return boardFade;
}
function drawBoardWide(t, k) {
  const st = store.state;
  const A = L.arena;
  const you = st.you || {};
  const me = player(store.me);
  const w = 400;
  const x = A.x + A.w - 14 - w;
  let y = A.y + 10;
  const fade = boardAlpha(t);
  ctx.globalAlpha = fade;
  drawButtons(x, y, w, k, 46);
  y += 56;
  if (!you.spectator && me) {
    const bw = (w - 3 * 8) / 4;
    TARGETS.forEach((tg, i) => {
      const bx = x + i * (bw + 8);
      const on = me.targetMode === tg.mode && !me.target;
      panel(ctx, bx, y, bw, 50, { r: 14, fill: on ? 'rgba(255,77,109,0.5)' : GLASS, line: on ? '#ff4d6d' : 'rgba(255,255,255,0.14)', glow: on ? 'rgba(255,77,109,0.5)' : null });
      emo(ctx, k, tg.icon, bx + 26, y + 25, 28);
      text(ctx, tg.name, bx + 46, y + 26, 15, { align: 'left', color: on ? '#fff' : '#c9bfff', weight: 800 });
      hits.push({ x: bx, y, w: bw, h: 50, fn: () => setTarget({ mode: tg.mode }) });
    });
    y += 60;
  }
  const target = currentTarget(me);
  const ranked = [...st.players].sort((p, q) => liveScore(q) - liveScore(p));
  // (the best seven, and you at the bottom if you are not one of them)
  let shown = ranked.slice(0, BOARD_ROWS);
  const mine = ranked.findIndex((p) => p.id === store.me);
  if (mine >= BOARD_ROWS) shown = [...ranked.slice(0, BOARD_ROWS - 1), ranked[mine]];
  const rowH = 44;
  panel(ctx, x, y, w, shown.length * (rowH + 4) + 12, { r: 18, fill: 'rgba(14,8,36,0.5)' });
  y += 8;
  for (const p of shown) {
    const rect = { x: x + 6, y, w: w - 12, h: rowH };
    row(k, rect, p, ranked.indexOf(p) + 1, target === p.id, p.id === store.me, t);
    if (p.id !== store.me) {
      tiles.set(p.id, rect);
      hits.push({
        ...rect,
        fn: () => {
          if (arena?.alive && !you.spectator) setTarget({ target: me?.target === p.id ? null : p.id });
          else watching = p.id;
        },
      });
    }
    y += rowH + 4;
  }
  // (the rest, out of sight: their attacks still fly in from the edge of the board)
  for (const p of ranked) if (!tiles.has(p.id) && p.id !== store.me) tiles.set(p.id, { x, y: y - rowH, w, h: rowH });
  Object.assign(boardBox, { x, y: A.y + 10, w, h: y - A.y - 10 });
  // knockouts, fading after a few seconds
  const now = serverNow();
  const recent = (st.feed || []).filter((f) => f.t && now - f.t < 8000).slice(-3).reverse();
  y += 10;
  recent.forEach((f) => {
    const from = player(f.from);
    const to = player(f.to);
    ctx.globalAlpha = fade * Math.min(1, (8000 - (now - f.t)) / 1500);
    panel(ctx, x, y, w, 40, { r: 14, fill: GLASS });
    if (f.kind === 'ko') {
      if (from) text(ctx, from.name, x + 16, y + 21, 18, { align: 'left', color: from.id === store.me ? '#ffe14d' : '#fff' });
      emo(ctx, k, from ? '💥' : '💀', x + w / 2, y + 20, 22);
      if (to) text(ctx, to.name, x + w - 16, y + 21, 18, { align: 'right', color: to.id === store.me ? '#ffe14d' : '#ff9ab0' });
    } else if (f.kind === 'boss' && from) {
      text(ctx, from.name, x + 16, y + 21, 18, { align: 'left', color: from.id === store.me ? '#ffe14d' : '#fff' });
      emo(ctx, k, '🏆', x + w / 2, y + 20, 22);
      text(ctx, 'boss down', x + w - 16, y + 21, 16, { align: 'right', color: '#7dffb0', weight: 700 });
    }
    y += 46;
  });
  ctx.globalAlpha = 1;
}

export function leaveGame() {
  stopGame();
  onExit();
}

// tests (and recording the trailer) can drive the frames by hand: /emoji?test
if (new URLSearchParams(location.search).has('test')) {
  window.__emoji = {
    step(ms = 16.7) {
      if (!running) return false;
      const t = lastT + ms;
      running = false; // one frame, without queuing another
      try {
        running = true;
        frameOnce(t);
      } finally {
        running = true;
      }
      return true;
    },
    arena: () => arena,
    loot: () => loot, // (a loot box being opened at the side)
    pointer,
    fire: () => (wantFire = true),
    special: () => (wantSpecial = true),
    bomb: () => (wantBomb = true),
    strike: () => (wantStrike = true),
  };
}
