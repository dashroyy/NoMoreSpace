// The in-game HUD: top bar, the bridge-table ring (seats, nominations, the
// vote clock), action buttons and the minimap.
import { $, el, clear, formatTime, problem, toast, replay } from '../util.js';
import { store, send, serverNow, player, isCaptain, suitHex, themeInfo } from '../store.js';
import { sfx } from '../audio.js';
import { ROOMS, CORRIDORS, roomOutline } from '../world/layout.js';
import { blackHoleProgress } from '../world/world.js';
import { canTeleport, teleportTo, ROOM_ICONS } from './rooms.js';
import { TASK_LOOK } from './tasklook.js';
import { renderVote, openNominate, votesTodayList } from './vote.js';
import { claimTag, updateClaimButton } from './social.js';
import { badgeFor } from './notebook.js';
import { fillTextIcons, strokeTextIcons } from '../icons.js';
import { uiZoom } from './settings.js';
import { initial, inkFor } from './tokens.js';

const DAY_PHASES = ['roam', 'meeting', 'nominations'];
const READY_PHASES = ['dawn', ...DAY_PHASES]; // (the night has its own Ready button, in the night panel)
const READY_LABEL = { dawn: 'Ready for the day', roam: 'Ready for the meeting', meeting: 'Ready for nominations', nominations: 'No more nominations' };

// How many are ready (players away from the keyboard count too), out of how many are needed. Only connected
// players count, the same as the server's everyoneReady(): a disconnected id still in ready/afk would show 9/8.
export function readyTally(state) {
  const live = new Set((state.players || []).filter((p) => p.connected).map((p) => p.id));
  const need = state.readyNeeded || 0;
  const have = Math.min(need, [...new Set([...(state.ready || []), ...(state.afk || [])])].filter((id) => live.has(id)).length);
  return { have, need };
}

const PHASE_NAMES = {
  lobby: 'Docked', night: 'Night', dawn: 'Dawn', roam: 'Explore', meeting: 'Meeting', nominations: 'Nominations', lastwords: 'Last words', dusk: 'Dusk', ended: 'Mission over',
};

let selectMode = null; // { kind: 'shoot' | 'puppet', onPick }
let world = null;

export function initHud(w, { onRoleCard, onUse, onPuppetPick }) {
  world = w;
  $('btn-role').addEventListener('click', onRoleCard);
  $('btn-help').addEventListener('click', () => onRoleCard('help'));
  $('btn-use').addEventListener('click', onUse);
  $('ring-toggle').addEventListener('click', () => $('ring-panel').classList.toggle('collapsed'));
  $('btn-hand').addEventListener('click', toggleHand);
  $('btn-done-speaking').addEventListener('click', () => send('done-speaking').catch((e) => problem(e.message)));
  $('btn-ready').addEventListener('click', () => {
    const up = !store.state?.you?.ready;
    send('ready', { on: up }).then(() => sfx(up ? 'lock' : 'click')).catch((e) => problem(e.message));
  });
  $('btn-shoot').addEventListener('click', () => {
    if (selectMode?.kind === 'shoot') {
      selectMode = null;
      renderRing();
      return;
    }
    selectMode = {
      kind: 'shoot',
      onPick: (p) => {
        if (!confirm(`Fire your one plasma shot at ${p.name}? Everyone will see it.`)) return;
        send('shoot', { target: p.id }).then(() => sfx('shot')).catch((e) => problem(e.message));
        selectMode = null;
      },
    };
    toast('Click a player on the bridge table to shoot them.', 'info');
    renderRing();
  });
  $('btn-emote').addEventListener('click', toggleEmotes);
  hud.onPuppetPick = onPuppetPick;
  window.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || $('hud').hidden || !$('modal').hidden) return;
    // a last-chance card is up: Tab moves between its buttons and Space presses them (no map, hand or menus)
    if (['wish', 'offer', 'jackpot'].some((id) => $(id) && !$(id).hidden)) return;
    const k = e.key.toLowerCase();
    if (k === 'r') onRoleCard();
    if (k === 'e' && !$('btn-use').hidden) onUse();
    if (k === 'q') toggleEmotes();
    if (e.key === 'Tab') {
      e.preventDefault();
      toggleBigMap();
    }
    if (k === 'c' && !$('btn-claim').hidden) $('btn-claim').click();
    if (k === 'l') onRoleCard('log');
    if (k === ' ' && !$('btn-hand').hidden) {
      e.preventDefault();
      toggleHand();
    }
  });
  buildEmoteMenu();
  setInterval(tick, 250);
  setInterval(drawMinimap, 200);
  $('map-expand').addEventListener('click', () => toggleBigMap(true));
  $('bigmap-close').addEventListener('click', () => toggleBigMap(false));
  $('bigmap-canvas').addEventListener('click', bigMapClick);
  window.addEventListener('keydown', (e) => e.key === 'Escape' && !$('bigmap').hidden && toggleBigMap(false));
  // click a room on the map to teleport there
  $('minimap').addEventListener('click', (e) => {
    const c = $('minimap');
    const b = c.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * c.width;
    const pz = ((e.clientY - b.top) / b.height) * c.height;
    const x = ((px - 5) / (c.width - 10)) * (BOUNDS.x1 - BOUNDS.x0) + BOUNDS.x0;
    const z = ((pz - 5) / (c.height - 10)) * (BOUNDS.z1 - BOUNDS.z0) + BOUNDS.z0;
    const room = ROOMS.find(({ rect: [x0, z0, x1, z1] }) => x >= x0 - 1 && x <= x1 + 1 && z >= z0 - 1 && z <= z1 + 1);
    if (room && canTeleport()) teleportTo(room.id);
  });
}

