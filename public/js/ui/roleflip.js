// The role flip. At the start of each game your role card drops in face down, flips over to show your role (the
// same face as the role card, R: team pill + goal pictogram, big icon, name, type), then shrinks away into the
// 📜 Role card button, which glows until you open it. Once per game per player (localStorage, keyed on the ship
// code, the server's gameId and your id), so a refresh does not play it again. Tap or Escape skips a step.
//
// Hidden info: this reads ONLY your own role as the server shows it to you (state.you.role). A Space Drunk sees
// the role they think they have, a Method Actor sees the demon, exactly like their card. The card is neutral (the
// only team colour is the small pill), and the timing and sounds are the same for every role and team, so nobody
// on the couch can hear or time which side you are on. No speech, no chat line.
import { $, el } from '../util.js';
import { store, role } from '../store.js';
import { sfx } from '../audio.js';
import { uiZoom } from './settings.js';
import { roleFace } from './rolecard.js';
import { flipPlan, remember } from './glyphs.js';

const KEY = 'nms-role-seen';
// The timeline, the same for everyone: drop in, flip at 0.7 s, hold, shrink into the button at 3.6 s for 0.7 s.
const FLIP_AT = 700;
const LEAVE_AT = 3600;
const LEAVE_MS = 700;

let memo = {}; // when localStorage is blocked
let playing = null; // { key, step, stop }
let waitT = 0;

function load() {
  try {
    const seen = JSON.parse(localStorage.getItem(KEY) || '{}');
    return seen && typeof seen === 'object' ? seen : {};
  } catch {
    return memo;
  }
}

function save(seen) {
  memo = seen;
  try {
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {}
}

// Called on every state. Starts the flip the first time this player sees this game (also after a reconnect on a
// new device), never in the lobby, at the end, for the Captain, a spectator, a replay or a dead player.
export function renderRoleFlip(state) {
  if (state.phase === 'lobby') $('btn-role')?.classList.remove('got-card');
  if (playing) {
    // the game ended or went back to the lobby (or this is another ship) mid-flip: just go
    if (state.phase === 'lobby' || state.phase === 'ended' || state.code !== playing.code) playing.stop();
    return;
  }
  if (!waitT && flipPlan(load(), state)) tryStart();
}

function tryStart() {
  waitT = 0;
  const s = store.state;
  const plan = s && flipPlan(load(), s);
  if (!plan || playing) return;
  // never over a title card (Day 1, Explore...): wait for it to slide away
  if ($('title-card') && !$('title-card').hidden) {
    waitT = setTimeout(tryStart, 300);
    return;
  }
  const r = role(plan.role);
  const team = r && store.data.types[r.type]?.team;
  if (!team) return;
  save(remember(load(), plan.key, plan.role)); // saved at the START: the many state updates can't play it twice
  playing = play(r, team, s.code);
}

function play(r, team, code) {
  const { goal, banner, face } = roleFace(r, team);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const card = el('div', { className: 'rf-card' },
    el('div', { className: 'rf-inner' },
      el('div', { className: 'rf-face rf-back', 'aria-hidden': 'true' }, el('span', {}, '🚀')),
      el('div', { className: 'rf-face rf-front' }, el('div', { className: 'rf-banner' }, ...banner), face)));
  const box = el('div', {
    className: `role-flip${calm ? ' calm' : ''}`,
    role: 'dialog',
    'aria-label': `${r.name}. ${goal}`,
    title: `${r.icon} ${r.name}. ${goal} Tap to skip. Press R for your role card.`,
  }, card);
  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  let step = 0; // 0 face down, 1 face up, 2 leaving

  const flip = () => {
    if (step > 0) return;
    step = 1;
    card.classList.add('flipped');
    sfx('chime');
  };
  const leave = () => {
    if (step > 1) return;
    flip();
    step = 2;
    // shrink toward the 📜 button (the overlay is zoomed by the text size, so screen pixels are divided by it)
    const target = $('btn-role')?.getBoundingClientRect();
    const from = card.getBoundingClientRect();
    if (!calm && target && target.width > 0 && from.width > 0) {
      const z = uiZoom();
      card.style.setProperty('--dx', `${(target.left + target.width / 2 - (from.left + from.width / 2)) / z}px`);
      card.style.setProperty('--dy', `${(target.top + target.height / 2 - (from.top + from.height / 2)) / z}px`);
    }
    box.classList.add('out');
    at(LEAVE_MS, () => {
      if ($('modal')?.hidden !== false) $('btn-role')?.classList.add('got-card'); // (not if R already opened the card)
      stop();
    });
  };
  const next = () => (step === 0 ? flip() : leave());
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    next();
  };
  function stop() {
    timers.forEach(clearTimeout);
    window.removeEventListener('keydown', onKey, true);
    box.remove();
    if (playing?.box === box) playing = null;
  }

  box.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    next();
  });
  window.addEventListener('keydown', onKey, true);
  document.body.append(box);
  sfx('whoosh');
  if (calm) card.classList.add('flipped'); // reduced motion: face up from the start, just a fade in and out (same sounds)
  at(FLIP_AT, flip);
  at(LEAVE_AT, leave);
  return { box, code, stop };
}
