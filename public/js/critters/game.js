// Star Critters: the match screen. Your critters on the 3D meadow (drag them between the bench and the field, or
// onto the shop to sell), the shop, your gold and level, team bonuses, everybody's health, the trainer and treat
// picks, and the fights played back from the server's list of what happened.
import { store, socket, act, send, serverNow, player } from './net.js';
import * as S from './sound.js';
import * as W from './scene.js';
import { TIMING } from './creature.js';

const { THREE, FX } = W;

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TYPE_HEX = { blaze: 0xff7a3d, sprout: 0x5fd068, rock: 0xb08d6a, zap: 0xffd23f, splash: 0x4fb3ff };
const TIER_COLORS = { 1: '#9aa5b8', 2: '#4fc36a', 3: '#3d9bff', 4: '#b35cff', 5: '#ffb02e' };

let D = null; // the game data
const mine = new Map(); // uid -> Actor (your own critters, outside fights)
let fightActors = new Map(); // uid -> { actor, side, hp, maxHp, sh, mana, maxMana }
let replay = null; // { fight, t, i, done }
let drag = null;
let lastPhaseKey = '';
let banner = null;
let toastFn = () => {};
let pendingMerge = null; // { id, uid, until }: the copies that just merged fly into this one
let itemDrag = null;

export function initGame({ data, toast }) {
  D = data;
  toastFn = toast;
  const cv = $('#stage');
  cv.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  socket.on('fight', (f) => startReplay(f));
  socket.on('evolve', ({ uid, id, star }) => {
    S.sfx('evolve');
    const a = mine.get(uid);
    if (a) a.evolveTo(star);
    pendingMerge = { id, uid, until: performance.now() + 1500 };
    const c = critter(id);
    showBanner(star === 3 ? '⭐⭐⭐ EVOLVED!' : '⭐⭐ EVOLVED!', 'gold', 2, `${c.evo[star - 2]} ➜ ${c.evo[star - 1]}`);
  });
  socket.on('levelUp', ({ level }) => {
    S.sfx('levelup');
    showBanner(`LEVEL ${level}!`, 'green', 1.2);
  });
  socket.on('treat', () => S.sfx('treat'));
  socket.on('loot', ({ gold, items = [] }) => {
    S.sfx('coin');
    const icons = items.map((i) => D.items[i]?.icon || '').join(' ');
    setTimeout(() => showBanner('🎁 LOOT!', 'gold', 2, `${icons}${gold ? `  +${gold} 🪙` : ''}  ·  drag items onto a critter`), 2200);
  });
  socket.on('equip', ({ uid, item }) => {
    S.sfx('treat');
    const a = mine.get(uid);
    if (a) {
      W.puff(a.group.position, 0xffe14d, 14, { speed: 2, up: 3 });
      a.creature.pop();
      floatAt(a, D.items[item]?.icon || '✨', 'stun');
    }
  });
  socket.on('hurt', ({ dmg }) => {
    floatText(`-${dmg} ❤️`, window.innerWidth / 2, window.innerHeight * 0.32, 'red big');
  });
  socket.on('power', (p) => {
    S.sfx('cast');
    if (p.trainer === 'lou') showBanner(`🎲 ${p.roll}! +${p.roll} gold`, 'gold', 1.5);
    if (p.trainer === 'chef') {
      const a = mine.get(p.uid);
      if (a) {
        W.puff(a.group.position, 0xffc46b, 20, { up: 3 });
        a.creature.pop();
      }
      showBanner('🍪 Snack time! +10%', 'gold', 1.2);
    }
    if (p.trainer === 'angler') showBanner('🎣 Reeled one in!', 'blue', 1.2);
  });
  socket.on('emote', ({ id, emote }) => {
    const row = document.querySelector(`.prow[data-id="${id}"]`);
    if (!row) return;
    const r = row.getBoundingClientRect();
    floatText(emote, r.left - 30, r.top + r.height / 2, 'emote');
  });
  W.onFrame(tickReplay);
  bindHud();
}

// ---------------------------------------------------------------------------
// Following the server
// ---------------------------------------------------------------------------
export function render(st) {
  const you = st.you || {};
  const key = `${st.phase}:${st.round}`;
  if (key !== lastPhaseKey) {
    const prev = lastPhaseKey;
    lastPhaseKey = key;
    onPhase(st, prev);
  }
  if (st.phase !== 'fight' || !replay) syncMine(you, st.phase);
  else syncBench(you);
  renderHud(st);
}

function onPhase(st) {
  if (st.phase === 'shop') {
    endReplay();
    S.music(true);
    const w = st.wild;
    if (st.round === 1) showBanner('ROUND 1', 'white', 1.6, '🌱 Buy critters and put them on the field');
    else showBanner(`ROUND ${st.round}`, 'white', 1.4, w ? `${w.gym ? '🏟️' : '🌳'} Next: ${w.name}` : '');
  }
  if (st.phase === 'fight') S.music(false);
  if (st.phase === 'pick') S.music(true);
}

function critter(id) {
  return D.byId[id];
}

// your critters on the bench and the field
function syncMine(you, phase) {
  if (!you || you.spectator) return;
  const want = new Map();
  for (const u of you.board || []) want.set(u.uid, { u, pos: W.worldOf(u.c, u.r + 4) });
  (you.bench || []).forEach((u, i) => u && want.set(u.uid, { u, pos: W.benchOf(i) }));
  for (const [uid, a] of mine) {
    if (!want.has(uid)) {
      flyAway(a);
      mine.delete(uid);
    }
  }
  for (const [uid, { u, pos }] of want) {
    let a = mine.get(uid);
    if (!a) {
      a = new W.Actor(critter(u.id), u.star);
      a.place(pos, { jump: true });
      a.facing = 0; // facing you (they are cuter from the front)
      a.faceY = 0;
      FX.ring(pos, TYPE_HEX[critter(u.id).type], 1.4, 0.4);
      FX.emit(pos.clone().setY(0.6), { add: true, n: 8, life: [0.4, 0.7], size: [0.16, 0.04], color: [0xffffff, TYPE_HEX[critter(u.id).type]], frame: FX.FR.spark, speed: [1, 2.6], dir: 'sphere', alpha: 1 });
      S.cry(critter(u.id), 'hello');
      mine.set(uid, a);
    } else if (drag && drag.actor === a) continue;
    else if (a.group.position.distanceTo(pos) > 0.05 && !a.target) a.moveTo(pos, 0.3);
    if (a.star !== u.star && !a.evolving) a.setStar(u.star);
    if (!a.target) a.facing = 0;
    W.setItems(a, u.items || [], D.items);
    W.setBars(a, { hp: 1, maxHp: 1, show: false });
    a.label.classList.toggle('show-stars', true);
  }
  void phase;
}

