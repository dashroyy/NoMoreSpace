// Party-game touches that keep a group of friends playing together:
// emoji reactions, speaking rings, ghosts' bets and pranks, the dawn recap,
// a 10-second warning, away-from-keyboard detection, a "what now?" line,
// the ship's name, and the rematch warm-up.
import { $, el, clear, problem, toast, replay } from '../util.js';
import { socket, store, send, player, role, serverNow, themeInfo, demonGlyph, demonWho } from '../store.js';
import { sfx } from '../audio.js';
import { speakingIds } from '../voice.js';
import { openModal, closeModal } from './rolecard.js';
import { titleCard } from './hud.js';
import { ROOMS } from '../world/layout.js';
import { rememberBio } from './extras.js';
import { recapBeats } from './glyphs.js';
import { playerToken } from './tokens.js';
import { betChange, sayChips } from './lastchance.js';

const REACT_PHASES = ['dawn', 'meeting', 'nominations', 'lastwords', 'dusk'];
const DAY_PHASES = ['roam', 'meeting', 'nominations'];
const NEXT_PART = { roam: 'the emergency meeting', meeting: 'nominations', nominations: 'dusk' };
// what the 10-second countdown leads to, as a picture under the number
const NEXT_ICON = { roam: '🚨', meeting: '☝️', nominations: '🌇' };
const HAUNT_LABELS = { flicker: ['💡', 'Flicker the lights'], crate: ['📦', 'Drop a crate'], cackle: ['🎃', 'Make a pumpkin cackle'] };
const ACTIVE_EVERY_MS = 15_000;

let world = null;

export function initParty(w) {
  world = w;

  // ---------- emoji reactions ----------
  clear($('reactions'), ...store.data.reactions.map((emoji) =>
    el('button', { className: 'react-btn', title: 'React', onclick: () => socket.emit('react', { emoji }, () => {}) }, emoji),
  ));
  socket.on('react', ({ id, emoji }) => {
    world.fx.reaction(id, emoji);
    floatFromSeat(id, emoji);
    if (id !== store.me) sfx('react');
  });

  // ---------- ghosts ----------
  $('btn-haunt').addEventListener('click', () => {
    $('haunt-menu').hidden = !$('haunt-menu').hidden;
    renderHauntMenu();
  });
  $('btn-predict').addEventListener('click', openBet);
  socket.on('haunt', ({ kind, room }) => {
    world.fx.haunt(kind, room);
    const here = world.room === room;
    if (kind === 'cackle' && here) sfx('cackle');
    if (kind === 'crate' && here) sfx('thud');
    if (kind === 'flicker' && here) sfx('zap');
    const you = store.state?.you;
    if (here && you && you.alive !== false && !you.isCaptain) {
      toast({ flicker: '💡 The lights in here flicker… something is not alone.', crate: '📦 A crate crashes down out of nowhere!', cackle: '🎃 A pumpkin in here just… cackled.' }[kind], 'evil', 5000);
    }
  });

  // ---------- away from keyboard: tell the server we're still here ----------
  let lastSent = 0;
  const active = () => {
    const now = Date.now();
    const away = store.state?.you?.afk;
    if (away ? now - lastSent < 800 : now - lastSent < ACTIVE_EVERY_MS) return;
    lastSent = now;
    socket.emit('active', {}, () => {});
  };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, active, { passive: true });

  // ---------- lobby: bio and ship name ----------
  $('lobby-bio').addEventListener('change', (e) => send('bio', { text: e.target.value }).then(() => {
    sfx('pop');
    rememberBio(e.target.value);
  }).catch((er) => problem(er.message)));

  // speaking rings and the countdown run on their own little clocks
  setInterval(updateSpeaking, 120);
  setInterval(updateCountdown, 200);
}

// ---------------------------------------------------------------------------
// Called on every state update
// ---------------------------------------------------------------------------

