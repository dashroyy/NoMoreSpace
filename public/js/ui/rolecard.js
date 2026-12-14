// The role card (R): your ability, tips, everything you've learned, plus the
// full almanac of roles (🎭 icon tiles) and a "how to play" guide (picture tiles into the wiki).
import { $, el, clear } from '../util.js';
import { store, role, player, send, scriptRoleIds, scriptInfo, themeInfo, demonGlyph } from '../store.js';
import { notebookTab } from './notebook.js';
import { logTab } from './social.js';
import { openBugReport } from './report.js';
import { renderRing } from './hud.js';
import { playerToken } from './tokens.js';
import { infoTile } from './infotile.js';
import { EVIL, teamBanner, goalGlyphs, goalLine, wakeChip, isOnce, sortTeam } from './glyphs.js';
import { roleTile, roleGrid } from './roletiles.js';

let current = 'role';

// The "My role" card re-renders on EVERY state update (main.js refreshRoleCard), so anything open or animating
// lives here, not in the DOM: which sentence is showing (sayKey), which note is open (openNote, by its index in
// you.notes), whether the tips are open, which notes are new (seenNotes / freshAt) and when the card was dealt.
// Animations carry their age (--age) so a re-render mid-animation carries on instead of restarting.
let dealAt = 0;
let tipsOpen = false;
let sayKey = null;
let openNote = null;
let seenNotes = 0;
let lastRole = null;
let lastGame = null; // `${code}#${gameId}`: a rematch is a new card even with the same role
const freshAt = new Map(); // note index → when it first showed
const DEAL_MS = 600;
const FRESH_MS = 1600;
// The other tabs keep their open state here too: the role tapped open in 🎭 Roles (and when, for --age), and whether
// the full rulebook is open under the ❔ How to play tiles. Reset when the card opens or the tab changes, never by
// the re-render on every state.
let almPeek = null;
let almPeekAt = 0;
let rulesOpen = false;
// [id, icon, short name, full name]: big icon tabs; the full name is the tooltip and the screen-reader label
const TABS = [['role', '📜', 'Role', 'My role'], ['notebook', '🗒️', 'Notes', 'Notebook'], ['log', '📰', 'Log', 'Day log'], ['almanac', '🎭', 'Roles', 'All roles'], ['help', '❔', 'Help', 'How to play']];

function resetCard() {
  tipsOpen = false;
  sayKey = null;
  openNote = null;
  seenNotes = 0;
  freshAt.clear();
}

export function openModal(content) {
  clear($('modal-body'), content);
  $('modal').hidden = false;
}

export function closeModal() {
  $('modal').hidden = true;
  $('modal-body').replaceChildren();
  if (typeof closeModal.onClose === 'function') {
    const fn = closeModal.onClose;
    closeModal.onClose = null;
    fn();
  }
}

export function initModal() {
  $('modal-close').addEventListener('click', closeModal);
  $('modal').addEventListener('click', (e) => e.target.id === 'modal' && closeModal());
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('modal').hidden) closeModal();
  });
}

export function openRoleCard(tab = 'role') {
  // deal the card in when it is opened (or its tab is picked), never on the re-renders after
  if (tab === 'role' && ($('modal').hidden || current !== 'role' || !$('modal-body').querySelector('.rolecard'))) dealAt = Date.now();
  if (tab !== current || $('modal').hidden) {
    almPeek = null;
    rulesOpen = false;
  }
  current = tab;
  render();
}

export function refreshRoleCard() {
  if ($('modal').hidden || !$('modal-body').querySelector('.rolecard')) return;
  // don't throw away what someone is typing or picking in the notebook (its open role grid included)
  const a = document.activeElement;
  if (a?.closest?.('#modal-body') && a.matches('input, select, textarea')) return;
  // 🎭 Roles and ❔ Help are built from public script data: only redraw them when that changes
  if ((current === 'almanac' || current === 'help') && staticSig() === lastSig) return;
  render();
}

let lastSig = '';
function staticSig() {
  const s = store.state || {};
  return `${current}|${s.script}|${s.players?.length}|${!!s.you?.isController}|${s.mode}|${s.phase === 'lobby'}`;
}