function syncBench(you) {
  // during a fight only the bench is yours to fiddle with
  const want = new Map();
  (you.bench || []).forEach((u, i) => u && want.set(u.uid, { u, pos: W.benchOf(i) }));
  for (const [uid, a] of mine) {
    if (!want.has(uid)) {
      flyAway(a);
      mine.delete(uid);
    }
  }
  for (const [uid, { u, pos }] of want) {
    let a = mine.get(uid);
    if (!a) {
      a = new W.Actor(critter(u.id), u.star);
      a.place(pos, { jump: true });
      a.facing = 0;
      mine.set(uid, a);
    } else if (!(drag && drag.actor === a) && a.group.position.distanceTo(pos) > 0.05 && !a.target) a.moveTo(pos, 0.3);
    if (a.star !== u.star) a.setStar(u.star);
    W.setBars(a, { hp: 1, maxHp: 1, show: false });
    W.setItems(a, u.items || [], D.items);
  }
}

// a critter leaving: if it just merged, it flies into the evolved one; otherwise it simply goes
function flyAway(a) {
  const m = pendingMerge;
  const keeper = m && performance.now() < m.until && a.critter.id === m.id ? mine.get(m.uid) : null;
  if (!keeper) {
    a.remove();
    return;
  }
  a.label?.remove();
  a.label = null;
  a.moveTo(keeper.group.position.clone().add(new W.THREE.Vector3(0, 0.6, 0)), 0.35);
  const t0 = performance.now();
  const shrink = () => {
    const k = (performance.now() - t0) / 350;
    a.group.scale.setScalar(Math.max(0.01, 1 - k));
    if (k < 1) requestAnimationFrame(shrink);
    else a.remove();
  };
  shrink();
  setTimeout(() => a.dead || a.remove(), 900); // in case frames are not running
}

// ---------------------------------------------------------------------------
// Fights, played back
// ---------------------------------------------------------------------------
function startReplay(f) {
  endReplay();
  // your field critters step aside for the fight's own copies
  const you = store.state?.you || {};
  for (const u of you.board || []) {
    const a = mine.get(u.uid);
    if (a) {
      a.remove();
      mine.delete(u.uid);
    }
  }
  W.setFlipped(f.you === 'b');
  const units = new Map();
  for (const u of f.start) {
    const a = new W.Actor(critter(u.id), u.star);
    const pos = W.fieldPos(u.c, u.r);
    a.place(pos, { jump: u.side !== f.you });
    a.facing = u.side === f.you ? Math.PI : 0;
    a.faceY = a.facing;
    W.setSide(a, u.side !== f.you);
    W.setItems(a, u.items || [], D.items);
    const rec = { actor: a, side: u.side, hp: u.hp, maxHp: u.maxHp, sh: u.shield, mana: u.mana, maxMana: u.maxMana, id: u.id, busyUntil: 0 };
    W.setBars(a, { hp: rec.hp, maxHp: rec.maxHp, shield: rec.sh, mana: rec.mana, maxMana: rec.maxMana });
    units.set(u.uid, rec);
  }
  fightActors = units;
  replay = { f, t: -1.4, i: 0, done: false };
  W.setView('fight');
  const opp = f.opp;
  const who = opp.wild ? `${opp.icon || '🌳'} ${opp.name}` : `${D.trainers[opp.trainer]?.icon || '🧢'} ${opp.name}${opp.ghost ? ' 👻' : ''}`;
  showBanner('⚔️ FIGHT!', 'white', 1.3, `vs ${who}`);
  S.sfx('go');
  // everybody sizes the others up
  W.later(0.35, () => {
    let i = 0;
    for (const r of units.values()) {
      if (r.actor.dead) continue;
      const th = FX.THEME[critter(r.id).type];
      const c = r.actor.creature;
      W.later((i++ % 5) * 0.06, () => {
        if (r.actor.dead) return;
        c.taunt();
        FX.ring(r.actor.group.position, th.c1, 1.6, 0.5);
      });
    }
    S.cry(critter([...units.values()][0].id), 'taunt');
  });
}

function endReplay() {
  for (const { actor } of fightActors.values()) if (!actor.dead) actor.remove();
  fightActors = new Map();
  replay = null;
  W.clearTimers();
  W.setFlipped(false);
  W.setView('shop');
}

function tickReplay(dt) {
  if (!replay || replay.done) return;
  replay.t += dt;
  const ev = replay.f.events;
  while (replay.i < ev.length && ev[replay.i].t <= replay.t) play(ev[replay.i++]);
  if (replay.i >= ev.length && replay.t > replay.f.duration + 0.3) finishReplay();
}

const chestOf = (actor, out = new THREE.Vector3()) => out.set(actor.group.position.x, actor.height * 0.55, actor.group.position.z);
const groundOf = (actor) => new THREE.Vector3(actor.group.position.x, 0, actor.group.position.z);

function play(e) {
  const U = fightActors;
  if (e.k === 'mv') {
    const r = U.get(e.u);
    if (r && !r.actor.dead) r.actor.moveTo(W.fieldPos(e.c, e.r), e.f ? 0.22 : 0.42);
  } else if (e.k === 'at') attackEvent(e, U);
  else if (e.k === 'cast') castEvent(e, U);
  else if (e.k === 'die') {
    const v = U.get(e.u);
    if (v && !v.dying) {
      // let the blow that did it land first
      v.dying = true;
      const wait = Math.max(0, (v.busyUntil || 0) - replay.t) + 0.02;
      W.later(wait, () => {
        if (v.actor.dead) return;
        v.actor.die();
        S.sfx('pop');
        S.cry(critter(v.id), 'faint');
      });
    }
  } else if (e.k === 'burn') {
    const v = U.get(e.u);
    if (v && !v.actor.dead) v.actor.burn(e.d || 3);
  } else if (e.k === 'hp') {
    for (const [uid, hp, sh] of e.list) {
      const v = U.get(uid);
      if (!v || v.actor.dead) continue;
      v.hp = hp;
      v.sh = sh;
      bars(v);
    }
  }
}