export function renderParty(state, prev) {
  const you = state.you || {};
  const ghost = !!you.id && !you.isCaptain && you.alive === false;
  const live = state.phase !== 'lobby' && state.phase !== 'ended';

  // the ship's name everywhere
  $('hud-ship').textContent = state.shipName || '';
  $('lobby-ship').textContent = state.shipName || '';
  $('lobby-round').textContent = state.round > 1 ? `Round ${state.round}` : '';

  // reactions during the big moments
  $('reactions').hidden = !(you.id && REACT_PHASES.includes(state.phase));

  // ghost tools
  $('btn-predict').hidden = !(ghost && live);
  // (the button's own <span> is the 🔮: the label is the script's demon and your pick, or ❔)
  $('btn-predict').querySelector('b').textContent = you.prediction ? `${demonGlyph()} ${player(you.prediction.id)?.name || '?'}` : `${demonGlyph()} ❔`;
  $('btn-predict').title = `Bet on ${demonWho()}`;
  const haunting = ghost && state.phase === 'roam';
  $('btn-haunt').hidden = !haunting;
  if (haunting) $('btn-haunt').querySelector('b').textContent = `Haunt (${you.haunts?.left ?? 0})`;
  if (!haunting) $('haunt-menu').hidden = true;
  else if (!$('haunt-menu').hidden) renderHauntMenu();
  renderNightGhost(state, ghost);

  // the "what do I do now?" line under the timer
  $('hud-todo').textContent = todo(state);

  // lobby bio box (don't overwrite while typing)
  const me = state.players.find((p) => p.id === you.id);
  if (me && document.activeElement !== $('lobby-bio')) $('lobby-bio').value = me.bio || '';
  $('lobby-bio-name').textContent = me?.name || 'You';
  renderShipNameEditor(state);
  renderSeasonBox(state);

  if (!prev || prev.code !== state.code) return;
  // previously on No More Space…
  // (short landscape phones wait for roam, when the dawn story cloud has gone, and show it for 12 s)
  const waitForRoam = matchMedia(WAIT_MQ).matches;
  if (state.phase === 'dawn' && prev.phase !== 'dawn' && !waitForRoam) showRecap(state, 20000);
  if (state.phase === 'roam' && prev.phase === 'dawn' && waitForRoam) showRecap(state, 12000);
  // a rematch: the crew warms up with a dance
  if (state.phase === 'lobby' && state.rematchAt && state.rematchAt !== prev.rematchAt) warmUp(state);
}

// ---------------------------------------------------------------------------
// Reactions
// ---------------------------------------------------------------------------

function floatFromSeat(id, emoji) {
  const seat = document.querySelector(`#ring .seat[data-id="${id}"]`);
  const box = seat && seat.getBoundingClientRect().width ? seat.getBoundingClientRect() : $('reactions').getBoundingClientRect();
  if (!box.width) return;
  const f = el('span', { className: 'react-float' }, emoji);
  f.style.left = `${box.left + box.width / 2 + (Math.random() - 0.5) * 24}px`;
  f.style.top = `${box.top}px`;
  document.body.append(f);
  setTimeout(() => f.remove(), 1700);
}

// ---------------------------------------------------------------------------
// Speaking rings
// ---------------------------------------------------------------------------

function updateSpeaking() {
  if (!world) return;
  const ids = speakingIds();
  world.fx.setSpeaking(ids);
  for (const seat of document.querySelectorAll('#ring .seat')) seat.classList.toggle('speaking', ids.has(seat.dataset.id));
}

// ---------------------------------------------------------------------------
// Ghosts: bets and haunting
// ---------------------------------------------------------------------------

// Also opened by the 🔮 ghost tile (ghost.js).
// Pictures: "🔮 🦑 Parasite?", three tap-to-read chips for the rules, and the players as tokens.
// Only public script data (demonGlyph / demonWho are the script's namesake demon) and the ghost's own bet.
export function openBet() {
  const state = store.state;
  const you = state?.you;
  if (!you) return;
  const current = you.prediction;
  const changedToday = current?.changedDay === state.day;
  const who = demonWho();
  const bc = betChange(current, state.day);
  const pick = (p) => send('predict', { target: p.id })
    .then(() => {
      sfx('blip');
      toast(`🔮🔒 ${p.name} = ${demonGlyph()} ${who}?`, 'evil', 5000);
      closeModal();
    })
    .catch((e) => problem(e.message));
  openModal(el('div', { className: 'bet-picker' },
    el('h2', { className: 'bet-head', title: `Secret bet: who is the ${who}?` }, `🔮 ${demonGlyph()} ${who}?`),
    ...sayChips(el, [
      { text: '🔒 Secret', tip: 'Only the dead can bet, and nobody sees your bet until the end.' },
      { text: '🏆 👻 Psychic', tip: `The first ghost to bet on the real ${who} (and keep the bet) wins the 👻 Psychic award.` },
      { text: `🔄 ${bc.label}`, tip: bc.tip, className: bc.used ? 'used' : '' },
    ]),
    el('div', { className: 'pick-list' }, ...state.players.filter((p) => p.id !== you.id).map((p) =>
      el('button', {
        type: 'button', className: `pick ${current?.id === p.id ? 'chosen' : ''} ${p.alive ? '' : 'dead'}`, disabled: changedToday && current?.id !== p.id,
        title: p.alive ? p.name : `${p.name} (dead)`, onclick: () => pick(p),
      }, playerToken(p, { badge: current?.id === p.id ? '🔮' : (p.alive ? null : '👻') })),
    )),
  ));
}