// a button that keeps focus across a redraw (so the next Enter still clicks inside the card instead of
// opening the chat): the same row, role, kind of button and label
const FLAGS = new Set(['on', 'active', 'chosen', 'open', 'locked']);
function focusKey(n) {
  if (!n?.closest?.('#modal-body') || n.tagName !== 'BUTTON') return null;
  const cls = [...n.classList].filter((c) => !FLAGS.has(c)).join('.');
  return [n.closest('[data-id]')?.dataset.id || '', n.dataset.role || '', cls, n.getAttribute('aria-label') || n.textContent.trim().slice(0, 40)].join('|');
}

function render() {
  const tabs = el('div', { className: 'tabs rc-tabs' }, ...TABS.map(([id, icon, short, long]) =>
    el('button', { className: `rc-tab${current === id ? ' active' : ''}`, title: long, 'aria-label': long, 'aria-pressed': String(current === id), onclick: () => openRoleCard(id) },
      el('span', { className: 'rc-tab-ico' }, icon), el('span', { className: 'rc-tab-name' }, short))));
  // redraw = false: only the seat badges change (the trust face and the note update in place)
  const onNotebookChange = (redraw = true) => {
    renderRing();
    if (redraw && current === 'notebook') render();
  };
  const body = { role: myRole, notebook: () => notebookTab(onNotebookChange), log: () => logTab(store.state || {}, render), almanac }[current]?.() || howToPlay();
  const keep = focusKey(document.activeElement);
  openModal(el('div', { className: 'rolecard' }, tabs, body));
  lastSig = staticSig();
  // the notebook puts focus back itself; otherwise find the same button again
  const now = document.activeElement;
  if (keep && !(now && now !== document.body && now.closest?.('#modal-body'))) {
    const same = [...$('modal-body').querySelectorAll('button')].find((b) => focusKey(b) === keep);
    same?.focus({ preventScroll: true });
  }
}

// When a role's ability happens, in plain words.
export function wakeText(r) {
  const n = r.night;
  if (n?.onDeath) return '🌙 Wakes only if you die at night.';
  if (n?.first && n?.other) return n.choose ? '🌙 Wakes every night to choose.' : '🌙 Wakes every night to learn something.';
  if (n?.first) return '🌙 Wakes on the first night only.';
  if (n?.other) return n.choose ? '🌙 Wakes every night except the first, to choose.' : '🌙 Wakes every night except the first.';
  if (r.tags.includes('action')) return '☀️ Used during the day.';
  return '🛡️ Always on: you never need to wake up.';
}

// The role's ⚡ ship system: its once-per-game online ability.
function systemBox(r, you) {
  const sys = r.system;
  const status = !you.alive ? 'Offline: the dead cannot use ship systems.' : you.system?.used ? 'Used.' : `Ready. Press ${sys.icon} ${sys.name} in the action bar (or X) ${sys.phases.includes('meeting') ? 'during the day' : 'while exploring'}.`;
  return el('div', { className: 'sys-box' },
    el('b', {}, `⚡ Ship system: ${sys.icon} ${sys.name}`),
    el('div', {}, sys.text),
    el('small', {}, status),
  );
}

function typeBadge(r) {
  const t = store.data.types[r.type];
  return el('span', { className: 'badge', style: { color: t.color } }, t.name);
}

// Tap to show a sentence under its row; tap again (or another) to swap. key = 'group:id'.
function sayToggle(key) {
  return () => {
    sayKey = sayKey === key ? null : key;
    render();
  };
}
function sayBtn(key, title, className, ...children) {
  return el('button', { className: `${className}${sayKey === key ? ' on' : ''}`, title, onclick: sayToggle(key) }, ...children);
}
// The open sentence, if it belongs to this group.
function sayLine(group, says) {
  if (!sayKey?.startsWith(`${group}:`) || !(sayKey in says)) return null;
  return el('div', { className: 'rc-say' }, says[sayKey]);
}

// The face of a role, shared by the card (R) and the role flip at the start of a game (roleflip.js), so both show
// exactly the same thing: { goal: the goal sentence, banner: [team pill, goal pictogram], face: big icon, name, type }.
// Built ONLY from the role passed in (your BELIEVED role) and public script data; the only team colour is the pill.
export function roleFace(r, team, { dead = false } = {}) {
  return {
    goal: goalLine(team, themeInfo().demonName),
    banner: [
      el('span', { className: `rc-pill ${team}` }, teamBanner(team, store.state?.script)),
      el('span', { className: 'rc-goal' }, goalGlyphs(team, demonGlyph())),
    ],
    face: el('div', { className: 'rc-face' },
      el('div', { className: 'rc-ico' }, el('span', { className: 'rc-glyph' }, r.icon), dead ? el('span', { className: 'rc-ghost' }, '👻') : null),
      el('h2', { className: 'rc-title' }, r.name),
      typeBadge(r)),
  };
}