// a basic attack: the move, then (at the moment it lets go) the bite lands or the shot flies
function attackEvent(e, U) {
  const a = U.get(e.u);
  const v = U.get(e.v);
  if (!a || !v || a.actor.dead) return;
  const you = replay.f.you;
  const c = critter(a.id);
  const type = c.type;
  const ranged = D.base[c.role].range > 1;
  const A = a.actor;
  const T = v.actor;
  a.mana = e.m;
  bars(a);
  const fireAt = TIMING.attack.dur * TIMING.attack.fire;
  const travel = ranged ? A.group.position.distanceTo(T.group.position) / 16 : 0;
  v.busyUntil = Math.max(v.busyUntil || 0, replay.t + fireAt + travel + 0.06);
  const land = () => {
    if (T.dead) return;
    T.hit(A.group.position);
    FX.hitFx(type, chestOf(T).setY(T.height * 0.3), e.d > 160 ? 1.5 : 1);
    v.hp = e.hp;
    v.sh = e.sh;
    bars(v);
    S.sfx(`hit_${type}`);
    if (e.d >= 120 || e.x2) numberAt(T, e.x2 ? `${e.d} ×2` : e.d, v.side === you ? 'hurt' : 'dmg');
  };
  A.attack(T.group.position, ranged);
  A.fireCb = () => {
    if (A.dead) return;
    S.cry(c, 'attack');
    if (ranged) {
      const from = A.creature.muzzle(new THREE.Vector3());
      S.sfx(`shot_${type}`);
      FX.projectile(from, chestOf(T), type, { speed: 16, onHit: land });
    } else {
      S.sfx('bite');
      land();
    }
  };
}

// a power: the wind-up and rise, then (as it is let go) its look and what it does
function castEvent(e, U) {
  const a = U.get(e.u);
  if (!a || a.actor.dead) return;
  const you = replay.f.you;
  const c = critter(a.id);
  const pw = c.power;
  const type = c.type;
  const th = FX.THEME[type];
  const col = th.c1;
  const A = a.actor;
  a.mana = 0;
  bars(a);
  const targets = (e.fx || []).map((fx) => ({ fx, v: U.get(fx.v) })).filter((t) => t.v);
  // what a power does to one of its targets, once it arrives
  const landOn = (t, delay = 0) =>
    W.later(delay, () => {
      const v = t.v;
      const fx = t.fx;
      if (v.actor.dead) return;
      v.hp = fx.hp;
      v.sh = fx.sh;
      if (fx.d != null) {
        v.actor.hit(A.group.position);
        FX.hitFx(type, chestOf(v.actor).setY(v.actor.height * 0.3), 1.5);
        numberAt(v.actor, fx.d, 'power');
        S.sfx(`hit_${type}`);
      }
      if (fx.h) {
        FX.healFx(chestOf(v.actor), !!pw.all);
        numberAt(v.actor, fx.h, 'heal');
        S.sfx('heal');
      }
      if (fx.s) {
        FX.ring(groundOf(v.actor), 0x7fd8ff, 1.8, 0.5);
        S.sfx('shield');
      }
      if (fx.r) {
        v.actor.rally(4);
        FX.rallyFx(chestOf(v.actor));
      }
      if (fx.st) {
        v.actor.stun(fx.st);
        FX.stunFx(chestOf(v.actor));
      }
      bars(v);
    });
  floatAt(A, `${pw.icon} ${pw.name}`, 'cast');
  const markFor = { blaze: 'scorch', sprout: 'vines', rock: 'crack', zap: 'scorch', splash: 'puddle' }[type];

  // a leap is its own thing: up, over, and down on top of them
  if (pw.kind === 'leap') {
    S.sfx('cast');
    S.cry(c, 'attack');
    for (const t of targets) t.v.busyUntil = Math.max(t.v.busyUntil || 0, replay.t + 0.6);
    A.creature.setGlow(col, 0.7);
    const dest = e.dest ? e.dest.clone() : e.c != null ? W.fieldPos(e.c, e.r) : A.group.position.clone();
    if (e.dest || e.c != null) A.leapTo(dest, 0.55);
    W.later(0.5, () => {
      A.creature.setGlow(null, 0);
      FX.dust(dest, 9);
      FX.ring(dest, col, 3.0, 0.5);
      FX.dome(dest, col, 2.4, 0.4);
      FX.decal(dest, markFor, col, 1.9, 3);
      W.shake(0.22);
      S.sfx('boom');
      for (const t of targets) landOn(t, 0);
    });
    return;
  }

  A.cast();
  S.sfx('cast');
  A.fireCb = (kind) => {
    if (kind !== 'cast' || A.dead) return;
    S.cry(c, 'cast');
    const P = groundOf(A);
    const from = A.creature.muzzle(new THREE.Vector3());
    const reach = (t) => A.group.position.distanceTo(t.v.actor.group.position);
    // a burst round the caster, in the element's own style
    const burstRound = (radius) => {
      FX.ring(P, col, radius, 0.6);
      FX.ring(P, th.c2, radius * 0.7, 0.5, { delay: 0.08 });
      FX.dome(P, col, radius * 0.85, 0.5, { opacity: 0.35 });
      const mid = P.clone().setY(0.4);
      switch (type) {
        case 'blaze':
          FX.emit(mid, { n: 46, life: [0.6, 1.0], size: [0.65, 0.12], color: [0xffb52e, 0xd9301a], frame: FX.FR.flame, speed: [radius * 1.1, radius * 1.7], dir: 'ring', grav: -1.2, drag: 1.6, alpha: 0.98, rotRandom: false });
          FX.emit(mid, { add: true, n: 24, life: [0.5, 0.9], size: [0.14, 0.03], color: [0xfff2b0, 0xffb52e], frame: FX.FR.dot, speed: [radius * 1.3, radius * 2.0], dir: 'ring', grav: 1.5, drag: 1.2, alpha: 1 });
          FX.decal(P, 'scorch', 0x442211, radius * 0.5, 3.5);
          break;
        case 'sprout':
          FX.emit(mid, { n: 40, life: [0.8, 1.3], size: [0.3, 0.22], color: [th.c1, th.c2], frame: FX.FR.leaf, speed: [radius * 1.0, radius * 1.8], dir: 'ring', grav: 1.5, drag: 1.2, alpha: 1, spin: [-8, 8] });
          FX.decal(P, 'vines', th.c1, radius * 0.5, 3.5);
          break;
        case 'rock':
          FX.emit(mid, { n: 26, life: [0.6, 1.0], size: [0.28, 0.2], color: [0x9a8168, 0x6a5440], frame: FX.FR.shard, speed: [radius * 0.9, radius * 1.6], dir: 'sphere', grav: 9, drag: 0.8, alpha: 1, spin: [-10, 10] });
          FX.dust(P, 12, 0xd8c3a0);
          FX.decal(P, 'crack', 0x2a1d10, radius * 0.5, 4);
          break;
        case 'zap':
          FX.emit(mid, { add: true, n: 36, life: [0.25, 0.5], size: [0.6, 0.1], color: [th.core, th.c2], frame: FX.FR.streak, speed: [radius * 1.6, radius * 2.6], dir: 'ring', drag: 1.5, alpha: 1 });
          FX.decal(P, 'scorch', 0x332200, radius * 0.45, 3);
          break;
        default:
          FX.emit(mid, { n: 40, life: [0.7, 1.1], size: [0.24, 0.14], color: [th.c2, th.c1], frame: FX.FR.drop, speed: [radius * 0.9, radius * 1.7], dir: 'ring', grav: 7, drag: 0.8, alpha: 0.95 });
          FX.decal(P, 'puddle', th.c1, radius * 0.5, 3.5);
      }
      W.shake(0.18);
      S.sfx('boom');
    };
    switch (pw.kind) {
      case 'nova':
        burstRound(4.4);
        for (const t of targets) landOn(t, 0.1 + reach(t) / 10);
        break;
      case 'stun':
        if (pw.all) {
          burstRound(7);
          for (const t of targets) landOn(t, 0.1 + reach(t) / 14);
        } else if (targets[0]) {
          const t = targets[0];
          FX.projectile(from, chestOf(t.v.actor), type, { speed: 17, big: 2, onHit: () => {
            FX.ring(groundOf(t.v.actor), col, 2.2, 0.45);
            W.shake(0.12);
            landOn(t, 0);
          } });
        }
        break;
      case 'heal':
        FX.ring(P, 0x7dffb0, pw.all ? 6 : 2, 0.7);
        for (const t of targets) {
          if (t.v.actor !== A) FX.bolt(from, chestOf(t.v.actor), 0x9bffb0, { smooth: true, width: 0.1, life: 0.4, jag: 0.5, arcH: 0.6 });
          landOn(t, t.v.actor === A ? 0 : 0.25);
        }
        break;
      case 'shield':
        FX.ring(P, 0x7fd8ff, 2.2, 0.6);
        FX.emit(P.clone().setY(0.2), { add: true, n: 16, life: [0.5, 0.9], size: [0.2, 0.04], color: [0xffffff, 0x7fd8ff], frame: FX.FR.spark, radius: 0.7, flat: true, vel: [0, 2.2, 0], alpha: 1 });
        for (const t of targets) landOn(t, 0.05);
        break;
      case 'rally':
        FX.ring(P, 0xffd23f, 4.2, 0.6);
        FX.ring(P, 0xffffff, 3, 0.5, { delay: 0.1 });
        for (const t of targets) landOn(t, 0.1 + reach(t) / 12);
        break;
      case 'chain': {
        let prev = from;
        targets.forEach((t, i) => {
          const to = chestOf(t.v.actor);
          const p0 = prev.clone();
          const dly = i * 0.11;
          W.later(dly, () => {
            FX.bolt(p0, to, type === 'zap' ? th.c2 : col, { smooth: type !== 'zap', width: type === 'zap' ? 0.14 : 0.2, life: 0.32, jag: type === 'zap' ? 0.5 : 0.35, arcH: type === 'zap' ? 0 : 0.5 });
            FX.hitFx(type, to.clone().setY(t.v.actor.height * 0.3), 1.2);
          });
          landOn(t, dly + 0.04);
          prev = to;
        });
        break;
      }
      case 'rain':
        targets.forEach((t, i) => FX.rain(groundOf(t.v.actor), type, i * 0.12, { onHit: () => { FX.decal(groundOf(t.v.actor), markFor, col, 1.1, 2.5); W.shake(0.08); landOn(t, 0); } }));
        if (!targets.length) FX.ring(P, col, 2.5, 0.5);
        break;
      default: {
        // a bolt
        const t = targets[0];
        if (t)
          FX.projectile(from, chestOf(t.v.actor), type, { speed: 17, big: 2.4, onHit: () => {
            FX.ring(groundOf(t.v.actor), col, 2.4, 0.45);
            FX.decal(groundOf(t.v.actor), markFor, col, 1.2, 2.5);
            W.shake(0.14);
            landOn(t, 0);
          } });
        else FX.ring(P, col, 2, 0.4);
      }
    }
  };
}