export const hud = { onPuppetPick: null };

// The emote picker: big picture tiles in two groups (dances and reactions), a short name under each.
const EMOTE_TILES = {
  dance: ['💃', 'Dance'], scooby: ['🐶', 'Scooby'], scuba: ['🤿', 'Scuba'], floss: ['🧵', 'Floss'], robot: ['🤖', 'Robot'], disco: ['🕺', 'Disco'],
  breakdance: ['🤸', 'Break'], twist: ['🌪️', 'Twist'], moonwalk: ['🌙', 'Moonwalk'],
  wave: ['👋', 'Wave'], jump: ['🦘', 'Jump'], spin: ['🌀', 'Spin'], shrug: ['🤷', 'Shrug'], point: ['👉', 'Point'], cry: ['😭', 'Cry'], laugh: ['🤣', 'Laugh'],
  cheer: ['🎉', 'Cheer'], clap: ['👏', 'Clap'], bow: ['🙇', 'Bow'], flex: ['💪', 'Flex'], facepalm: ['🤦', 'Facepalm'], salute: ['🎖️', 'Salute'], heart: ['💖', 'Love'], sleep: ['😴', 'Sleep'],
};
const EMOTE_GROUPS = [
  ['💃 Dances', ['dance', 'scooby', 'scuba', 'floss', 'robot', 'disco', 'breakdance', 'twist', 'moonwalk']],
  ['🙌 Reactions', ['wave', 'jump', 'spin', 'shrug', 'point', 'cry', 'laugh', 'cheer', 'clap', 'bow', 'flex', 'facepalm', 'salute', 'heart', 'sleep']],
];

function buildEmoteMenu() {
  const all = store.data.playerEmotes;
  const tile = (e) => {
    const [icon, name] = EMOTE_TILES[e] || ['✨', e];
    const key = all.indexOf(e);
    return el('button', { className: 'emote-tile', title: name, onclick: () => { send('emote', { emote: e }).catch(() => {}); $('emote-menu').hidden = true; } },
      key >= 0 && key < 9 ? el('kbd', {}, key + 1) : null,
      el('span', { className: 'ico' }, icon),
      el('span', { className: 'nm' }, name));
  };
  clear($('emote-menu'), ...EMOTE_GROUPS.flatMap(([title, list]) => [
    el('div', { className: 'eg-head' }, title),
    el('div', { className: 'eg' }, ...list.filter((e) => all.includes(e)).map(tile)),
  ]));
}

