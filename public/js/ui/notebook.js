// Your private notebook: what each player claims to be, whether you trust
// them, and a scribble. Blood on the Clocktower players keep the same notes
// on paper. It lives only in this browser, and your guesses show up as
// badges on the bridge table.
// Round 12: all pictures. Each row is the player's token, a big role button that opens the role tiles
// (roletiles.js, the claim picker's look) under that row, ONE trust face you tap to cycle ❔ → 😇 → 😈 → ❔,
// and a ✏️ note. Hidden info: it reads only public data (the script's roles, the type colours and the public
// claims for the 📣 marker), never your own role, team or lies, so it looks and sounds the same for everyone.
import { el, replay } from '../util.js';
import { store, role } from '../store.js';
import { sfx } from '../audio.js';
import { playerToken } from './tokens.js';
import { roleTile, roleGrid, ROLE_TYPES } from './roletiles.js';

const PREFIX = 'nms-notebook:';
const TRUST = [['', '❔'], ['good', '😇'], ['evil', '😈']];
const NEXT = { '': 'good', good: 'evil', evil: '' }; // one face, tap to cycle
const FACE_TITLE = { '': 'Unsure · tap: 😇 trust', good: 'You trust them · tap: 😈 suspect', evil: 'You suspect them · tap: ❔ unsure' };
const ONLY_TEXT = 'Only you can see this. Note what people claim and who you trust; your guesses show as badges on the bridge table.';
const faceOf = (trust) => TRUST.find(([id]) => id === (trust || ''))[1];

// The role card re-renders on every server state, so what is open lives here, not in the DOM: whose role grid is
// open (openPick, a player id), which row's role button to focus after the next render (refocus), and whether
// the 🔒 sentence is showing (onlyOpen).
let openPick = null, refocus = null, onlyOpen = false;

let cache = { key: null, notes: {} };

function storageKey() {
  const s = store.state;
  return s?.code && s.you?.id ? `${PREFIX}${s.code}:${s.you.id}` : null;
}

function load() {
  const key = storageKey();
  if (cache.key === key) return cache.notes;
  let notes = {};
  try {
    notes = JSON.parse(localStorage.getItem(key) || '{}') || {};
  } catch {}
  cache = { key, notes };
  return notes;
}

function save() {
  if (!cache.key) return;
  try {
    // only keep the current game's notebook
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX) && k !== cache.key) localStorage.removeItem(k);
    }
    localStorage.setItem(cache.key, JSON.stringify(cache.notes));
  } catch {}
}

export function noteFor(playerId) {
  return load()[playerId] || null;
}

// A tiny badge for the bridge table: the role you think they are, or your trust.
export function badgeFor(playerId) {
  const n = noteFor(playerId);
  if (!n) return null;
  const r = role(n.role);
  const trust = TRUST.find(([id]) => id === n.trust)?.[1];
  if (r) return { text: r.icon, trust: n.trust || '', title: `You noted: ${r.name}${n.trust ? ` (${n.trust})` : ''}${n.text ? ` · ${n.text}` : ''}` };
  if (n.trust) return { text: trust, trust: n.trust, title: `You noted: ${n.trust}${n.text ? ` · ${n.text}` : ''}` };
  return null;
}

export function clearNotebook() {
  openPick = null;
  load();
  cache.notes = {};
  save();
}

function update(playerId, patch, onChange) {
  const notes = load();
  const next = { ...(notes[playerId] || {}), ...patch };
  if (!next.role && !next.trust && !next.text) delete notes[playerId];
  else notes[playerId] = next;
  save();
  onChange?.();
}

// After a full re-render (picking a role, opening or closing a grid) put the keyboard focus back where it was.
function restoreFocus() {
  if (!refocus) return;
  const { id, what } = refocus;
  refocus = null;
  requestAnimationFrame(() => {
    const row = document.querySelector(`#modal-body .nb-row[data-id="${CSS.escape(id)}"]`);
    const target = what === 'tile' ? row?.querySelector('.nb-pick .claim-tile.on') || row?.querySelector('.nb-pick .claim-tile[data-role]') : row?.querySelector('.nb-role');
    target?.focus({ preventScroll: true });
  });
}

