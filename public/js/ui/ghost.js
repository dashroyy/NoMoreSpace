// The ghost moment. When you die, a big 👻 rises at the bottom of the screen with what the dead can still do,
// as tiles: 🗳️ your one ghost vote, 🔮 your secret bet, 👻 haunting, 🔧 tasks, 🎨 painting. At night the dead
// get the same tiles (plus 💬 the ghost channel) instead of a paragraph. Tap a tile to do it, or to read its rule.
//
// Hidden info: this file only reads the ghost's OWN vote, bet and haunt count, plus the phase. It never looks at
// anyone's card, side or cause of death, so every ghost sees the same tiles. Nothing to fake, nothing to leak.
import { $, el, clear, buzz } from '../util.js';
import { store, player, themeInfo, demonGlyph } from '../store.js';
import { sfx } from '../audio.js';
import { openBet } from './party.js';
import { playerToken } from './tokens.js';

const VOTE_TIP = 'You keep ONE ghost vote for the rest of the game. Voting YES uses it up.';
const VOTE_USED = 'Your ghost vote is used up.';
const HAUNT_TIP = 'While the crew explores, float into a room: 💡 flicker the lights, 📦 drop a crate or 🎃 make a pumpkin cackle (3 a day).';
const TASKS_TIP = "Ghosts' tasks charge the Observation Array too.";
const PAINT_TIP = 'At night, paint a picture for the walls.';
const GOSSIP_TIP = 'Only the dead can read the ghost channel. Gossip away while the living sleep.';
const NIGHT_TIP = 'The dead do not wake at night, but they can still paint, gossip on the ghost channel and change their bet. Tomorrow, while the crew explores, they can haunt.';

function betTip() {
  const who = String(themeInfo().demonName || 'the Parasite').replace(/^The /, 'the ');
  return `Secret bet: who is ${who}? Nobody sees it until the end. You can change it once a day. Bet right = 👻 Psychic award.`;
}

// [div.gtiles, div.gt-say]. A tile is never `disabled`: every tile stays tappable so its sentence can be read.
export function ghostTiles(state, { night = false } = {}) {
  const you = state.you || {};
  const roam = state.phase === 'roam';
  const noms = state.phase === 'nominations';
  const say = el('div', { className: 'gt-say', 'aria-live': 'polite' });
  const tile = ({ id, icon, badge, tip, now, later, off, act }, i) => el('button', {
    className: ['gtile', now && 'now', later && 'later', off && 'off'].filter(Boolean).join(' '),
    dataset: { id }, title: tip, 'aria-label': tip, style: { '--i': i },
    onclick: () => (act ? act() : (say.textContent = tip)),
  }, el('span', { className: 'gt-ico' }, icon), el('span', { className: 'gt-badge' }, badge));

  const bp = you.prediction ? player(you.prediction.id) : null;
  const list = [
    { id: 'vote', icon: '🗳️', badge: you.ghostVote ? '×1' : '×0', off: !you.ghostVote, now: noms && !!you.ghostVote, tip: you.ghostVote ? VOTE_TIP : VOTE_USED },
    { id: 'bet', icon: '🔮', badge: bp ? playerToken(bp, { small: true }) : `${demonGlyph()} ❔`, now: !bp, tip: betTip(), act: () => { hideCard(); openBet(); } },
    { id: 'haunt', icon: '👻', badge: roam ? `×${you.haunts?.left ?? 0}` : '🔦', now: roam, later: !roam, tip: HAUNT_TIP, act: roam ? () => { hideCard(); $('btn-haunt')?.click(); } : null },
    { id: 'tasks', icon: '🔧', badge: roam ? '🔭' : '🔦', now: roam, later: !roam, tip: TASKS_TIP },
    { id: 'paint', icon: '🎨', badge: '🌙', now: state.phase === 'night', later: state.phase !== 'night', tip: PAINT_TIP },
  ];
  if (night) list.push({ id: 'gossip', icon: '💬', badge: '👻', now: true, tip: GOSSIP_TIP });
  return [el('div', { className: 'gtiles' }, list.map(tile)), say];
}

// ---------------------------------------------------------------------------
// The death card
// ---------------------------------------------------------------------------

let card = null;
let showT = 0;
let hideT = 0;
let goneT = 0;
let shownPhase = null;
let diedIn = null; // the phase you died in: if it moves on before the card can show, the card is skipped
let cardKey = '';
const keyOf = (s) => [s.phase, s.you?.ghostVote, s.you?.prediction?.id || '', s.you?.haunts?.left ?? ''].join('|');