// Your role as a playing card: big icon and name, a team pill with the goal as a pictogram, chips for when it acts,
// then what you have learned as picture tiles. Every sentence is a tooltip AND opens with a tap (phones have no
// tooltips). Hidden info: everything comes from your OWN view and your BELIEVED role (a Drunk's or a Method Actor's
// card looks exactly like the real thing), notes draw the same whether true or false, the evil team is in a fixed
// order (the demon, then seats), and the only team colour is on the small pill.
function myRole() {
  const you = store.state?.you;
  if (you?.isSpectator) {
    return el('div', {}, el('h2', {}, '👀 You are watching'), el('p', { className: 'hint' }, 'This game started before you arrived. Watch the crew, chat with the ghosts in the gallery, and you will join as a player at the next rematch. Meanwhile, the 🎭 Roles tab explains everyone you might meet.'));
  }
  if (!you || you.isCaptain) {
    return el('div', {}, el('h2', {}, '👨‍✈️ You are the Captain'), el('p', { className: 'hint' }, 'You run the game like a Blood on the Clocktower Storyteller: use the Command Station to move between phases, check the Ship Manifest (grimoire), edit what players learn at night, tell the story of each death and puppet the crew.'));
  }
  if (!you.role) return el('p', { className: 'hint' }, 'Roles are dealt when the ship launches. Customise your suit while you wait!');
  const r = role(you.role);
  const team = store.data.types[r.type].team;
  const allNotes = you.notes || [];
  // a new role, or a new game (a rematch keeps the code but gets a new gameId), is a new card
  const game = `${store.state?.code}#${store.state?.gameId}`;
  if (you.role !== lastRole || game !== lastGame || allNotes.length < seenNotes) {
    if (lastRole !== null && you.role !== lastRole) dealAt = Date.now();
    lastRole = you.role;
    lastGame = game;
    resetCard();
  }
  const now = Date.now();
  const age = (t) => `${((now - t) / 1000).toFixed(2)}s`;
  const D = demonGlyph();
  const demonName = themeInfo().demonName;
  const says = {};
  const parts = [];

  // ---- the card: team pill + goal, big icon, name, type (the same face the role flip shows)
  const { goal, banner, face } = roleFace(r, team, { dead: !you.alive });
  says['card:goal'] = goal;
  const dealing = now - dealAt < DEAL_MS;
  const card = el('div', { className: `rc-card${dealing ? ' deal' : ''}${you.alive ? '' : ' dead'}`, style: dealing ? { '--age': age(dealAt) } : null },
    sayBtn('card:goal', goal, 'rc-banner', ...banner),
    face,
  );

  // ---- chips: when it acts, once per game, the ⚡ ship system, a ghost's vote, a droid's master
  const chips = [];
  const wake = wakeText(r);
  says['card:wake'] = wake;
  chips.push(sayBtn('card:wake', wake, 'rc-chip wake', wakeChip(r)));
  if (isOnce(r)) {
    says['card:once'] = 'Once per game: when you have used it, it is gone.';
    chips.push(sayBtn('card:once', says['card:once'], 'rc-chip once-chip', '1×'));
  }
  if (r.system) {
    const off = !you.alive || you.system?.used;
    says['card:sys'] = systemBox(r, you);
    chips.push(sayBtn('card:sys', `⚡ Ship system: ${r.system.icon} ${r.system.name}. ${r.system.text}`, `rc-chip sys${off ? ' off' : ''}`,
      `⚡ ${r.system.icon} `, !you.alive ? '💤' : you.system?.used ? '✔' : '✅'));
  }
  if (!you.alive) {
    const ghost = '👻 You are dead: your ability no longer works, but you can still talk, and you have ' + (you.ghostVote ? 'ONE ghost vote left.' : 'used your ghost vote.');
    says['card:ghost'] = ghost;
    chips.push(sayBtn('card:ghost', ghost, `rc-chip ghost-vote${you.ghostVote ? '' : ' off'}`, `👻 🗳️ ×${you.ghostVote ? 1 : 0}`));
  }
  if (you.master) {
    const m = player(you.master);
    const master = `🤖 Your master today: ${m?.name || '?'}. You may only vote when they vote.`;
    says['card:master'] = master;
    chips.push(sayBtn('card:master', master, 'rc-chip master', '🤖 ➜ ', playerToken(m || { id: you.master, name: '?' }, { small: true })));
  }
  card.append(el('div', { className: 'rc-chips' }, ...chips));
  const said = sayLine('card', says);
  if (said) card.append(said);
  card.append(el('div', { className: 'ability rc-ability' }, r.ability));
  parts.push(card);

  // ---- what you have learned: newest first, as picture tiles; tap one for its sentence. New ones pop once.
  for (let i = seenNotes; i < allNotes.length; i++) freshAt.set(i, now);
  seenNotes = allNotes.length;
  for (const [i, t] of freshAt) if (now - t >= FRESH_MS) freshAt.delete(i);
  parts.push(el('h3', { className: 'rc-head', title: 'What you have learned' }, '🗒️ ', allNotes.length));
  if (allNotes.length) {
    const tiles = [];
    for (let i = allNotes.length - 1; i >= 0; i--) {
      const n = allNotes[i];
      const fresh = freshAt.has(i);
      tiles.push(el('div', {
        className: `note rc-note${n.kind === 'evil' ? ' evil' : ''}${fresh ? ' fresh' : ''}${openNote === i ? ' open' : ''}`,
        style: fresh ? { '--age': age(freshAt.get(i)) } : null,
        onclick: () => {
          openNote = openNote === i ? null : i;
          render();
        },
      }, infoTile(n)));
    }
    parts.push(el('div', { className: 'notes rc-notes' }, ...tiles));
  } else {
    parts.push(el('div', { className: 'rc-empty', title: 'Nothing yet. Information arrives at night.' }, '🌙 ⏳'));
  }

  // ---- the evil team: the demon first, then seat order (a made-up team looks the same as a real one)
  if (you.evilTeam) {
    const seats = store.state?.players || [];
    const seatOf = (id) => seats.findIndex((p) => p.id === id);
    parts.push(el('h3', { className: 'rc-head', title: 'Your evil team' }, `${EVIL} `, you.evilTeam.length));
    parts.push(el('div', { className: 'rc-team' }, ...sortTeam(you.evilTeam, seatOf).map((m) => {
      const line = `${m.name}${m.id === you.id ? ' (you)' : ''}: ${m.parasite ? demonName : 'a Saboteur'}`;
      says[`team:${m.id}`] = line;
      return sayBtn(`team:${m.id}`, line, `rc-mate${m.id === you.id ? ' me' : ''}${player(m.id)?.alive === false ? ' dead' : ''}`,
        playerToken(player(m.id) || { id: m.id, name: m.name }, { badge: m.parasite ? D : '🗡️' }));
    })));
    parts.push(sayLine('team', says));
  }

  // ---- safe bluffs: big icon tiles; tap for the ability
  if (you.bluffs?.length) {
    parts.push(el('h3', { className: 'rc-head', title: 'Safe bluffs: good roles NOT aboard' }, '🎭 ', you.bluffs.length));
    parts.push(el('div', { className: 'rc-bluffs' }, ...you.bluffs.map((b) => {
      const br = role(b);
      says[`bluff:${b}`] = `${br.icon} ${br.name}: ${br.ability}`;
      return sayBtn(`bluff:${b}`, br.ability, 'rc-bluff', el('span', { className: 'ico' }, br.icon), el('b', {}, br.name));
    })));
    parts.push(sayLine('bluff', says));
  }

  if (you.manifest) {
    parts.push(el('h3', {}, '🎭 Ship Manifest (you see everything)'), el('div', { className: 'notes' }, ...you.manifest.map((m) =>
      el('div', { className: 'note' }, `${m.alive ? '' : '💀 '}${m.name}: ${role(m.role).icon} ${role(m.role).name}${m.role === 'drunk' ? ` (thinks they are ${role(m.believed).name})` : ''}${m.glitched ? ' · glitched' : ''}${m.hallucinating ? ' · hallucinating' : ''}${m.redHerring ? ' · ghost signal' : ''}`),
    )));
  }

  // ---- tips and flavour, behind one button
  parts.push(el('button', { className: `rc-tips-btn${tipsOpen ? ' on' : ''}`, onclick: () => { tipsOpen = !tipsOpen; render(); } },
    `💡 Tips (${r.tips.length}) ${tipsOpen ? '▴' : '▾'}`));
  if (tipsOpen) parts.push(el('div', { className: 'rc-tips' }, el('ul', { className: 'tips' }, ...r.tips.map((t) => el('li', {}, t))), el('p', { className: 'flavor' }, r.flavor)));
  return el('div', { className: 'rc-wrap' }, ...parts);
}