function renderHauntMenu() {
  const state = store.state;
  const left = state?.you?.haunts?.left ?? 0;
  const roomName = ROOMS.find((r) => r.id === world.room)?.name;
  clear($('haunt-menu'),
    el('div', { className: 'hint' }, roomName ? `👻 Haunting ${roomName} · ${left} left today` : '👻 Float into a room to haunt it.'),
    ...store.data.haunts.map((kind) => el('button', {
      className: 'small', disabled: !roomName || left <= 0,
      onclick: () => send('haunt', { kind }).then(() => ($('haunt-menu').hidden = true)).catch((e) => problem(e.message)),
    }, `${HAUNT_LABELS[kind][0]} ${HAUNT_LABELS[kind][1]}`)),
  );
}

// At night the dead get their own gossip channel (their bet is a 🔮 tile on the night card, ghost.js).
function renderNightGhost(state, ghost) {
  $('night-ghost').hidden = !(ghost && state.phase === 'night');
}

// ---------------------------------------------------------------------------
// "Previously on No More Space…": a strip of picture beats at dawn
// ---------------------------------------------------------------------------

// Short landscape phones: the dawn story cloud fills the screen, so the recap waits for roam (the cloud is gone).
// The same media query as the report.css short-landscape blocks.
const WAIT_MQ = '(orientation: landscape) and (max-height: 500px)';
const SURVIVE_SAY = { net: 'a safety net caught them', jam: 'the hatch jammed', rigged: 'the hatch had been rigged', 'leech-hold': 'they crawled back in through the vent' };

// The sentence behind each beat (its tooltip, and the line a tap opens): today's wording.
function recapSay(b, state) {
  const name = (id) => player(id)?.name || '?';
  const verb = themeInfo(state.script).banishedVerb;
  const votes = (n) => `${n} vote${n === 1 ? '' : 's'}`;
  switch (b.k) {
    case 'airlock': return `🚪 ${name(b.ids[0])} was ${verb} (${votes(b.votes)}).${b.unmask ? (b.unmask === 'traitor' ? ' They were a TRAITOR!' : ' They were FAITHFUL.') : ''}`;
    case 'sentinel': return `⚡ ${name(b.ids[0])} was fried by the Sentinel.`;
    case 'noexec': return `🤷 Nobody was ${verb}.`;
    case 'survive': return `${b.badge} ${name(b.ids[0])} was ${verb} (${votes(b.votes)}), but ${SURVIVE_SAY[b.cause]}: still alive!`;
    case 'shot': return `🔫 ${name(b.ids[0])} shot at ${name(b.ids[1])}${b.hit ? ' and hit!' : '. Nothing happened.'}`;
    case 'death':
      if (b.cause === 'poison') return `☠️ ${name(b.ids[0])} dropped dead: POISONED!`;
      if (b.cause === 'leech') return `🩸 ${name(b.ids[0])} the Leech shrivelled up with its host.`;
      return `🌠 The Stargazer pointed at ${name(b.ids[0])}, and ${name(b.ids[0])} died.`;
    case 'claims': return b.claims.map((c) => `📣 ${name(c.id)} claimed ${role(c.role)?.name || c.role}.`).join(' ');
    default: return '';
  }
}