function bars(r) {
  W.setBars(r.actor, { hp: r.hp, maxHp: r.maxHp, shield: r.sh, mana: r.mana, maxMana: r.maxMana });
}

function finishReplay() {
  replay.done = true;
  const f = replay.f;
  const won = f.winner === f.you;
  const draw = f.winner === 'draw';
  let i = 0;
  for (const r of fightActors.values()) {
    if (r.actor.dead) continue;
    const winnerSide = r.side === f.winner;
    const delay = (i++ % 6) * 0.07;
    W.later(delay, () => {
      if (r.actor.dead) return;
      r.actor.creature.setMood(winnerSide ? 'happy' : 'sad');
      if (winnerSide) {
        FX.confetti(r.actor.group.position.clone().setY(0), [FX.THEME[critter(r.id).type].c1, FX.THEME[critter(r.id).type].c2, 0xffffff]);
        S.cry(critter(r.id), 'win');
      }
    });
  }
  if (won) {
    S.sfx('win');
    showBanner('VICTORY!', 'gold', 2, '🎉');
  } else {
    S.sfx('lose');
    showBanner(draw ? 'DRAW' : 'DEFEAT', 'red', 2, '');
  }
}

// ---------------------------------------------------------------------------
// Words and numbers that float up
// ---------------------------------------------------------------------------
function floatText(text, x, y, cls = '') {
  const el = document.createElement('div');
  el.className = `float ${cls}`;
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  $('#floaters').appendChild(el);
  setTimeout(() => el.remove(), 1400);
}
function floatAt(actor, text, cls) {
  const s = W.screenOf(actor.group.position.clone().add(new W.THREE.Vector3(0, actor.height + 0.6, 0)));
  floatText(text, s.x, s.y, cls);
}
function numberAt(actor, n, cls) {
  const s = W.screenOf(actor.group.position.clone().add(new W.THREE.Vector3((Math.random() - 0.5) * 0.6, actor.height * 0.85, 0)));
  floatText(typeof n === 'number' ? String(Math.round(n)) : n, s.x, s.y, `num ${cls}`);
}