function toggleEmotes() {
  if (isCaptain()) return;
  $('emote-menu').hidden = !$('emote-menu').hidden;
}

function toggleHand() {
  const nom = store.state?.nomination;
  if (!nom) return;
  const up = !nom.hands[store.me];
  send('hand', { up }).then(() => sfx(up ? 'hand' : 'click')).catch((e) => problem(e.message));
}

export function setSelectMode(mode) {
  selectMode = mode;
  renderRing();
}

// ---------------------------------------------------------------------------
// The top bar's stat chips (built once, updated in place so the dawn count-up can run)
// ---------------------------------------------------------------------------

const COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
let stats = null;
let doomAnim = false;
// The doom % shown before nightfall. It is held through the night (the night's step is applied at dawn, as
// the ship lurches), so dawn always counts up from it, even on a night nobody died.
let heldDoom = null;
export function shownDoom() {
  return heldDoom;
}

function horizonStats() {
  const box = $('hud-horizon');
  if (stats && stats.doom.isConnected) return stats;
  stats = {
    doom: el('span', { className: 'stat doom' }, el('span', { className: 'ico' }), el('b'), el('span', { className: 'doom-bar' }, el('i'))),
    alive: el('span', { className: 'stat alive' }, '🧑‍🚀', el('b')),
    votes: el('span', { className: 'stat votes' }, '🗳️', el('b')),
    pot: el('span', { className: 'stat pot', hidden: true }, '💰', el('b')),
    sick: el('span', { className: 'stat sick infected-badge', hidden: true }, '🤒'),
  };
  box.replaceChildren(stats.doom, stats.alive, stats.votes, stats.pot, stats.sick);
  return stats;
}

// Dawn: the doom % jumps up big, counts up, and a red +N% floats away (instead of a "the ship lurches" toast).
// Called as the phase changes (before the top bar re-renders), so the old number is held until the lurch lands.
export function bumpDoom(from, to, delay = 400) {
  if (!(to > from)) return;
  const st = horizonStats();
  const b = st.doom.querySelector('b');
  doomAnim = true;
  b.textContent = `${from}%`;
  setTimeout(() => {
    const plus = el('span', { className: 'doom-plus' }, `+${to - from}%`);
    st.doom.append(plus);
    setTimeout(() => plus.remove(), 1400);
    // no count-up while the tab is hidden (animation frames are paused) or for reduced motion
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      b.textContent = `${to}%`;
      doomAnim = false;
      return;
    }
    // and never leave the chip stuck mid-count if frames stop (the tab is hidden part-way)
    setTimeout(() => {
      if (!doomAnim) return;
      b.textContent = `${heldDoom ?? to}%`;
      doomAnim = false;
    }, 1500);
    st.doom.classList.remove('bump');
    void st.doom.offsetWidth;
    st.doom.classList.add('bump');
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 900);
      b.textContent = `${Math.round(from + (to - from) * k)}%`;
      if (k < 1) requestAnimationFrame(step);
      else doomAnim = false;
    };
    requestAnimationFrame(step);
  }, delay);
}

// ---------------------------------------------------------------------------
// Render (called on every state change)
// ---------------------------------------------------------------------------

