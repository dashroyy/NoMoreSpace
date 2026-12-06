// Star Critters: the Critterdex. Every critter, shown on the meadow in all three evolution stages, with practice
// targets opposite. Buttons play its moves (the very same animations and effects as in a fight): attack, power,
// walk, victory dance, a hit, and an evolution.
import * as W from './scene.js';
import * as G from './game.js';
import * as S from './sound.js';
import { powerText } from './game.js';

const { THREE, FX } = W;
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TIER_COLORS = { 1: '#9aa5b8', 2: '#4fc36a', 3: '#3d9bff', 4: '#b35cff', 5: '#ffb02e' };
const X = [-4.2, 0, 4.2];
const Z_HEROES = 2.2;
const Z_TARGETS = -2.6;
const REST_FACE = 0.35; // at rest they look out at you, a little to one side
const DUMMY = { id: '__blob', type: 'rock', name: 'Practice target', evo: ['Target', 'Target', 'Target'] };

let D = null;
let root = null;
let closeCb = () => {};
let idx = 0;
let isOpen = false;
let heroes = [];
let targets = [];
let busy = 0;

export const dexOpen = () => isOpen;

export function initDex({ data, el, close }) {
  D = data;
  root = el;
  closeCb = close;
  W.onFrame(placeNames);
  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') closeDex();
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });
}

export function openDex(id = null) {
  clear();
  isOpen = true;
  idx = Math.max(0, id ? D.critters.findIndex((c) => c.id === id) : idx);
  W.setView('dex');
  render();
  build();
}

export function closeDex() {
  if (!isOpen) return;
  isOpen = false;
  clear();
  W.setView('shop');
  closeCb();
}

function clear() {
  for (const a of [...heroes, ...targets]) a.remove();
  heroes = [];
  targets = [];
  W.clearTimers();
  G.demoEnd();
}

function go(d) {
  idx = (idx + d + D.critters.length) % D.critters.length;
  S.sfx('click');
  clear();
  render();
  build();
}

function pick(i) {
  idx = i;
  S.sfx('click');
  clear();
  render();
  build();
}

function build() {
  const c = D.critters[idx];
  const v = (x, z) => new THREE.Vector3(x, 0, z);
  heroes = [1, 2, 3].map((st, i) => {
    const a = new W.Actor(c, st);
    a.place(v(X[i], Z_HEROES), { jump: true });
    a.facing = REST_FACE;
    a.faceY = REST_FACE;
    W.setBars(a, { hp: 1000, maxHp: 1000, shield: 0, mana: 40, maxMana: 100 });
    FX.ring(a.group.position, FX.THEME[c.type].c1, 1.6, 0.45);
    return a;
  });
  targets = X.map((x) => {
    const a = new W.Actor(DUMMY, 1);
    a.place(v(x, Z_TARGETS), { jump: true });
    a.facing = 0;
    a.faceY = 0;
    W.setBars(a, { hp: 1000, maxHp: 1000, shield: 0, mana: null, maxMana: 100 });
    return a;
  });
  S.cry(c, 'hello');
}