function showBanner(text, color = 'white', secs = 1.5, sub = '') {
  const el = $('#banner');
  el.className = `banner ${color}`;
  el.innerHTML = `<div class="b-main">${esc(text)}</div>${sub ? `<div class="b-sub">${esc(sub)}</div>` : ''}`;
  void el.offsetWidth;
  el.classList.add('on');
  clearTimeout(banner);
  banner = setTimeout(() => el.classList.remove('on'), secs * 1000);
}

// ---------------------------------------------------------------------------
// Dragging critters about
// ---------------------------------------------------------------------------
function canMoveBoard() {
  return store.state?.phase === 'shop' || store.state?.phase === 'pick';
}

function fromOf(a) {
  const you = store.state?.you || {};
  for (const u of you.board || []) if (mine.get(u.uid) === a) return { c: u.c, r: u.r };
  const i = (you.bench || []).findIndex((u) => u && mine.get(u.uid) === a);
  return i >= 0 ? { bench: i } : null;
}

function onDown(e) {
  S.unlock();
  const you = store.state?.you;
  if (!you || you.spectator || !you.alive) return;
  const list = [...mine.values()].filter((a) => {
    const f = fromOf(a);
    return f && (f.bench != null || canMoveBoard());
  });
  const a = W.actorAt(e.clientX, e.clientY, list);
  if (!a) return;
  drag = { actor: a, from: fromOf(a), x0: e.clientX, y0: e.clientY, moved: false };
  e.preventDefault();
}

function overShop(e) {
  const r = $('#shopbar').getBoundingClientRect();
  return e.clientY >= r.top && e.clientX >= r.left && e.clientX <= r.right;
}

function onMove(e) {
  if (!drag) {
    // a hint: point at a critter of yours to see what it does
    return;
  }
  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) {
    drag.moved = true;
    S.sfx('lift');
    drag.actor.creature.setHeld(true);
    $('#shopbar').classList.add('selling');
  }
  if (!drag.moved) return;
  const g = W.groundAt(e.clientX, e.clientY);
  if (g) {
    drag.actor.target = null;
    drag.actor.group.position.set(g.x, 0.9, g.z);
  }
  const slot = overShop(e) ? null : W.slotAt(e.clientX, e.clientY);
  const ok = slot && (slot.bench != null || canMoveBoard());
  W.showMarker(ok ? slot.pos : null, slot?.bench != null ? 0xffd9a0 : 0xffffff);
  $('#shopbar').classList.toggle('sell-hot', overShop(e));
}

async function onUp(e) {
  if (!drag) return;
  const d = drag;
  drag = null;
  W.showMarker(null);
  $('#shopbar').classList.remove('selling', 'sell-hot');
  if (!d.moved) {
    showInfo(d.actor, e);
    return;
  }
  d.actor.creature.setHeld(false);
  d.actor.group.position.y = 0;
  try {
    if (overShop(e)) {
      await act({ type: 'sell', from: d.from });
      S.sfx('sell');
      return;
    }
    const slot = W.slotAt(e.clientX, e.clientY);
    if (slot && (slot.bench != null || canMoveBoard())) {
      await act({ type: 'move', from: d.from, to: slot.bench != null ? { bench: slot.bench } : { c: slot.c, r: slot.r } });
      S.sfx('place');
      W.puff(slot.pos, 0xffffff, 6, { speed: 1.5, up: 1.5 });
      return;
    }
  } catch (err) {
    toastFn(err.message);
    S.sfx('nope');
  }
  // back where it was
  if (store.state) render(store.state);
  const you = store.state?.you || {};
  const f = d.from;
  d.actor.moveTo(f.bench != null ? W.benchOf(f.bench) : W.worldOf(f.c, f.r + 4), 0.25);
  void you;
}

// a click on one of your critters: what it is and what it does
function showInfo(actor, e) {
  const c = actor.critter;
  const s = D.byId[c.id].stats[actor.star - 1];
  const el = $('#info');
  el.innerHTML = `
    <div class="i-head"><img src="${W.portrait(c, actor.star)}" alt="" /><div><div class="i-name">${esc(c.evo[actor.star - 1])} <span class="gold">${'★'.repeat(actor.star)}</span></div>
    <div class="i-tags">${tagHtml(c)}</div></div></div>
    ${actor.star < 3 ? `<div class="i-next">3 of these evolve into <b>${esc(c.evo[actor.star])}</b> ${'★'.repeat(actor.star + 1)}</div>` : '<div class="i-next">Fully evolved!</div>'}
    <div class="i-stats"><span>❤️ ${s.hp}</span><span>⚔️ ${s.atk}</span><span>🏹 ${s.range > 1 ? s.range : 'melee'}</span></div>
    <div class="i-power"><span class="bigicon">${c.power.icon}</span><div><b>${esc(c.power.name)}</b><br>${esc(powerText(c, actor.star))}</div></div>
    ${itemsOf(actor).length ? `<div class="i-items">${itemsOf(actor).map((i) => `<div><span>${D.items[i].icon}</span> ${esc(D.items[i].text)}</div>`).join('')}</div>` : ''}`;
  el.hidden = false;
  const x = Math.min(window.innerWidth - 300, Math.max(10, e.clientX + 16));
  const y = Math.min(window.innerHeight - 230, Math.max(10, e.clientY - 120));
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.hidden = true), 4000);
}

function itemsOf(actor) {
  const you = store.state?.you || {};
  for (const u of [...(you.board || []), ...(you.bench || []).filter(Boolean)]) if (mine.get(u.uid) === actor) return u.items || [];
  for (const r of fightActors.values()) if (r.actor === actor) return (replay?.f.start.find((x) => fightActors.get(x.uid) === r)?.items) || [];
  return [];
}

export function powerText(c, star = 1) {
  const p = c.power;
  const v = Math.round(p.p[star - 1] * (p.kind === 'rally' ? 100 : 1));
  switch (p.kind) {
    case 'bolt':
      return `Hits its target for ${v}`;
    case 'nova':
      return `Hits every enemy close by for ${v}`;
    case 'heal':
      return p.all ? `Heals the whole team ${v}` : `Heals the weakest friend ${v}`;
    case 'shield':
      return `Shields itself for ${v}`;
    case 'rally':
      return `Friends close by attack ${v}% faster`;
    case 'stun':
      return p.all ? `Hits every enemy for ${v}, stunned ${p.stun}s` : `Hits for ${v} and stuns ${p.stun}s`;
    case 'chain':
      return `Bounces through ${p.n} enemies for ${v}`;
    case 'rain':
      return `Hits ${p.n} random enemies for ${v}`;
    case 'leap':
      return `Leaps onto the farthest enemy for ${v}`;
    default:
      return '';
  }
}