// 🎭 Roles: every role on this script as icon tiles, grouped by team (the same GOOD / EVIL pill as the card), then by
// type. Tap a tile and its card opens right under its grid; tap again to close. Hidden info: built ONLY from public
// script data and the public player count. It never looks at the viewer, so no tile is ever marked as "yours" or as
// a suggested lie, and every player sees exactly the same screen.
function almanac() {
  const n = store.state?.playerCount || 0;
  const S = scriptInfo();
  const T = store.data.types;
  const help = `${S.icon} ${S.name}: every role that can be aboard. Dimmed roles (👥) need more players. The demon's safe lies and the Space Drunk always pretend to be good roles from this list. Tap a role to see what it does.`;
  const parts = [
    el('div', { className: 'alm-top' },
      el('span', { className: 'alm-script-ico' }, S.icon), el('b', { className: 'alm-script' }, S.name),
      sayBtn('alm:help', help, 'alm-q', '❔')),
    sayLine('alm', { 'alm:help': help }),
  ];
  for (const [team, types] of [['crew', ['crew', 'drifter']], ['infiltrators', ['saboteur', 'parasite']]]) {
    const groups = [];
    for (const type of types) {
      const t = T[type];
      const grid = roleGrid(type, (id) => {
        const r = store.data.roles[id];
        const locked = n && r.minPlayers > n;
        const on = almPeek === id;
        return roleTile(id, {
          className: `alm-tile${locked ? ' locked' : ''}`, on, attrs: { 'aria-expanded': String(on) },
          extra: locked ? el('i', { className: 'alm-min' }, `👥${r.minPlayers}+`) : null,
          onclick: () => {
            almPeek = almPeek === id ? null : id;
            almPeekAt = Date.now();
            render();
            $('modal-body').querySelector('.alm-peek')?.scrollIntoView({ block: 'nearest' });
          },
        });
      });
      if (!grid) continue; // (a script can have no roles of a type)
      groups.push(el('div', { className: 'alm-type', title: `${t.name}: ${t.blurb}`, style: { '--tc': t.color } }, t.name), grid);
      if (almPeek && scriptRoleIds(type).includes(almPeek)) groups.push(almPeekCard(store.data.roles[almPeek]));
    }
    if (groups.length) parts.push(el('section', { className: `alm-team ${team}` }, el('span', { className: `rc-pill ${team}` }, teamBanner(team, store.state?.script)), ...groups));
  }
  return el('div', { className: 'alm-wrap' }, ...parts);
}

