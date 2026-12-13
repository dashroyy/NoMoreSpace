// Talking to each other, online:
//   💬 Whisper requests: ask someone for a private chat; if they accept, you
//      are both beamed into an empty room.
//   📣 Claims: tell the table which role you are (truthfully or not). Claims
//      show by each seat on the bridge table.
//   📜 Day log: everything the table has seen happen, searchable.
import { $, el, clear, problem, toast } from '../util.js';
import { store, send, socket, player, isCaptain, role, scriptRoleIds, themeInfo } from '../store.js';
import { sfx } from '../audio.js';
import { ROOMS } from '../world/layout.js';
import { systemLine } from './chat.js';

let world = null;
let inviteTimer = null;

export function initSocial(w) {
  world = w;
  socket.on('whisper-invite', ({ from, name }) => showInvite(from, name));
  socket.on('whisper-reply', ({ name }) => toast(`💬 ${name} can't talk right now.`, 'info', 5000));
  socket.on('whisper-go', ({ room, name }) => {
    const why = world.teleport(room, { force: true });
    if (why) return problem(why);
    sfx('whoosh');
    const where = ROOMS.find((r) => r.id === room)?.name || 'a quiet room';
    systemLine(`💬 Beamed to ${where} for a private chat with ${name}.`);
    toast(`💬 Private chat with ${name} in ${where}. Press K to lock the door.`, 'info', 6000);
  });
  $('btn-claim').addEventListener('click', () => toggleClaim());
  initClaimKeys();
}

// ---------------------------------------------------------------------------
// Whisper requests
// ---------------------------------------------------------------------------

export function askToWhisper(id) {
  send('whisper-ask', { target: id })
    .then(() => {
      sfx('blip');
      toast(`💬 Asked ${player(id)?.name} for a private chat…`, 'info', 4000);
    })
    .catch((e) => problem(e.message));
}

function showInvite(from, name) {
  const card = $('whisper-card');
  sfx('chime');
  const answer = (yes) => {
    card.hidden = true;
    clearTimeout(inviteTimer);
    send('whisper-answer', { from, yes }).catch((e) => problem(e.message));
  };
  clear(card,
    el('div', {}, '💬 ', el('b', {}, name), ' wants a private chat.'),
    el('div', { className: 'row' },
      el('button', { className: 'primary small', onclick: () => answer(true) }, '✔ Beam us somewhere quiet'),
      el('button', { className: 'small ghost', onclick: () => answer(false) }, 'Not now'),
    ),
  );
  card.hidden = false;
  clearTimeout(inviteTimer);
  inviteTimer = setTimeout(() => (card.hidden = true), 25_000);
}

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------

export function canClaim(state = store.state) {
  return !!state && !isCaptain() && !!state.you?.id && !['lobby', 'ended'].includes(state.phase);
}

// The claim picker is a picture grid: one tile per role, its border in the CLAIMED role's team colour (claims
// are public, true or not, so the colour says nothing about the claimant). Tap a tile to pick it and see its ability
// in the peek strip; hover or focus peeks without picking. ✏️ opens the optional note. It draws only public
// data (the script's roles, the type colours, your own public claim): never your real role or suggested lies, so an
// evil player's picker looks, sounds and times exactly like a good player's.
const CLAIM_TYPES = ['crew', 'drifter', 'saboteur', 'parasite'];
const LIES_TEXT = 'Tell everyone which role you are. It shows by your seat and in the day log. You can lie!';
let pickedRole = null, draftText = null, peekRole = null, noteOpen = false;

function toggleClaim(open = $('claim-menu').hidden) {
  const menu = $('claim-menu');
  menu.hidden = !open || !canClaim();
  if (!menu.hidden) {
    pickedRole = store.state.claims?.[store.state.you.id]?.role ?? null;
    draftText = null;
    peekRole = pickedRole;
    noteOpen = false;
    renderClaimMenu();
    // focus a tile so the keyboard works straight after C (a button, so no phone keyboard pops up)
    (menu.querySelector('.claim-tile.on') || menu.querySelector('.claim-tile'))?.focus();
    peekRole = pickedRole; // (that focus peeked the first tile; open on your own claim, or 👆)
    drawPeek();
  }
}