function tagHtml(c) {
  const t = D.types[c.type];
  const r = D.roles[c.role];
  return `<span class="tag" style="--c:${t.color}">${t.icon} ${esc(t.name)}</span><span class="tag role">${r.icon} ${esc(r.name)}</span>`;
}

// ---------------------------------------------------------------------------
// The heads-up display
// ---------------------------------------------------------------------------
// dragging an item from the bag onto a critter
function onItemDown(e) {
  const b = e.target.closest('.bag-item');
  if (!b) return;
  S.unlock();
  e.preventDefault();
  const ghost = document.createElement('div');
  ghost.className = 'item-ghost';
  ghost.textContent = b.textContent;
  document.body.appendChild(ghost);
  itemDrag = { index: Number(b.dataset.item), ghost, target: null };
  moveItem(e);
}
function moveItem(e) {
  if (!itemDrag) return;
  itemDrag.ghost.style.left = `${e.clientX}px`;
  itemDrag.ghost.style.top = `${e.clientY}px`;
  const canBoard = canMoveBoard();
  const list = [...mine.values()].filter((a) => {
    const f = fromOf(a);
    return f && (f.bench != null || canBoard);
  });
  const a = W.actorAt(e.clientX, e.clientY, list);
  itemDrag.target = a;
  W.showMarker(a ? a.group.position : null, 0xffe14d);
}
async function upItem(e) {
  if (!itemDrag) return;
  const d = itemDrag;
  itemDrag = null;
  d.ghost.remove();
  W.showMarker(null);
  if (!d.target) return;
  try {
    await act({ type: 'equip', item: d.index, to: fromOf(d.target) });
  } catch (err) {
    toastFn(err.message);
    S.sfx('nope');
  }
  void e;
}

function bindHud() {
  $('#bag').addEventListener('pointerdown', onItemDown);
  window.addEventListener('pointermove', moveItem);
  window.addEventListener('pointerup', upItem);
  $('#cards').addEventListener('click', async (e) => {
    const card = e.target.closest('[data-slot]');
    if (!card || card.classList.contains('empty')) return;
    S.unlock();
    try {
      await act({ type: 'buy', slot: Number(card.dataset.slot) });
      S.sfx('buy');
      card.classList.add('bought');
    } catch (err) {
      toastFn(err.message);
      S.sfx('nope');
    }
  });
  const btn = (sel, a, sound) =>
    $(sel).addEventListener('click', async () => {
      S.unlock();
      try {
        await act(a());
        if (sound) S.sfx(sound);
      } catch (err) {
        toastFn(err.message);
        S.sfx('nope');
      }
    });
  btn('#b-reroll', () => ({ type: 'reroll' }), 'reroll');
  btn('#b-xp', () => ({ type: 'xp' }), 'coin');
  btn('#b-freeze', () => ({ type: 'freeze' }), 'click');
  btn('#b-ready', () => ({ type: 'ready', on: !store.state?.you?.ready }), 'click');
  $('#trainer').addEventListener('click', async (e) => {
    if (!e.target.closest('.t-power')) return;
    try {
      await act({ type: 'power' });
    } catch (err) {
      toastFn(err.message);
      S.sfx('nope');
    }
  });
  $('#overlay').addEventListener('click', async (e) => {
    const t = e.target.closest('[data-trainer]');
    const tr = e.target.closest('[data-treat]');
    try {
      if (t) {
        S.unlock();
        await send('trainer', { id: t.dataset.trainer });
        S.sfx('treat');
      }
      if (tr) {
        await act({ type: 'treat', id: tr.dataset.treat });
      }
    } catch (err) {
      toastFn(err.message);
    }
  });
  $('#players').addEventListener('click', (e) => {
    const row = e.target.closest('.prow');
    if (row) scout(row.dataset.id, row);
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input,textarea') || !store.state || !['shop', 'fight'].includes(store.state.phase)) return;
    if (e.key === 'd' || e.key === 'D') $('#b-reroll').click();
    if (e.key === 'f' || e.key === 'F') $('#b-xp').click();
  });
  setInterval(() => store.state && renderClock(store.state), 250);
}

function renderClock(st) {
  const el = $('#clock');
  if (!el) return;
  const left = st.endsAt ? Math.max(0, Math.ceil((st.endsAt - serverNow()) / 1000)) : null;
  el.textContent = left == null ? '' : String(left);
  el.classList.toggle('urgent', left != null && left <= 5 && st.phase === 'shop');
  if (left != null && left <= 3 && left > 0 && st.phase === 'shop' && el.dataset.last !== String(left)) S.sfx('tick');
  el.dataset.last = String(left);
}

let lastHud = '';
function renderHud(st) {
  const you = st.you || {};
  const key = JSON.stringify([st.phase, st.round, you, st.players, st.wild]);
  if (key === lastHud) return;
  lastHud = key;
  renderTop(st);
  renderShop(st);
  renderSyn(you);
  renderPlayers(st);
  renderOverlay(st);
  renderClock(st);
}

function renderTop(st) {
  const phaseName = { pick: 'Pick a trainer', shop: 'Shop', fight: 'Fight!' }[st.phase] || '';
  const w = st.wild;
  const fightOpp = replay?.f?.opp;
  let sub = '';
  if (st.phase === 'fight' && fightOpp) sub = fightOpp.wild ? `${fightOpp.icon || '🌳'} ${fightOpp.name}` : `vs ${esc(fightOpp.name)}${fightOpp.ghost ? ' 👻' : ''}`;
  else if (st.phase === 'shop' && w) sub = `${w.gym ? '🏟️' : '🌳'} ${esc(w.name)} next`;
  else if (st.phase === 'shop' && st.nextWild) sub = '';
  const you = st.you || {};
  if (you.alive === false && you.place) sub = `😢 You came #${you.place} · watching the rest`;
  $('#top').innerHTML = `
    <div class="round"><span class="r-label">ROUND</span><span class="r-num">${st.round || '–'}</span></div>
    <div class="phase-pill ${st.phase}">${phaseName}</div>
    <div id="clock" class="clock"></div>
    <div class="top-sub">${sub}</div>`;
}