function beatBody(b) {
  const tok = (id, badge = null) => playerToken(player(id), { badge });
  const ico = (t) => el('span', { className: 'rcp-ico' }, t);
  const n = (v) => el('span', { className: 'rcp-n' }, `✋${v}`);
  switch (b.k) {
    case 'airlock': return [ico(b.icon), tok(b.ids[0], b.unmask ? (b.unmask === 'traitor' ? '🗡️' : '🛡️') : null), n(b.votes)];
    case 'noexec': return [ico(b.icon), ico(b.badge)];
    case 'survive': return [ico(b.icon), tok(b.ids[0], b.badge), n(b.votes)];
    case 'shot': return [tok(b.ids[0]), ico(b.icon), tok(b.ids[1], b.badge)];
    case 'claims': return [ico(b.icon), ...b.claims.flatMap((c) => [playerToken(player(c.id), { small: true }), el('span', { className: 'rcp-role' }, role(c.role)?.icon || '❓')])];
    default: return [ico(b.icon), tok(b.ids[0], b.badge)]; // sentinel, death
  }
}

let recapHide = 0, recapGone = 0;
function armHide(ms) {
  const card = $('recap');
  clearTimeout(recapHide);
  clearTimeout(recapGone);
  recapHide = setTimeout(() => card.classList.add('out'), ms);
  recapGone = setTimeout(() => {
    card.hidden = true;
    document.body.classList.remove('recap-on');
  }, ms + 700);
}
function openRecap(ms) {
  const card = $('recap');
  card.hidden = false;
  card.classList.remove('out');
  replay(card, 'rcp-show');
  document.body.classList.add('recap-on');
  measureRecap();
  armHide(ms);
}
// phones: the dawn cloud moves down below the recap's real bottom (it grows when a tap opens a sentence)
function measureRecap() {
  const r = $('recap').getBoundingClientRect();
  if (r.height) document.body.style.setProperty('--recap-bottom', `${Math.round(r.bottom)}px`);
}

function showRecap(state, ms) {
  if (state.day < 2) return;
  // skip a beat whose player has gone (a '?' token says nothing)
  const beats = recapBeats(state.dayLog, state.day)
    .map((b) => (b.k === 'claims' ? { ...b, claims: b.claims.filter((c) => player(c.id)) } : b))
    .filter((b) => (b.k === 'claims' ? b.claims.length : b.ids.every((id) => player(id))));
  if (!beats.length) return;
  const card = $('recap');
  const say = el('div', { className: 'rcp-say', hidden: true });
  const strip = el('div', { className: 'rcp-strip' }, ...beats.map((b, i) => {
    const text = recapSay(b, state);
    const btn = el('button', { type: 'button', className: `rcp-beat rcp-${b.k}`, title: text, 'aria-label': text, style: { '--i': i } }, ...beatBody(b));
    // tap to read: the sentence opens under the strip and the card stays up 10 s more
    btn.addEventListener('click', () => {
      const open = !btn.classList.contains('on');
      for (const o of strip.children) o.classList.toggle('on', open && o === btn);
      say.hidden = !open;
      say.textContent = open ? text : '';
      measureRecap();
      card.classList.remove('out');
      armHide(10000);
    });
    return btn;
  }));
  clear(card, el('div', { className: 'recap-title', title: 'Previously on No More Space…', 'aria-label': 'Previously on No More Space…' }, '📼'), strip, say);
  openRecap(ms);
}

// ---------------------------------------------------------------------------
// The 10-second warning
// ---------------------------------------------------------------------------

let warned = null;
let lastSecond = null;
function updateCountdown() {
  const state = store.state;
  const box = $('countdown');
  const timed = state && state.autoAdvance && DAY_PHASES.includes(state.phase) && !state.nomination && !state.paused && state.phaseEndsAt;
  const left = timed ? state.phaseEndsAt - serverNow() : Infinity;
  if (!(left <= 10_000 && left > 0)) {
    box.hidden = true;
    return;
  }
  const secs = Math.ceil(left / 1000);
  if (warned !== state.phaseEndsAt) {
    warned = state.phaseEndsAt;
    sfx('warn'); // (no toast: the big number itself, and the icon of what comes next, are the warning)
  }
  if (secs !== lastSecond) {
    lastSecond = secs;
    if (secs <= 5) sfx('count');
    box.classList.remove('pop');
    void box.offsetWidth;
    box.classList.add('pop');
  }
  box.hidden = false;
  box.title = `10 seconds until ${NEXT_PART[state.phase]}`;
  box.classList.toggle('hot', secs <= 5);
  clear(box, el('span', { className: 'cd-num' }, secs), NEXT_ICON[state.phase] ? el('span', { className: 'cd-next' }, NEXT_ICON[state.phase]) : null);
}