function render() {
  const c = D.critters[idx];
  const t = D.types[c.type];
  const r = D.roles[c.role];
  const st = c.stats;
  root.innerHTML = `
    <button class="back" id="dex-close">← Back</button>
    <div class="dex-top">
      <button class="dex-nav" data-nav="-1" aria-label="Previous">◀</button>
      <div class="dex-title">
        <div class="dex-no">No. ${String(idx + 1).padStart(2, '0')} · Tier ${c.tier}</div>
        <div class="dex-name">${esc(c.name)}</div>
        <div class="dex-tags"><span class="tag" style="--c:${t.color}">${t.icon} ${esc(t.name)}</span><span class="tag role">${r.icon} ${esc(r.name)}</span></div>
      </div>
      <button class="dex-nav" data-nav="1" aria-label="Next">▶</button>
    </div>
    <div class="dex-side">
      <div class="dex-power"><span class="bigicon">${c.power.icon}</span><div><b>${esc(c.power.name)}</b><br>${esc(powerText(c, 1))}</div></div>
      <div class="dex-stats">${[0, 1, 2].map((i) => `<div><span class="gold">${'★'.repeat(i + 1)}</span><b>${esc(c.evo[i])}</b><span>❤️ ${st[i].hp}</span><span>⚔️ ${st[i].atk}</span></div>`).join('')}</div>
      <div class="dex-beats"><span class="tag" style="--c:${t.color}">${t.icon}</span> beats <span class="tag" style="--c:${D.types[t.beats].color}">${D.types[t.beats].icon} ${esc(D.types[t.beats].name)}</span></div>
    </div>
    <div class="dex-bottom">
      <div class="dex-btns">
        <button class="btn small" data-do="attack">⚔️ Attack</button>
        <button class="btn small sun" data-do="power">✨ Power</button>
        <button class="btn small" data-do="walk">🚶 Walk</button>
        <button class="btn small" data-do="win">🎉 Win</button>
        <button class="btn small" data-do="hit">💥 Hit</button>
        <button class="btn small berry" data-do="evolve">⭐ Evolve</button>
      </div>
      <div class="dex-strip">${D.critters
        .map((x, i) => `<button class="dex-chip${i === idx ? ' on' : ''}" data-i="${i}" style="--tc:${TIER_COLORS[x.tier]}" title="${esc(x.name)}"><img src="${W.portrait(x, 1)}" alt="" /></button>`)
        .join('')}</div>
    </div>
    <div class="dex-names" id="dex-names">${[0, 1, 2].map((i) => `<div class="dex-nm"><span class="gold">${'★'.repeat(i + 1)}</span> ${esc(c.evo[i])}</div>`).join('')}</div>`;
  $('#dex-close').addEventListener('click', closeDex);
  root.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.nav))));
  root.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => pick(Number(b.dataset.i))));
  root.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => act(b.dataset.do)));
  root.querySelector('.dex-chip.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

// the names under each stage follow their critters about
function placeNames() {
  if (!isOpen) return;
  const names = root.querySelectorAll('.dex-nm');
  heroes.forEach((h, i) => {
    const s = W.screenOf(h.group.position.clone().add(new THREE.Vector3(0, -0.25, 0.7)));
    const n = names[i];
    if (n) n.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, 0)`;
  });
}

function act(what) {
  S.unlock();
  if (!heroes.length) return;
  W.later(0.1, () => {});
  const faceBack = (after) => heroes.forEach((h, i) => W.later(after + i * 0.1, () => (h.facing = REST_FACE)));
  const c = D.critters[idx];
  const stagger = (fn, gap = 0.35) => heroes.forEach((h, i) => W.later(i * gap, () => fn(h, i)));
  G.demoReset([...heroes, ...targets]);
  switch (what) {
    case 'attack':
      stagger((h, i) => G.demoAttack(h, targets[i]), 0.5);
      faceBack(3.2);
      break;
    case 'power':
      // one after another, so each one's effect can be seen
      heroes.forEach((h, i) => {
        W.later(i * 2.6, () => {
          G.demoReset([...heroes, ...targets]);
          for (const t of targets) t.stun(0);
          G.demoPower(h, targets, heroes.filter((x) => x !== h));
          W.later(2.3, () => (h.facing = REST_FACE));
        });
      });
      break;
    case 'walk':
      stagger((h, i) => {
        h.moveTo(new THREE.Vector3(X[i], 0, Z_HEROES - 2.2), 0.9);
        W.later(1.0, () => h.moveTo(new THREE.Vector3(X[i], 0, Z_HEROES), 0.9));
        W.later(0.9, () => FX.dust(h.group.position, 3));
      }, 0.1);
      break;
    case 'win':
      stagger((h, i) => {
        h.creature.setMood('happy');
        FX.confetti(h.group.position.clone().setY(0), [FX.THEME[c.type].c1, FX.THEME[c.type].c2, 0xffffff]);
        S.cry(c, 'win');
        W.later(2.4, () => h.creature.setMood(''));
      }, 0.2);
      break;
    case 'hit':
      stagger((h, i) => {
        h.hit(targets[i].group.position);
        FX.hitFx(c.type, h.group.position.clone().setY(0.3), 1.2);
        S.sfx(`hit_${c.type}`);
        S.cry(c, 'faint');
      }, 0.3);
      break;
    case 'evolve':
      if (heroes[0].evolving || heroes[1].evolving) break;
      for (const i of [0, 1]) {
        heroes[i].evolveTo(i + 2);
        S.sfx('evolve');
      }
      W.later(2.6, () => {
        heroes[0].setStar(1);
        heroes[1].setStar(2);
      });
      break;
    default:
  }
  void busy;
}

// tests can open it directly: /critters?test
if (new URLSearchParams(location.search).has('test')) {
  window.__dex = { open: (id) => openDex(id), act: (what) => act(what), heroes: () => heroes, targets: () => targets };
}