function renderShop(st) {
  const you = st.you || {};
  const bar = $('#shopbar');
  bar.hidden = !!you.spectator || !you.alive;
  if (bar.hidden) return;
  $('#gold').textContent = you.gold ?? 0;
  $('#level').textContent = you.level ?? 1;
  const xpPct = you.xpNext ? Math.round((you.xp / you.xpNext) * 100) : 100;
  $('#xpbar').style.width = `${xpPct}%`;
  $('#xptext').textContent = you.xpNext ? `${you.xp}/${you.xpNext}` : 'MAX';
  $('#fieldcount').textContent = `${(you.board || []).length}/${you.cap ?? 1}`;
  $('#fieldcount').classList.toggle('room', (you.board || []).length < (you.cap ?? 1) && (you.bench || []).some(Boolean));
  $('#b-freeze').classList.toggle('on', !!you.frozen);
  $('#b-ready').classList.toggle('on', !!you.ready);
  $('#b-ready').hidden = st.phase !== 'shop';
  $('#odds').innerHTML = (you.odds || []).map((v, i) => (v ? `<span style="color:${TIER_COLORS[i + 1]}">${v}%</span>` : '')).join('');
  const shop = you.shop || [];
  const owned = [...(you.board || []), ...(you.bench || []).filter(Boolean)];
  const items = you.items || [];
  $('#bag').innerHTML = items.length
    ? `<span class="bag-title">🎒</span>${items.map((it, i) => `<button class="bag-item" data-item="${i}" title="${esc(D.items[it].name)}: ${esc(D.items[it].text)}">${D.items[it].icon}</button>`).join('')}`
    : '';
  $('#bag').hidden = !items.length;
  $('#cards').innerHTML = shop
    .map((id, i) => {
      if (!id) return `<div class="card empty" data-slot="${i}"></div>`;
      const c = critter(id);
      const t = D.types[c.type];
      const r = D.roles[c.role];
      const have = owned.filter((u) => u.id === id && u.star === 1).length;
      const afford = you.gold >= c.tier;
      return `<button class="card t${c.tier}${afford ? '' : ' poor'}${have >= 2 ? ' triple' : have ? ' pair' : ''}${you.frozen ? ' frozen' : ''}" data-slot="${i}" style="--tc:${TIER_COLORS[c.tier]};--ty:${t.color}" title="${esc(c.power.name)}: ${esc(powerText(c))}">
        <img src="${W.portrait(c)}" alt="" draggable="false" />
        <div class="c-tags"><span>${t.icon}</span><span>${r.icon}</span></div>
        ${have ? `<div class="c-have">${have >= 2 ? '⭐ EVOLVES' : `${have}/3`}</div>` : ''}
        <div class="c-name">${esc(c.name)}</div>
        <div class="c-cost">🪙${c.tier}</div>
      </button>`;
    })
    .join('');
  // the trainer
  const tr = you.trainer ? D.trainers[you.trainer] : null;
  $('#trainer').innerHTML = tr
    ? `<div class="t-icon">${tr.icon}</div><div class="t-name">${esc(tr.name)}</div>
       ${tr.passive ? `<div class="t-passive">${esc(tr.text)}</div>` : `<button class="t-power${you.powerUsed ? ' used' : ''}" title="${esc(tr.text)}">${you.powerUsed ? '✔ Used' : `Use · 🪙${tr.cost}`}</button><div class="t-passive small">${esc(tr.text)}</div>`}
       ${(you.treats || []).length || you.twins ? `<div class="t-treats">${(you.treats || []).map((t) => `<span title="${esc(D.treats[t].name)}: ${esc(D.treats[t].text)}">${D.treats[t].icon}</span>`).join('')}${you.twins ? `<span title="Twin Egg: ${you.twins} left">🥚${you.twins}</span>` : ''}</div>` : ''}`
    : '';
}

function renderSyn(you) {
  const syn = you.syn || {};
  const rows = [];
  for (const [k, def] of [...Object.entries(D.types), ...Object.entries(D.roles)]) {
    const n = syn[k] || 0;
    if (!n) continue;
    const lvl = def.bonus.filter((x) => n >= x).length;
    const next = def.bonus.find((x) => n < x);
    rows.push({ k, def, n, lvl, next });
  }
  rows.sort((a, b) => b.lvl - a.lvl || b.n - a.n);
  $('#syn').innerHTML = rows.length
    ? rows
        .map(
          ({ def, n, lvl, next }) => `<div class="syn-row lvl${lvl}" style="--c:${def.color || '#c9b8ff'}" title="${esc(def.bonus.map((b, i) => `${b}: ${def.text[i]}`).join(' · '))}">
      <span class="s-icon">${def.icon}</span>
      <span class="s-name">${esc(def.name)}</span>
      <span class="s-count">${n}${next ? `<small>/${next}</small>` : ''}</span>
      ${lvl ? `<span class="s-bonus">${esc(def.text[lvl - 1])}</span>` : ''}
    </div>`,
        )
        .join('')
    : `<div class="syn-empty">Team bonuses<br><span>2 of an element or job</span></div>`;
}