export function renderHud(state) {
  $('hud-code').textContent = state.code;
  const label = PHASE_NAMES[state.phase] + (['night'].includes(state.phase) ? ` ${state.night}` : ['dawn', 'roam', 'meeting', 'nominations', 'lastwords', 'dusk'].includes(state.phase) ? ` · Day ${state.day}` : '');
  $('hud-phase').textContent = label;
  const alive = state.aliveCount;
  const hole = Math.round(blackHoleProgress(state) * 100);
  const theme = themeInfo(state.script);
  // the top bar as icon chips with big numbers: doom %, alive, votes to banish (+ the Citadel's pot,
  // the Outbreak's 🤒); the sentences are the tooltips
  const st = horizonStats();
  st.doom.querySelector('.ico').textContent = theme.doomIcon;
  const night = state.phase === 'night' && heldDoom != null;
  const show = night ? heldDoom : hole;
  if (!night) heldDoom = hole;
  if (!doomAnim) st.doom.querySelector('b').textContent = `${show}%`;
  st.doom.querySelector('.doom-bar i').style.width = `${show}%`;
  st.doom.title = `${theme.doomTip}\n${theme.lurch.replace('{pct}', hole)}`;
  st.alive.querySelector('b').textContent = alive;
  st.alive.title = `${alive} alive`;
  st.votes.querySelector('b').textContent = state.threshold;
  st.votes.title = `${state.threshold} ${theme.banishVotes}`;
  st.pot.hidden = state.pot == null;
  if (state.pot != null) {
    st.pot.querySelector('b').textContent = COMPACT.format(state.pot);
    st.pot.title = `The Prize Pot: ${state.pot.toLocaleString('en-US')} star-gold. Every mission you complete adds more; the winners split it.`;
  }
  const sick = state.you?.infected;
  st.sick.hidden = !sick;
  if (sick) st.sick.title = `You are infected! You burst when night ${sick.bursts} ends unless a Vaccinator cures you. Your abilities malfunction until then.`;
  document.body.classList.toggle('horizon-close', state.phase !== 'lobby' && alive <= 4);
  // the Observation Array: the first half of the bar is the clue, the second half a bonus clue
  const charge = state.charge || 0;
  const needed = state.chargeNeeded || 1;
  const box = $('hud-charge');
  box.querySelector('span').style.width = `${Math.min(1, charge / needed) * 50}%`;
  box.querySelector('em').style.width = `${Math.min(1, Math.max(0, charge - needed) / needed) * 50}%`;
  box.querySelector('i').textContent = `${charge}/${needed}`;
  box.classList.toggle('full', charge >= needed);
  box.classList.toggle('over', charge >= needed * 2);
  const before = box.dataset.charge === undefined ? null : Number(box.dataset.charge);
  if (before !== null && before < charge) {
    box.classList.remove('pulse');
    void box.offsetWidth;
    box.classList.add('pulse');
    // the milestones pop off the bar instead of a toast (a reconnect, with no "before", stamps nothing)
    const half = Math.ceil(needed / 2);
    if (before < needed * 2 && charge >= needed * 2) stampCharge(box, '✨ ×2', 'over');
    else if (before < needed && charge >= needed) stampCharge(box, '🔭 ✓', 'full');
    else if (before < half && charge >= half && charge < needed) stampCharge(box, '½ 🔭', 'half');
  }
  box.dataset.charge = charge;
  box.title = charge >= needed * 2
    ? 'Observation Array OVERCHARGED: a clue AND a bonus clue tomorrow. Everyone who did tasks gets them decoded.'
    : charge >= needed
      ? `Observation Array charged: a clue drifts past the Observation Deck tomorrow, and everyone who did tasks gets it decoded. ${needed * 2 - charge} more tasks add a bonus clue.`
      : `Observation Array ${charge}/${needed}: ${needed - charge} more tasks and a clue appears tomorrow. Ghosts' tasks count too. The day's top technician gets a secret from ARIA.`;

  const you = state.you || {};
  const nom = state.nomination;
  // voting happens in the vote panel now (vote.js)
  $('btn-hand').hidden = true;
  // last words: the airlocked player (or the host/Captain) can finish early
  $('btn-done-speaking').hidden = !(state.phase === 'lastwords' && (state.lastWords?.id === you.id || you.isController));
  updateClaimButton(state);
  // everyone ready = skip the rest of this part of the day
  const readyBtn = $('btn-ready');
  readyBtn.hidden = !you.id || you.isCaptain || !READY_PHASES.includes(state.phase) || !!nom;
  if (!readyBtn.hidden) {
    // ⏭️ + a big "3/8" over a fill bar; the phase phrase and the rule live in the tooltip
    const { have, need } = readyTally(state);
    readyBtn.classList.toggle('on', !!you.ready);
    readyBtn.querySelector('b').textContent = `${you.ready ? '✓ ' : ''}${have}/${need}`;
    readyBtn.style.setProperty('--rd', need ? have / need : 0); // (not --fill: the retro skin owns that name)
    readyBtn.classList.toggle('full', need > 0 && have >= need);
    if (have > +(readyBtn.dataset.have || 0)) replay(readyBtn, 'bump');
    readyBtn.dataset.have = have;
    const tip = `${READY_LABEL[state.phase]}: ${have} of ${need} ready. ` + (state.mode === 'captain' && !state.autoAdvance
      ? 'Tell the Captain you are happy to move on.'
      : 'When everyone is ready, the ship moves on without waiting for the timer.');
    readyBtn.title = tip;
    readyBtn.setAttribute('aria-label', tip);
  }
  $('btn-shoot').hidden = !you.gunner || !DAY_PHASES.includes(state.phase);
  $('btn-shoot').classList.toggle('on', selectMode?.kind === 'shoot');
  $('btn-emote').hidden = !!you.isCaptain;
  if (!['roam', 'lobby'].includes(state.phase)) $('btn-use').hidden = true;

  renderRing();
  renderNomination(state);
  renderVote(state);
}