const sendLabel = () => (pickedRole ? `📣 ${store.data.roles[pickedRole].icon} ${store.data.roles[pickedRole].name}` : '📣 💬');
const sendTitle = () => (pickedRole ? `Claim ${store.data.roles[pickedRole].name}` : 'Post note');

// Built once per open; picking updates the tiles in place so keyboard focus stays put.
function renderClaimMenu() {
  const menu = $('claim-menu');
  const roles = store.data.roles, T = store.data.types;
  const mine = store.state.claims?.[store.state.you.id];
  if (draftText == null) draftText = mine?.text || '';
  if (draftText) noteOpen = true;
  const text = el('input', { maxLength: 60, value: draftText, hidden: !noteOpen, 'aria-label': 'Note (optional)', placeholder: '✏️ e.g. "I learned Bea is the Medic"' });
  text.addEventListener('input', () => (draftText = text.value));
  text.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    postClaim(pickedRole, text.value);
  });
  const noteBtn = el('button', { type: 'button', className: `claim-note-btn${draftText ? ' has' : ''}`, title: 'Add a note (optional)', 'aria-expanded': String(noteOpen), onclick: () => toggleNote() }, '✏️');
  const tile = (id) => {
    const r = roles[id];
    return el('button', { type: 'button', className: `claim-tile${pickedRole === id ? ' on' : ''}`, dataset: { role: id }, 'aria-pressed': String(pickedRole === id), title: `${r.name}: ${r.ability}`, style: { '--tc': T[r.type]?.color } },
      el('span', { className: 'ico' }, r.icon), el('b', {}, r.name));
  };
  clear(menu,
    el('div', { className: 'rooms-head' },
      el('b', { className: 'claim-title', title: 'Claim a role' }, '📣'),
      el('span', { className: 'claim-lies', tabIndex: 0, role: 'button', title: LIES_TEXT, onclick: () => drawPeek(LIES_TEXT) }, '🤥 Lies OK'),
      el('button', { type: 'button', className: 'small ghost', title: 'Close', onclick: () => toggleClaim(false) }, '✕')),
    ...CLAIM_TYPES.map((type) => {
      const ids = scriptRoleIds(type);
      return ids.length ? el('div', { className: 'claim-grid', role: 'group', 'aria-label': T[type]?.name || type, style: { '--tc': T[type]?.color } }, ...ids.map(tile)) : null;
    }),
    el('div', { className: 'claim-bar' },
      el('div', { className: 'claim-peek', 'aria-live': 'polite' }),
      el('div', { className: 'claim-post' },
        noteBtn,
        el('button', { type: 'button', className: 'primary claim-send', title: sendTitle(), onclick: () => postClaim(pickedRole, text.value) }, sendLabel()),
        mine ? el('button', { type: 'button', className: 'ghost claim-back', title: 'Take back your claim', onclick: () => postClaim(null, '') }, '↩️') : null,
        text)),
  );
  drawPeek();
}

function toggleNote() {
  const menu = $('claim-menu');
  noteOpen = !noteOpen;
  const input = menu.querySelector('.claim-post input');
  input.hidden = !noteOpen;
  menu.querySelector('.claim-note-btn').setAttribute('aria-expanded', String(noteOpen));
  if (noteOpen) input.focus();
}

// Pick (or un-pick) a tile in place: no re-render, the same blip for every player and every role.
function setPick(id) {
  const menu = $('claim-menu');
  pickedRole = pickedRole === id ? null : id;
  peekRole = pickedRole;
  for (const t of menu.querySelectorAll('.claim-tile')) {
    const on = t.dataset.role === pickedRole;
    t.classList.toggle('on', on);
    t.setAttribute('aria-pressed', String(on));
  }
  const sendBtn = menu.querySelector('.claim-send');
  sendBtn.textContent = sendLabel();
  sendBtn.title = sendTitle();
  drawPeek();
  sfx('blip');
}