// The card a tapped role tile opens: icon, name, type, chips (each sentence is its tooltip), then the words, since
// this is already behind a tap. Its pop carries its age (--age), so the re-render on every state does not restart it.
function almPeekCard(r) {
  const t = store.data.types[r.type];
  const chip = (title, ...kids) => el('span', { className: 'alm-chip', title }, ...kids);
  return el('div', { className: 'alm-peek', style: { '--tc': t.color, '--age': `${((Date.now() - almPeekAt) / 1000).toFixed(2)}s` } },
    el('div', { className: 'alm-peek-head' }, el('span', { className: 'ico' }, r.icon), el('b', {}, r.name), typeBadge(r)),
    el('div', { className: 'alm-chips' },
      chip(wakeText(r), wakeChip(r)),
      isOnce(r) ? chip('Once per game: when it is used, it is gone.', '1×') : null,
      r.system ? chip(`⚡ Ship system: ${r.system.icon} ${r.system.name}. ${r.system.text}`, `⚡ ${r.system.icon}`) : null,
      chip(`Needs ${r.minPlayers} or more players.`, `👥 ${r.minPlayers}+`)),
    el('div', { className: 'alm-ability' }, r.ability),
    el('div', { className: 'alm-wake' }, wakeText(r)),
    r.system ? el('div', { className: 'alm-sys' }, `⚡ ${r.system.icon} ${r.system.name}: ${r.system.text}`) : null,
  );
}