function seatHint(state) {
  const you = state.you || {};
  if (selectMode?.kind === 'shoot') return '🔫 Click a player to shoot.';
  if (selectMode?.kind === 'puppet') return '🎭 Click a player to puppet.';
  if (state.phase === 'nominations' && !state.nomination && you.alive && !you.isCaptain) {
    const me = player(you.id);
    if (me && !me.nominatedSomeone) return '☝️ Nominate someone';
    return '✔ Nominated';
  }
  if (state.phase === 'nominations' && !state.nomination) return '⏳ Nominations…';
  if (state.phase === 'meeting') return '🗣️ Talk it over';
  return '';
}

export function renderRing() {
  const state = store.state;
  if (!state) return;
  const ring = $('ring');
  const players = state.players;
  const n = players.length;
  const nom = state.nomination;
  const box = ring.getBoundingClientRect().width > 0 ? 270 : 270;
  const c = box / 2;
  const R = c - 32;
  const children = [el('div', { className: 'table' })];
  if (nom && nom.stage === 'count' && nom.index >= 0) {
    const currentId = nom.order[Math.min(nom.index, nom.order.length - 1)];
    const seat = players.find((p) => p.id === currentId)?.seat ?? 0;
    const angle = (seat / n) * 360;
    children.push(el('div', { className: 'hand-clock', style: { transform: `rotate(${angle + 180}deg)` } }));
  }
  const you = state.you || {};
  const meP = players.find((p) => p.id === you.id);
  for (const p of players) {
    const a = -Math.PI / 2 + (p.seat / n) * Math.PI * 2;
    const x = c + Math.cos(a) * R;
    const y = c + Math.sin(a) * R;
    const nominatable = state.phase === 'nominations' && !nom && you.alive && meP && !meP.nominatedSomeone && p.alive && !p.nominated;
    const selectable = selectMode ? p.alive || selectMode.kind === 'puppet' : nominatable;
    const cls = ['seat', p.alive ? '' : 'dead', p.id === you.id ? 'me' : '', p.connected ? '' : 'offline', nom?.nominee === p.id ? 'nominee' : '', state.block?.id === p.id ? 'block' : '', selectable ? 'selectable' : ''];
    const isCurrent = nom?.stage === 'count' && nom.order[nom.index] === p.id;
    if (isCurrent) cls.push('current');
    if (nom?.locked?.[p.id] && nom.hands[p.id]) cls.push('locked-yes');
    const badge = p.id !== you.id && !you.isCaptain && state.phase !== 'lobby' ? badgeFor(p.id) : null;
    // a letter on every token, so colour is never the only way to tell people apart
    const token = el('div', { className: 'token', style: { background: suitHex(p) } },
      p.alive ? el('span', { className: 'initial', style: { color: inkFor(suitHex(p)) } }, initial(p.name)) : '👻',
      p.ghostVote ? el('span', { className: 'ghostvote', title: 'Has a ghost vote' }) : null,
      badge ? el('span', { className: `nb-badge ${badge.trust}`, title: badge.title }, badge.text) : null,
      state.afk?.includes(p.id) ? el('span', { className: 'afk-badge', title: 'Away from keyboard (counts as ready)' }, '💤')
        : READY_PHASES.includes(state.phase) && state.ready?.includes(p.id) && !nom ? el('span', { className: 'ready-tick', title: 'Ready to move on' }, '✓') : null,
    );
    const seat = el('button', { className: cls.join(' '), dataset: { id: p.id }, style: { left: `${x}px`, top: `${y}px` }, title: `${p.name}${p.bio ? ` (is ${p.bio})` : ''}${p.alive ? '' : ' (dead)'}${p.nominated ? ' · nominated today' : ''}${p.nominatedSomeone ? ' · has nominated' : ''}` },
      nom && nom.hands[p.id] && (nom.locked[p.id] || p.id === you.id) ? el('span', { className: 'hand' }, '✋') : null,
      nom && nom.stage !== 'count' && nom.cast?.includes(p.id) ? el('span', { className: 'cast-tick', title: 'Has voted' }, '🗳️') : null,
      token,
      el('span', { className: 'nm' }, p.name),
      claimTag(state, p.id),
    );
    seat.addEventListener('click', () => clickSeat(p, nominatable));
    children.push(seat);
  }
  ring.replaceChildren(...children);
  $('ring-hint').textContent = seatHint(state);
}