// The peek strip: the peeked role's icon, name and ability (or 👆, or the 🤥 sentence).
function drawPeek(text) {
  const box = $('claim-menu').querySelector('.claim-peek');
  if (!box) return;
  const r = peekRole ? store.data.roles[peekRole] : null;
  if (text) clear(box, el('span', { className: 'ico' }, '🤥'), el('div', {}, el('span', {}, text)));
  else if (r) clear(box, el('span', { className: 'ico' }, r.icon), el('div', {}, el('b', {}, r.name), el('span', {}, r.ability)));
  else clear(box, el('span', { className: 'ico', title: 'Tap a role to pick it and read what it does.' }, '👆'));
}

// Delegated once on the menu. Tab / Enter / Space stop here (native focus and clicks still happen) so the HUD's
// Tab = big map, Space = hand and the chat's Enter grab never see them; arrows stop so the avatar does not walk.
function initClaimKeys() {
  const menu = $('claim-menu');
  const tileOf = (e) => e.target.closest?.('.claim-tile');
  menu.addEventListener('click', (e) => {
    const t = tileOf(e);
    if (t) setPick(t.dataset.role);
  });
  const peekTile = (t) => {
    peekRole = t.dataset.role;
    drawPeek();
  };
  const unpeek = () => {
    peekRole = pickedRole;
    drawPeek();
  };
  menu.addEventListener('pointerover', (e) => {
    const t = tileOf(e);
    if (t && e.pointerType === 'mouse') peekTile(t);
  });
  menu.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') unpeek();
  });
  menu.addEventListener('focusin', (e) => {
    const t = tileOf(e);
    if (t) peekTile(t);
  });
  menu.addEventListener('focusout', (e) => {
    if (tileOf(e) && !e.relatedTarget?.closest?.('.claim-tile')) unpeek();
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      toggleClaim(false);
      $('btn-claim').focus();
      e.stopPropagation();
      return;
    }
    if (e.target.closest('input, textarea, select')) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.claim-lies')) {
      e.preventDefault();
      drawPeek(LIES_TEXT);
    }
    if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') e.stopPropagation();
    else if (e.key.startsWith('Arrow') && tileOf(e)) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
}

function postClaim(roleId, text) {
  send('claim', { role: roleId, text })
    .then(() => {
      sfx('click');
      draftText = null;
      noteOpen = false;
      $('claim-menu').hidden = true;
      toast(roleId ? `📣 You now claim to be the ${store.data.roles[roleId].name}.` : '📣 Claim updated.', 'info', 3000);
    })
    .catch((e) => problem(e.message));
}

export function updateClaimButton(state) {
  $('btn-claim').hidden = !canClaim(state);
  if (!canClaim(state)) $('claim-menu').hidden = true;
}

// The little tag shown under a seat on the bridge table.
export function claimTag(state, id) {
  const c = state.claims?.[id];
  if (!c) return null;
  const r = c.role ? role(c.role) : null;
  return el('span', { className: 'claim-tag', title: `Claims: ${r ? r.name : '—'}${c.text ? ` · "${c.text}"` : ''}` }, r ? r.icon : '💬');
}

// ---------------------------------------------------------------------------
// Day log
// ---------------------------------------------------------------------------

let logSearch = '';