// One big picture tile that opens a page of the Ship's Wiki. wiki.js imports this file, so it is loaded on demand
// (a static import would be a cycle).
function helpTile(page, icon, name, pics, sentence) {
  return el('button', { type: 'button', className: 'htp-tile', title: sentence, 'aria-label': `${name}: ${sentence}`, onclick: () => import('./wiki.js').then(({ openWiki }) => openWiki(page)) },
    el('span', { className: 'htp-ico' }, icon), el('b', { className: 'htp-name' }, name), el('span', { className: 'htp-pics' }, ...pics));
}

// ❔ How to play: four picture tiles into the wiki, then tools: 📄 the whole rulebook (every rule, word for word,
// including tasks and clues, whispers and Short Haul, which the wiki does not cover), 🐞 report a bug, and the
// host's ♻️ reset.
export function howToPlay() {
  const th = themeInfo(), D = demonGlyph();
  return el('div', { className: 'htp' },
    el('h2', {}, th.howTitle),
    el('div', { className: 'htp-tiles' },
      helpTile('basics', th.doomIcon, 'The goal', [el('span', {}, goalGlyphs('crew', D)), ' ', el('span', {}, goalGlyphs('infiltrators', D))], `Good wins when ${th.demonName} is ${th.banishedVerb}. Evil wins when only 2 players are left alive.`),
      helpTile('day', '🔄', 'A day', ['🌙 ☀️ 🔦 🚨 ☝️ 🌇'], 'One day aboard: night, dawn, explore, meeting, nominations, last words, dusk, then night again.'),
      helpTile('voting', '☝️', 'Voting', ['☝️ ➜ ✋ 🙅 ➜ ☠️'], `Nominate a suspect; everyone votes yes or no. Half the living, and the most votes today, and they are ${th.banishedVerb}. A tie saves everyone.`),
      helpTile('lies', '🤥', 'Lies', ['💻 🍾 ➜ 📜❌'], 'Glitched and drunk players get FALSE info, and evil players lie: not every honest player is right.'),
    ),
    el('div', { className: 'htp-tools' },
      el('button', { type: 'button', className: `htp-tool${rulesOpen ? ' on' : ''}`, title: 'The whole rulebook', 'aria-label': 'The whole rulebook', 'aria-expanded': String(rulesOpen), onclick: () => { rulesOpen = !rulesOpen; render(); } }, '📄'),
      el('button', { type: 'button', className: 'htp-tool', title: 'Report a bug', 'aria-label': 'Report a bug', onclick: () => openBugReport() }, '🐞'),
      store.state?.you?.isController && store.state.mode === 'autopilot' && store.state.phase !== 'lobby'
        ? el('button', { type: 'button', className: 'htp-tool danger', title: 'Reset the ship back to the lobby for everyone', 'aria-label': 'Reset the ship back to the lobby for everyone', onclick: () => confirm('Reset the ship back to the lobby for everyone?') && send('reset').catch(() => {}) }, '👑 ♻️')
        : null,
    ),
    rulesOpen ? rulebook() : null,
  );
}