function clickSeat(p, nominatable) {
  if (selectMode) {
    if (!p.alive && selectMode.kind !== 'puppet') return;
    selectMode.onPick(p);
    renderRing();
    return;
  }
  if (nominatable) openNominate(p.id);
}

function renderNomination(state) {
  // the big vote panel shows the live vote; the bridge table panel keeps today's record
  const box = $('nomination-box');
  const list = votesTodayList(state);
  const block = state.block?.id && state.phase === 'nominations' ? el('div', { className: 'hint' }, `☠️ On the block: ${player(state.block.id)?.name} (${state.block.votes} votes)`) : null;
  box.hidden = !list && !block;
  if (!box.hidden) clear(box, block, list);
}

// ---------------------------------------------------------------------------
// Timers & minimap
// ---------------------------------------------------------------------------

function tick() {
  const state = store.state;
  if (!state || $('hud').hidden) return;
  const timer = $('hud-timer');
  if (state.paused) {
    timer.textContent = `⏸ ${formatTime(state.pausedRemaining)}`;
    timer.className = 'timer paused';
  } else if (state.phaseEndsAt) {
    const left = state.phaseEndsAt - serverNow();
    timer.textContent = formatTime(left);
    timer.className = `timer ${left < 15000 && left > 0 ? 'urgent' : ''}`;
  } else {
    timer.textContent = state.phase === 'lobby' ? '—' : '∞';
    timer.className = 'timer';
  }
  const nt = document.getElementById('nom-timer');
  if (nt && state.nomination) nt.textContent = formatTime(state.nomination.stageEndsAt - serverNow());
}

const BOUNDS = { x0: -50, x1: 54, z0: -36, z1: 50 };
function drawMinimap() {
  const canvas = $('minimap');
  if (!world || $('hud').hidden || getComputedStyle(canvas).display === 'none') return;
  drawMap(canvas, false);
}