export function notebookTab(onChange) {
  // a freshly opened notebook (from another tab, or the card was closed) starts with every grid shut
  if (!document.querySelector('#modal-body .notebook')) {
    openPick = null;
    onlyOpen = false;
  }
  const state = store.state;
  const you = state?.you;
  if (!you || you.isCaptain || state.phase === 'lobby') {
    return el('p', { className: 'hint' }, 'Your notebook opens once the ship launches. Use it to track who claims what.');
  }
  const T = store.data.types;
  const rows = state.players.filter((p) => p.id !== you.id).map((p) => {
    const n = noteFor(p.id) || {};
    const r = n.role ? role(n.role) : null;
    const open = openPick === p.id;
    // the role you think they are (or what they claim): ❔ dashed, or the icon and name in the type colour
    const roleBtn = el('button', {
      type: 'button', className: `nb-role${r ? ' set' : ''}`,
      title: r ? `You think: ${r.name} · tap to change` : 'What do they claim / what are they? Tap to pick',
      'aria-expanded': String(open), style: { '--tc': r ? T[r.type]?.color : null },
      onclick: () => {
        openPick = open ? null : p.id;
        refocus = { id: p.id, what: open ? 'role' : 'tile' };
        onChange?.();
      },
    }, el('span', { className: 'ico' }, r ? r.icon : '❔'), r ? el('b', {}, r.name) : null);
    // one face: tap to cycle. Updated in place (no rebuild), so focus and scroll stay put.
    const trust = n.trust || '';
    const face = el('button', {
      type: 'button', className: `nb-face ${trust || 'unsure'}`, title: FACE_TITLE[trust], 'aria-label': `${p.name}: ${FACE_TITLE[trust]}`,
      onclick: (e) => {
        const next = NEXT[noteFor(p.id)?.trust || ''];
        update(p.id, { trust: next });
        const b = e.currentTarget;
        b.textContent = faceOf(next);
        b.className = `nb-face ${next || 'unsure'}`;
        b.title = FACE_TITLE[next];
        b.setAttribute('aria-label', `${p.name}: ${FACE_TITLE[next]}`);
        replay(b, 'pop');
        sfx('blip');
        onChange?.(false); // just the seat badge, not the whole card
      },
    }, faceOf(trust));
    // the note only changes the badge's tooltip: no rebuild, so a tap on the face or role button (which blurs the
    // input and fires this) is never lost to a vanished button
    const text = el('input', {
      className: 'nb-text', maxLength: 120, placeholder: '✏️', 'aria-label': `Note about ${p.name}`, value: n.text || '',
      onchange: (e) => {
        update(p.id, { text: e.target.value.trim() }, null);
        onChange?.(false);
      },
    });
    let picker = null;
    if (open) {
      const pick = (id) => {
        openPick = null;
        refocus = { id: p.id, what: 'role' };
        sfx('blip');
        update(p.id, { role: id }, onChange);
      };
      const claimed = state.claims?.[p.id]?.role; // public: everyone sees claims by the seats
      picker = el('div', { className: 'nb-pick' },
        el('div', { className: 'nb-pick-head' },
          el('button', { type: 'button', className: 'claim-tile nb-clear', title: 'Clear', 'aria-label': 'Clear', onclick: () => pick('') }, el('span', { className: 'ico' }, '🚫')),
          el('button', { type: 'button', className: 'small ghost', title: 'Close', 'aria-label': 'Close', onclick: () => { openPick = null; refocus = { id: p.id, what: 'role' }; onChange?.(); } }, '✕')),
        ...ROLE_TYPES.map((type) => roleGrid(type, (id) => roleTile(id, {
          on: n.role === id,
          extra: claimed === id ? el('em', { className: 'nb-claimed', title: 'They claim this' }, '📣') : null,
          onclick: () => pick(id),
        }))),
      );
    }
    return el('div', { className: `nb-row${p.alive ? '' : ' dead'}${open ? ' picking' : ''}`, dataset: { id: p.id } },
      playerToken(p, { badge: p.alive ? null : '👻' }), roleBtn, face, text, picker);
  });
  // 🔒 👁️ 1 = only you see this; a tap shows the sentence (phones have no tooltips)
  const say = el('div', { className: 'nb-say', hidden: !onlyOpen }, ONLY_TEXT);
  const only = el('button', {
    type: 'button', className: `nb-only${onlyOpen ? ' on' : ''}`, title: ONLY_TEXT, 'aria-expanded': String(onlyOpen),
    onclick: (e) => {
      onlyOpen = !onlyOpen;
      say.hidden = !onlyOpen;
      e.currentTarget.classList.toggle('on', onlyOpen);
      e.currentTarget.setAttribute('aria-expanded', String(onlyOpen));
    },
  }, '🔒 👁️ 1');
  restoreFocus();
  return el('div', { className: 'notebook' },
    el('div', { className: 'nb-head' }, only),
    say,
    ...rows,
    el('button', { className: 'small ghost', onclick: () => confirm('Wipe your notebook for this game?') && (clearNotebook(), onChange?.()) }, '🧽 Wipe notebook'),
  );
}
