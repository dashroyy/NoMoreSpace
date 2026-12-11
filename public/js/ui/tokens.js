// A player as a picture: a suit-coloured circle with their initial (and an optional badge), then their name.
// One look for every place that names players in pictures: info-note tiles, the role card's evil team and the
// ghost tiles. (The dawn obituary and the night act-token keep their own bigger looks.)
import { el } from '../util.js';
import { suitHex } from '../store.js';

// The first letter of a name, as a whole character (an emoji, not half of one).
export function initial(name) {
  return ([...String(name || '?').trim()][0] || '?').toUpperCase();
}

// Dark letters on light suits, light letters on dark ones.
export function inkFor(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16) || 0;
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 150 ? '#0b0d18' : '#ffffff';
}

// span.ptok > i(suit, initial, em badge) + b(name). p is a state.players entry; badge is an emoji or null.
export function playerToken(p, { badge = null, small = false, className = '' } = {}) {
  const hex = suitHex(p);
  return el('span', { className: `ptok${small ? ' small' : ''}${className ? ` ${className}` : ''}`, dataset: { id: p?.id || '' } },
    el('i', { style: { background: hex, color: inkFor(hex) } }, initial(p?.name), badge ? el('em', {}, badge) : null),
    el('b', {}, p?.name || '?'));
}