function describe(e) {
  const name = (id) => player(id)?.name || '?';
  switch (e.k) {
    case 'vote': {
      const res = { block: '☠️ on the block', tie: '⚖️ tie', safe: '🛟 safe' }[e.result];
      return `☝️ ${name(e.a)} nominated ${name(e.t)}: ${e.votes}/${e.threshold} votes, ${res}. YES: ${e.voters.length ? e.voters.map(name).join(', ') : 'nobody'}`;
    }
    case 'airlock': return e.unmask ? `🗡️ ${name(e.id)} was banished (${e.votes} votes), and unmasked: ${e.unmask === 'traitor' ? 'a TRAITOR!' : 'FAITHFUL.'}` : `🚪 ${name(e.id)} was ${themeInfo().banishedVerb} (${e.votes} votes).`;
    case 'sentinel': return `⚡ ${name(e.id)} nominated the Sentinel and was fried!`;
    case 'noexec': return `🌇 Nobody was ${themeInfo().banishedVerb}.`;
    case 'shot': return `🔫 ${name(e.a)} fired at ${name(e.t)}${e.hit ? ` and vaporised them!` : '… nothing happened.'}`;
    case 'dawn': return e.deaths.length ? `💀 At dawn: ${e.deaths.map(name).join(' and ')} did not wake up.` : '🌅 Everyone survived the night.';
    case 'clue': return `🔭 A clue drifted past the Observation Deck: "${e.caption}"`;
    case 'claim': return `📣 ${name(e.id)} claims to be the ${role(e.role)?.name || '?'} ${role(e.role)?.icon || ''}`;
    case 'hex': return `💥 ${name(e.id)} nominated and was HEXED: there is a Hexer aboard!`;
    case 'net': return `🤸 ${name(e.id)} was airlocked, but a safety net caught them: they are the Acrobat!`;
    case 'jam': return `🤝 ${name(e.id)} was airlocked, but the hatch jammed: they are good, and a Peacekeeper is aboard!`;
    case 'mastermind': return '🧠 The Parasite was airlocked, but the game goes on: a Mastermind is aboard. One more day, and the crew must airlock a Saboteur.';
    case 'pie': return `🥧 ${name(e.a)} the Clown threw a pie at ${name(e.t)}${e.evil ? ' (an infiltrator: the crew loses!)' : ' (a good player)'}.`;
    case 'revive': return `✨ ${name(e.id)} came back from the dead!`;
    case 'star': return `🌠 ${name(e.a)} the Stargazer pointed at ${name(e.t)}${e.good ? `, and ${name(e.t)} died.` : ': nothing happened.'}`;
    case 'rigged': return `🔧 ${name(e.id)} was airlocked, but the hatch had been rigged: still alive!`;
    case 'fool': return `🃏 ${name(e.id)} was the Court Fool. The Traitors murder twice tonight!`;
    case 'jackpot': return `🎰 The Jackpot's wheel: ${e.dying.length ? e.dying.map(name).join(' and ') + ' died' : 'nobody died'}.`;
    case 'poison': return `☠️ ${name(e.id)} dropped dead at dinner: POISONED!`;
    case 'leech': return `🩸 ${name(e.host)} died, and ${name(e.id)} the Leech shrivelled up with them!`;
    case 'leech-hold': return `🩸 ${name(e.id)} was airlocked, and crawled back in through the vent!`;
    case 'spores': return `🍄 As ${name(e.id)} went out of the airlock, a cloud of spores puffed out: ${name(e.t)} breathed it in!`;
    default: return null;
  }
}

export function logTab(state, rerender) {
  const q = logSearch.trim().toLowerCase();
  const entries = (state.dayLog || []).map((e) => ({ e, text: describe(e) })).filter((x) => x.text && (!q || x.text.toLowerCase().includes(q)));
  const input = el('input', { type: 'search', placeholder: 'Search the log (a name, "airlock", "claims"…)', value: logSearch });
  input.addEventListener('input', () => {
    logSearch = input.value;
    rerender();
    const again = document.querySelector('#modal-body input[type=search]');
    again?.focus();
    again?.setSelectionRange(again.value.length, again.value.length);
  });
  const byDay = new Map();
  for (const x of entries) {
    const key = x.e.k === 'dawn' ? x.e.day : x.e.day || 0;
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(x.text);
  }
  return el('div', { className: 'daylog' },
    el('p', { className: 'hint' }, 'Everything the whole table has seen: nominations and who voted, deaths, clues and claims.'),
    input,
    entries.length
      ? el('div', {}, ...[...byDay.entries()].map(([day, lines]) => el('div', {},
        el('h3', {}, day ? `Day ${day}` : 'Start'),
        el('ul', { className: 'log-list' }, ...lines.map((t) => el('li', {}, t))),
      )))
      : el('p', { className: 'hint' }, q ? 'Nothing matches.' : 'Nothing has happened yet.'),
  );
}