// ---------------------------------------------------------------------------
// "What do I do now?"
// ---------------------------------------------------------------------------


function todo(state) {
  // (two or three words: the role card and the wiki hold the details)
  const you = state.you || {};
  if (!you.id || state.phase === 'lobby' || state.phase === 'ended') return '';
  if (you.isCaptain) return '👨‍✈️ Run the show';
  if (you.isSpectator) return '👀 Watching';
  const r = role(you.role);
  if (you.alive === false) {
    if (state.phase === 'night') return '👻 Gossip & bet';
    if (state.phase === 'roam') return `👻 Haunt (${you.haunts?.left ?? 0} left)`;
    return you.ghostVote ? '👻 1 ghost vote left' : '👻 Watch & bet';
  }
  switch (state.phase) {
    case 'night':
      return you.prompt && !you.prompt.done ? '🌙 Pick your target' : '🌙 Sleep, or paint';
    case 'dawn':
      return '☀️ Who died?';
    case 'roam':
      return `${r ? `${r.icon} ` : ''}Explore & do tasks`;
    case 'meeting':
      return '🗣️ Share your claim (C)';
    case 'nominations':
      if (state.nomination) return state.nomination.stage === 'count' ? '🕐 Counting votes' : '🗳️ Vote: Y / N';
      return player(you.id)?.nominatedSomeone ? '⏭️ Ready?' : '☝️ Nominate, or Ready';
    case 'lastwords':
      return state.lastWords?.id === you.id ? '🎤 Your last words!' : '🎤 Last words';
    case 'dusk':
      return '🌇 Night is coming';
    default:
      return '';
  }
}

// ---------------------------------------------------------------------------
// Lobby: ship name, season scores, rematch warm-up
// ---------------------------------------------------------------------------

function renderShipNameEditor(state) {
  const box = $('lobby-shipname');
  const ctl = state.you?.isController;
  box.hidden = !ctl || state.phase !== 'lobby';
  if (box.hidden || document.activeElement === $('shipname-input')) return;
  if (!box.firstChild) {
    box.append(
      el('label', {}, 'Ship name',
        el('div', { className: 'row' },
          el('input', { id: 'shipname-input', maxLength: 28, placeholder: 'The Wobbly Goose', onchange: (e) => send('ship-name', { name: e.target.value }).catch((er) => problem(er.message)) }),
          el('button', { className: 'small', title: 'Random name', onclick: () => send('ship-name', { name: '' }).catch((er) => problem(er.message)) }, '🎲'),
        ),
      ),
    );
  }
  $('shipname-input').value = state.shipName || '';
}

function renderSeasonBox(state) {
  const box = $('lobby-season');
  box.hidden = !(state.season && state.phase === 'lobby');
  if (!box.hidden) clear(box, seasonTable(state.season));
}

// The evening's running scores (also shown on the end screen).
export function seasonTable(season) {
  if (!season) return null;
  return el('div', { className: 'season' },
    el('h3', {}, `🏆 Tonight's season · ${season.games} game${season.games === 1 ? '' : 's'}`),
    el('table', { className: 'season-table' },
      el('tr', {}, el('th', {}, ''), el('th', {}, 'Crew'), el('th', { title: 'Points: 3 per win, 1 per award' }, 'Pts'), el('th', { title: 'Wins' }, '🏆'), el('th', { title: 'Times eaten by the Parasite' }, '🦑'), el('th', { title: 'Times airlocked' }, '🚪'), el('th', { title: 'Best Liar awards' }, '🎭')),
      ...season.rows.map((r, i) => el('tr', {},
        el('td', {}, ['🥇', '🥈', '🥉'][i] || `${i + 1}`),
        el('td', {}, r.name),
        el('td', {}, el('b', {}, r.points)),
        el('td', {}, r.wins),
        el('td', {}, r.eaten),
        el('td', {}, r.airlocked),
        el('td', {}, r.liar),
      )),
    ),
  );
}

function warmUp(state) {
  titleCard(`🔁 ROUND ${state.round}`, '', { accent: '#ffd27a', ms: 2600 }); // (the 'Round n!' log line is not toasted)
  sfx('fanfare');
  state.players.forEach((p, i) => setTimeout(() => world.emote(p.id, i % 3 === 0 ? 'confetti' : 'dance'), 200 + i * 120));
}