// Called on every state. Shows the card a moment after YOU die (on the same update that tells everyone),
// keeps its tiles current, and closes it on any phase change or if you come back to life.
export function renderGhost(state, prev) {
  const you = state.you;
  if (card && !card.hidden) {
    // (a Clown's / Stargazer's last pick needs the screen: the card goes)
    if (state.phase !== shownPhase || you?.alive !== false || you?.wish) hideCard();
    else if (keyOf(state) !== cardKey) {
      // the bet or vote changed while the card is up: swap the tiles without replaying the 👻 rise
      cardKey = keyOf(state);
      const [tiles, say] = ghostTiles(state);
      card.classList.add('settled');
      card.querySelector('.gtiles')?.replaceWith(tiles);
      card.querySelector('.gt-say')?.replaceWith(say);
    }
  }
  // reconnects and fresh loads get no fanfare
  if (!prev || prev.code !== state.code || !you?.id || you.isCaptain || you.isSpectator) return;
  const was = prev.players?.find((p) => p.id === you.id);
  const now = state.players?.find((p) => p.id === you.id);
  if (was?.alive && now && !now.alive) {
    clearTimeout(showT);
    // at dawn and dusk, wait for the title card and the obituary stamps; a death mid-phase comes sooner
    diedIn = state.phase;
    showT = setTimeout(showCard, state.phase !== prev.phase ? 3400 : 1800);
  }
}

// Something more important than the card is on screen: a Clown's / Stargazer's last pick, the dawn story cloud,
// or a note toast from this dawn (a Black Box's one result). The card waits for it to go.
function busy(s) {
  return !!s.you?.wish || $('story')?.hidden === false || !!document.querySelector('.toasts .note-toast');
}

function showCard(tries = 0) {
  const s = store.state;
  const you = s?.you;
  if (!s || !you || you.alive !== false || you.isCaptain || you.isSpectator || ['lobby', 'ended'].includes(s.phase)) return; // the game-end reveal takes over
  if (s.phase !== diedIn) return; // the phase moved on while it waited: the night / ghost tiles take over
  if (busy(s) && tries < 40) {
    showT = setTimeout(() => showCard(tries + 1), 600);
    return;
  }
  sfx('ghost');
  buzz([80, 40, 160]);
  card ||= document.body.appendChild(el('div', { id: 'ghost-card', className: 'ghost-card card', role: 'dialog', 'aria-label': 'You are a ghost', hidden: true }));
  clear(card,
    el('div', { className: 'gc-ghost', 'aria-hidden': 'true' }, '👻'),
    el('div', { className: 'gc-title' }, 'You are a ghost'),
    ...ghostTiles(s),
    el('button', { className: 'primary gc-ok', title: 'Got it', 'aria-label': 'Got it', onclick: hideCard }, '👍'));
  shownPhase = s.phase;
  cardKey = keyOf(s);
  clearTimeout(goneT);
  card.hidden = false;
  card.classList.remove('out', 'settled', 'on');
  void card.offsetWidth; // restart the rise
  card.classList.add('on');
  clearTimeout(hideT);
  hideT = setTimeout(hideCard, 12000);
}

export function hideCard() {
  clearTimeout(showT);
  clearTimeout(hideT);
  if (!card || card.hidden || card.classList.contains('out')) return;
  card.classList.add('out');
  goneT = setTimeout(() => {
    card.hidden = true;
    card.classList.remove('on', 'out', 'settled');
  }, 400);
}

// ---------------------------------------------------------------------------
// The night card for ghosts (night.js calls this instead of the old paragraph)
// ---------------------------------------------------------------------------

export function ghostNight(box, state) {
  const you = state.you;
  const key = `${state.night}|${you.ghostVote}|${you.prediction?.id || ''}`;
  // renderNight runs on every state broadcast: rebuild only when something shown changed, so the glow
  // does not restart and an open sentence stays open
  if (box.firstChild?.dataset?.key === key) return;
  const [tiles, say] = ghostTiles(state, { night: true });
  clear(box, el('div', { className: 'ghost-night', dataset: { key } },
    el('div', { className: 'gn-head', title: NIGHT_TIP, 'aria-label': NIGHT_TIP, tabindex: '0', onclick: () => (say.textContent = NIGHT_TIP) },
      el('span', { className: 'gc-ghost' }, '👻')),
    tiles, say));
}