function renderPlayers(st) {
  const opp = replay?.f?.opp?.id;
  const list = [...st.players].sort((a, b) => (b.alive - a.alive) || b.hp - a.hp || (a.place || 9) - (b.place || 9));
  $('#players').innerHTML = list
    .map((p) => {
      const tr = D.trainers[p.trainer];
      const pct = Math.max(0, (p.hp / D.startHealth) * 100);
      return `<div class="prow${p.id === store.me ? ' me' : ''}${p.alive ? '' : ' out'}${p.id === opp ? ' opp' : ''}" data-id="${p.id}">
        <span class="p-face">${tr?.icon || '🧢'}</span>
        <span class="p-name">${esc(p.name)}${p.ready && st.phase === 'shop' ? ' ✔' : ''}</span>
        <span class="p-lvl">${p.level}</span>
        <span class="p-hp"><i style="width:${pct}%"></i><b>${p.alive ? p.hp : `#${p.place}`}</b></span>
        ${Math.abs(p.streak) >= 2 ? `<span class="p-streak">${p.streak > 0 ? '🔥' : '🧊'}${Math.abs(p.streak)}</span>` : ''}
      </div>`;
    })
    .join('');
}

function scout(id, row) {
  const p = player(id);
  const el = $('#scout');
  if (!p || id === store.me) {
    el.hidden = true;
    return;
  }
  el.innerHTML = `<div class="sc-head">${D.trainers[p.trainer]?.icon || '🧢'} ${esc(p.name)} · LV ${p.level}</div>
    <div class="sc-units">${p.board.length ? p.board.map((u) => `<span class="sc-u"><img src="${W.portrait(critter(u.id))}" alt="" /><b>${'★'.repeat(u.star)}</b></span>`).join('') : '<i>Nobody on the field yet</i>'}</div>
    ${p.treats.length ? `<div class="sc-treats">${p.treats.map((t) => D.treats[t].icon).join(' ')}</div>` : ''}`;
  const r = row.getBoundingClientRect();
  el.style.top = `${r.top}px`;
  el.style.right = `${window.innerWidth - r.left + 10}px`;
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.hidden = true), 4500);
}

function renderOverlay(st) {
  const you = st.you || {};
  const el = $('#overlay');
  if (st.phase === 'pick' && you.trainerOffer && !you.spectator) {
    el.hidden = false;
    el.innerHTML = `<div class="pick">
      <h2>${you.trainer ? 'Waiting for the others…' : 'Choose your trainer'}</h2>
      <div class="pick-cards">${you.trainerOffer
        .map((id) => {
          const t = D.trainers[id];
          return `<button class="pick-card${you.trainer === id ? ' on' : ''}${you.trainer && you.trainer !== id ? ' dim' : ''}" data-trainer="${id}">
            <span class="pc-icon">${t.icon}</span><span class="pc-name">${esc(t.name)}</span>
            <span class="pc-kind">${t.passive ? 'Always on' : `Once a round · 🪙${t.cost}`}</span>
            <span class="pc-text">${esc(t.text)}</span></button>`;
        })
        .join('')}</div></div>`;
    return;
  }
  if (st.phase === 'shop' && you.treatOffer) {
    el.hidden = false;
    el.innerHTML = `<div class="pick treat">
      <h2>🎁 Pick a treat</h2>
      <div class="pick-cards">${you.treatOffer
        .map((id) => {
          const t = D.treats[id];
          return `<button class="pick-card" data-treat="${id}"><span class="pc-icon">${t.icon}</span><span class="pc-name">${esc(t.name)}</span><span class="pc-text">${esc(t.text)}</span></button>`;
        })
        .join('')}</div></div>`;
    return;
  }
  el.hidden = true;
  el.innerHTML = '';
}

export function clearGame() {
  endReplay();
  for (const a of mine.values()) a.remove();
  mine.clear();
  lastPhaseKey = '';
  lastHud = '';
  S.music(false);
}

// tests (and recording the trailer) can reach the connection: /critters?test
if (new URLSearchParams(location.search).has('test')) window.__crittersNet = { socket, store };


// ---------------------------------------------------------------------------
// The Critterdex plays moves against practice targets, with the very same code as a real fight
// ---------------------------------------------------------------------------
function demoRecords(src, enemies, friends) {
  const U = new Map();
  const rec = (actor, uid, side) => ({ actor, side, hp: 1000, maxHp: 1000, sh: 0, mana: 0, maxMana: 100, id: actor.critter.id, busyUntil: 0, uid });
  U.set(1, rec(src, 1, 'a'));
  enemies.forEach((a, i) => U.set(100 + i, rec(a, 100 + i, 'b')));
  friends.forEach((a, i) => U.set(10 + i, rec(a, 10 + i, 'a')));
  fightActors = U;
  replay = { f: { you: 'a', events: [], start: [], duration: 999, opp: {} }, t: 0, i: 0, done: true };
  for (const r of U.values()) {
    r.actor.creature.setMood('');
    W.setBars(r.actor, { hp: 1000, maxHp: 1000, shield: 0, mana: 40, maxMana: 100 });
  }
  return U;
}

export function demoAttack(src, target) {
  const c = critter(src.critter.id);
  const ranged = D.base[c.role].range > 1;
  const U = demoRecords(src, [target], []);
  const go = () => attackEvent({ k: 'at', u: 1, v: 100, d: 90, hp: 950, sh: 0, m: 30 }, U);
  if (ranged) {
    go();
    return;
  }
  const home = src.group.position.clone();
  const dir = target.group.position.clone().sub(home).setY(0).normalize();
  src.moveTo(target.group.position.clone().sub(dir.multiplyScalar(1.7)), 0.4);
  W.later(0.5, go);
  W.later(1.6, () => src.moveTo(home, 0.4));
}

export function demoPower(src, enemies, friends) {
  const c = critter(src.critter.id);
  const pw = c.power;
  const U = demoRecords(src, enemies, friends);
  const e = { k: 'cast', u: 1, fx: [] };
  const hit = (i, d = 200) => ({ v: 100 + i, d, hp: 800, sh: 0 });
  const home = src.group.position.clone();
  switch (pw.kind) {
    case 'bolt':
      e.fx = [hit(1, 320)];
      break;
    case 'nova':
      e.fx = enemies.map((_, i) => hit(i));
      break;
    case 'heal':
      e.fx = pw.all ? [{ v: 1, h: 300, hp: 1000, sh: 0 }, ...friends.map((_, i) => ({ v: 10 + i, h: 300, hp: 1000, sh: 0 }))] : [{ v: 10, h: 300, hp: 1000, sh: 0 }];
      break;
    case 'shield':
      e.fx = [{ v: 1, s: 300, hp: 1000, sh: 300 }];
      break;
    case 'rally':
      e.fx = [{ v: 1, r: 1, hp: 1000, sh: 0 }, ...friends.map((_, i) => ({ v: 10 + i, r: 1, hp: 1000, sh: 0 }))];
      break;
    case 'stun':
      e.fx = (pw.all ? enemies : [enemies[1]]).map((_, i) => ({ ...hit(pw.all ? i : 1, 150), st: pw.stun }));
      break;
    case 'chain':
      e.fx = enemies.slice(0, pw.n).map((_, i) => hit(i, 160));
      break;
    case 'rain':
      e.fx = enemies.map((_, i) => hit(i, 130));
      break;
    case 'leap': {
      const far = enemies[enemies.length - 1];
      const dir = far.group.position.clone().sub(home).setY(0).normalize();
      e.dest = far.group.position.clone().sub(dir.multiplyScalar(1.5));
      e.fx = [hit(enemies.length - 1, 320)];
      W.later(2.2, () => src.moveTo(home, 0.45));
      break;
    }
    default:
  }
  castEvent(e, U);
}

// leaving the Critterdex: forget the practice fight
export function demoEnd() {
  if (!store.state || store.state.phase === 'lobby' || store.state.phase === 'ended') {
    replay = null;
    fightActors = new Map();
  } else if (replay && replay.f && replay.f.duration === 999) {
    replay = null;
    fightActors = new Map();
  }
}

// put the bars back after a demo
export function demoReset(actors) {
  for (const a of actors) W.setBars(a, { hp: 1000, maxHp: 1000, shield: 0, mana: 40, maxMana: 100 });
}