// Draw the station: rooms, corridors, tasks still to do and where everyone is.
// big: the full-screen map (Tab) with room names, cut corners and player names.
function drawMap(canvas, big) {
  const g = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const pad = big ? 24 : 5;
  const sx = (x) => ((x - BOUNDS.x0) / (BOUNDS.x1 - BOUNDS.x0)) * (W - pad * 2) + pad;
  const sz = (z) => ((z - BOUNDS.z0) / (BOUNDS.z1 - BOUNDS.z0)) * (H - pad * 2) + pad;
  const k = big ? 2.6 : 1; // sizes scale up on the big map
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(80,100,160,0.35)';
  for (const [x0, z0, x1, z1] of CORRIDORS) g.fillRect(sx(x0), sz(z0), sx(x1) - sx(x0), sz(z1) - sz(z0));
  for (const r of ROOMS) {
    const [x0, z0, x1, z1] = r.rect;
    const here = world.room === r.id;
    g.fillStyle = here ? 'rgba(108,240,255,0.35)' : 'rgba(120,140,200,0.25)';
    if (big) {
      // the real module shape, with its corners cut off
      g.beginPath();
      roomOutline(r.rect).forEach(([x, z], i) => (i ? g.lineTo(sx(x), sz(z)) : g.moveTo(sx(x), sz(z))));
      g.closePath();
      g.fill();
      g.strokeStyle = `#${r.light.toString(16).padStart(6, '0')}`;
      g.globalAlpha = 0.7;
      g.lineWidth = 2;
      g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = '#e6ecff';
      g.font = "16px 'Silkscreen', monospace";
      g.textAlign = 'center';
      fillTextIcons(g, r.name.toUpperCase(), sx((x0 + x1) / 2), sz(z0) + 22);
      g.textAlign = 'start';
    } else g.fillRect(sx(x0), sz(z0), sx(x1) - sx(x0), sz(z1) - sz(z0));
    if (r.task && !world.doneTasks.has(r.task) && store.state?.phase === 'roam') {
      g.fillStyle = '#ffd27a';
      g.beginPath();
      g.arc(sx((x0 + x1) / 2), sz((z0 + z1) / 2) + (big ? 18 : 0), 2.5 * k, 0, Math.PI * 2);
      g.fill();
    }
  }
  // everyone else, as dots in their suit colour (with a letter, and on the big map their name)
  const players = store.state?.players || [];
  if (['lobby', 'roam'].includes(store.state?.phase) && !world.blackout) {
    for (const [id, p] of Object.entries(world.whereabouts())) {
      if (id === world.myId) continue;
      const pl = p.phantom ? { cosmetics: p.phantom.avatar.look, alive: true, name: p.phantom.name || '?' } : players.find((x) => x.id === (world.disguise?.[id] || id));
      g.globalAlpha = pl && !pl.alive ? 0.45 : 1;
      g.fillStyle = pl ? suitHex(pl) : '#fff';
      g.beginPath();
      g.arc(sx(p.x), sz(p.z), 5 * (big ? 1.8 : 1), 0, Math.PI * 2);
      g.fill();
      if (pl) {
        g.fillStyle = inkFor(suitHex(pl));
        g.font = `bold ${big ? 12 : 7}px 'Silkscreen', sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(initial(pl.name), sx(p.x), sz(p.z) + 0.5);
        if (big) outlined(g, `${pl.name}${pl.alive ? '' : ' 👻'}`, sx(p.x), sz(p.z) + 21, "18px 'VT323', monospace", '#ffffff');
        g.textAlign = 'start';
        g.textBaseline = 'alphabetic';
      }
    }
    g.globalAlpha = 1;
  }
  if (!isCaptain() && !store.state?.you?.isSpectator) {
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5 * (big ? 1.5 : 1);
    g.fillStyle = '#6cf0ff';
    g.beginPath();
    g.arc(sx(world.local.x), sz(world.local.z), 4 * (big ? 2 : 1), 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (big) outlined(g, 'YOU', sx(world.local.x), sz(world.local.z) + 22, "14px 'Silkscreen', monospace", '#6cf0ff');
  }
  if (!big) {
    const room = ROOMS.find((r) => r.id === world.room);
    g.fillStyle = '#cfd6ff';
    g.font = '9px Silkscreen, monospace';
    fillTextIcons(g, room ? room.name : 'Corridor', 6, H - 6);
  }
}

// Centred text with a dark edge, so names stay readable over the coloured rooms.
function outlined(g, text, x, y, font, color) {
  g.save();
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  strokeTextIcons(g, text, x, y);
  g.fillStyle = color;
  fillTextIcons(g, text, x, y);
  g.restore();
}

// ---------- the full-screen map (Tab) ----------
let bigMapTimer = null;
export function toggleBigMap(open = $('bigmap').hidden) {
  const box = $('bigmap');
  box.hidden = !open;
  clearInterval(bigMapTimer);
  if (!open) return;
  const draw = () => drawMap($('bigmap-canvas'), true);
  draw();
  bigMapTimer = setInterval(draw, 200);
}

function bigMapClick(e) {
  const c = $('bigmap-canvas');
  const b = c.getBoundingClientRect();
  const pad = 24;
  const px = ((e.clientX - b.left) / b.width) * c.width;
  const pz = ((e.clientY - b.top) / b.height) * c.height;
  const x = ((px - pad) / (c.width - pad * 2)) * (BOUNDS.x1 - BOUNDS.x0) + BOUNDS.x0;
  const z = ((pz - pad) / (c.height - pad * 2)) * (BOUNDS.z1 - BOUNDS.z0) + BOUNDS.z0;
  const room = ROOMS.find(({ rect: [x0, z0, x1, z1] }) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
  if (room && canTeleport()) {
    teleportTo(room.id);
    toggleBigMap(false);
  }
}

// The one Use target: 🛠️ + the console's room icon, last in the action bar. It pops in when you reach a task.
export function setUsePrompt(taskId) {
  const b = $('btn-use');
  const was = b.hidden;
  const task = taskId ? store.data.tasks[taskId] : null;
  b.hidden = !task;
  if (!task) return;
  b.querySelector('.use-ico').textContent = TASK_LOOK[taskId]?.icon || ROOM_ICONS[task.room] || '🛠️'; // (the same picture as the task's header)
  b.title = `🛠️ ${task.name} (E)`;
  b.setAttribute('aria-label', task.name);
  if (was) replay(b, 'pop');
}

// The big title card for each new part of the day: black bars slide in, the title sweeps open across the middle
// of the screen in the part of the day's colour, then it all slides away.
export function titleCard(title, subtitle = '', { accent = '#6cf0ff', ms = 2600 } = {}) {
  const c = $('title-card');
  if (!c) return phaseBanner(title, subtitle, ms);
  clear(c,
    el('div', { className: 'tc-bar top' }),
    el('div', { className: 'tc-bar bottom' }),
    el('div', { className: 'tc-band' },
      el('div', { className: 'tc-line' }),
      el('div', { className: 'tc-title' }, title),
      subtitle ? el('div', { className: 'tc-sub' }, subtitle) : null,
      el('div', { className: 'tc-line' })));
  c.style.setProperty('--accent', accent);
  $('phase-banner').hidden = true;
  c.hidden = false;
  c.classList.remove('out');
  replay(c, 'on');
  clearTimeout(titleCard.out);
  clearTimeout(titleCard.gone);
  titleCard.out = setTimeout(() => c.classList.add('out'), ms);
  titleCard.gone = setTimeout(() => {
    c.hidden = true;
    c.classList.remove('on', 'out');
  }, ms + 500);
}

export function phaseBanner(title, subtitle = '', ms = 3500) {
  const b = $('phase-banner');
  clear(b, title, subtitle ? el('small', {}, subtitle) : null);
  b.hidden = false;
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  clearTimeout(phaseBanner.t);
  phaseBanner.t = setTimeout(() => (b.hidden = true), ms);
}

// A big stamp that pops out of the Observation Array bar when it hits a milestone.
function stampCharge(box, text, kind) {
  sfx('chime');
  box.classList.remove('stamp');
  void box.offsetWidth;
  box.classList.add('stamp');
  const r = box.getBoundingClientRect();
  const z = uiZoom();
  const stamp = el('div', { className: `charge-stamp ${kind}`, style: { left: `${(r.left + r.width / 2) / z}px`, top: `${(r.bottom + 6) / z}px` } }, text);
  document.body.append(stamp);
  setTimeout(() => stamp.remove(), 1600);
}