// The full rulebook (behind 📄): the old How to play page, word for word.
function rulebook() {
  const d = store.data.distribution;
  const n = store.state?.playerCount;
  return el('div', { className: 'htp-rules' },
    el('p', {}, `${themeInfo().howIntro} Hidden among the crew is `, el('b', {}, themeInfo().demonName), ', helped by its ', el('b', {}, 'Saboteurs'), `. ${themeInfo().demonDoes} Every day the crew can vote to airlock one suspect.`),
    el('h3', {}, '🏆 How to win'),
    el('ul', { className: 'tips' },
      el('li', {}, el('b', {}, 'Crew (good): '), `airlock or shoot ${themeInfo().demonName}.`),
      el('li', {}, el('b', {}, 'Infiltrators (evil): '), `survive until only 2 players are alive. ${themeInfo().evilGoal}`),
    ),
    el('h3', {}, '🌙 Night'),
    el('p', {}, 'Everyone sleeps. Players with night abilities choose targets on their screen; everyone else (and they too) can paint a picture that appears on the ship\'s walls the next day. Info roles get secret messages at dawn.'),
    el('h3', {}, '☀️ Day'),
    el('ol', { className: 'tips' },
      el('li', {}, el('b', {}, 'Dawn: '), 'the Captain (or ARIA) tells the story of who died.'),
      el('li', {}, el('b', {}, 'Explore: '), 'walk the ship or press M (🚀 Rooms) to teleport into any room. Only people in the same room hear your chat, so meet someone in a room for a private talk. Do tasks and look out of the Observation Deck windows for clues.'),
      el('li', {}, el('b', {}, 'Emergency meeting: '), 'everyone returns to the bridge to share information.'),
      el('li', {}, el('b', {}, 'Claims & log: '), 'press 📣 Claim (C) to tell everyone your role (or a lie); it shows by your seat. The 📰 Day log (L) records every vote, death, clue and claim.'),
      el('li', {}, el('b', {}, 'Whispers: '), 'in the 🚀 Rooms menu, ask someone for a private chat: if they accept, you are both beamed into an empty room.'),
      el('li', {}, el('b', {}, 'Nominations: '), 'press ☝️ Nominate to put someone up for the airlock (each living player nominates once per day; each player can be nominated once). The nominator accuses, the nominee defends, and everyone votes ✋ YES or 🙅 NO at the same time (keys Y / N). You can change your vote until the count; not voting counts as NO. Then the clock hand sweeps round the table revealing every vote.'),
      el('li', {}, el('b', {}, 'Last words & dusk: '), 'the player with the most votes (at least half the living, no tie) gets a spotlight and 15 seconds of last words, then the airlock.'),
    ),
    el('h3', {}, '👻 Death'),
    el('p', {}, 'Dead players stay at the table as ghosts. They can talk but lose their ability, and get ONE ghost vote for the rest of the game, so spend it wisely.'),
    el('h3', {}, '🤥 Lies & glitches'),
    el('p', {}, 'Evil players lie about their roles. The Hacker can glitch a player, and the Space Drunk does not know they are drunk. Glitched or drunk players get FALSE information, so not every honest player is right!'),
    el('h3', {}, '🔭 Tasks & clues'),
    el('p', {}, 'Tasks in each room charge the Observation Array (ghosts too). When it is full, a clue drifts past the Observation Deck window the next day, and everyone whose tasks charged it gets it decoded in their notebook. Overcharge it and a bonus clue follows. The day\'s top technician (two tasks or more) gets a secret from ARIA. Clues tend to help whichever team is losing.'),
    el('h3', {}, '👥 Roles per player count'),
    el('table', { className: 'dist-table' },
      el('tr', {}, el('th', {}, 'Players'), el('th', {}, 'Crew'), el('th', {}, 'Drifters'), el('th', {}, 'Saboteurs'), el('th', {}, 'Parasite')),
      ...Object.entries(d).map(([players, row]) => el('tr', { className: Number(players) === n ? 'current' : '' }, el('td', {}, players), ...row.map((v) => el('td', {}, v)))),
    ),
    el('p', { className: 'hint' }, '3–4 players is "Short Haul": a quick 10-minute game with no Saboteurs (in a 3-player game the Parasite waits until night 3). The full Blood on the Clocktower experience starts at 5, and is best with 7–15. With 7+ players the infiltrators know each other and the Parasite learns 3 safe bluffs.'),
    el('h3', {}, '⌨️ Controls'),
    el('p', {}, el('kbd', {}, 'WASD'), ' move · ', el('kbd', {}, 'E'), ' use task · ', el('kbd', {}, 'Q'), ' emote · ', el('kbd', {}, 'R'), ' role card · ', el('kbd', {}, 'Space'), ' raise hand · ', el('kbd', {}, 'Enter'), ' chat · mouse wheel zoom'),
    el('p', { className: 'hint' }, 'Slow computer? ', el('a', { href: '?lowfx=1', style: { color: 'var(--accent)' } }, 'Switch to low graphics'), ' (', el('a', { href: '?lowfx=0', style: { color: 'var(--accent)' } }, 'back to high'), '). Your seat is kept when the page reloads.'),
  );
}
