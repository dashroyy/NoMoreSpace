// A dawn info note as a picture: `🌙2 📡 | (B) Bea / (C) Cal ➜ 🩺`. The full sentence is the tooltip (and, in the
// role card, opens with a tap). What each kind of note draws lives in glyphs.js noteParts (pure, tested in node).
//
// Hidden info: the server sends `info` (a whitelist of display fields, never whether the note is true), and a false
// note carries the same fields as a true one, so it builds exactly the same DOM. The words-only fallback depends
// ONLY on: no `info` (a Captain's night, an old note), a kind that is not drawn, or a player who left.
import { el } from '../util.js';
import { player, role, demonGlyph } from '../store.js';
import { ROOM_ICONS } from './rooms.js';
import { playerToken } from './tokens.js';
import { noteParts, noteKindIcon, noteNight } from './glyphs.js';

export function infoTile(n, { inToast = false } = {}) {
  const L = { player, role: (id) => role(id)?.icon, room: (id) => ROOM_ICONS[id], demon: demonGlyph() };
  const parts = noteParts(n, L);
  const head = el('span', { className: 'it-head' },
    el('span', { className: 'it-night' }, noteNight(n)),
    el('span', { className: 'it-kind' }, noteKindIcon(n.kind, role(n.kind)?.icon)));
  let body = null;
  if (parts) {
    const chips = [];
    parts.players.forEach((id, k) => {
      if (k && parts.sep) chips.push(el('span', { className: 'it-sep' }, parts.sep));
      const tok = playerToken(player(id), { className: 'it-who' });
      tok.style.setProperty('--k', String(k)); // (the pop staggers chip by chip)
      chips.push(tok);
    });
    body = el('div', { className: 'it-body' },
      ...chips,
      parts.players.length ? el('span', { className: 'it-arrow' }, '➜') : null,
      el('b', { className: 'it-res', style: { '--k': parts.players.length } }, ...parts.result.map((g) => el('span', {}, g))));
  }
  const cls = ['info-tile', parts ? null : 'text-only', parts?.keepText ? 'keep-text' : null, inToast ? 'in-toast' : null].filter(Boolean).join(' ');
  return el('div', { className: cls, title: n.text || '', dataset: { kind: n.kind || '' } }, head, body, el('div', { className: 'it-text' }, n.text || ''));
}
