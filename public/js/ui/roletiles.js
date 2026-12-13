// One role tile, one role grid: the picture look shared by the claim picker (social.js), the notebook's role
// picker (notebook.js) and the role card's 🎭 Roles tab (rolecard.js). The look is the global `.claim-grid` /
// `button.claim-tile` CSS in report.css; callers only add modifier classes.
// Hidden info: it draws ONLY public data (the script's roles, their abilities, the type colours). It never reads
// the viewer's real role, believed role, suggested lies or side, so it looks the same on every screen.
import { el } from '../util.js';
import { store, scriptRoleIds } from '../store.js';

export const ROLE_TYPES = ['crew', 'drifter', 'saboteur', 'parasite'];

// button.claim-tile > span.ico + b(name) [+ extra]. Bordered in the role's type colour (--tc).
export function roleTile(id, { on = false, className = '', title = null, extra = null, onclick = null, attrs = {} } = {}) {
  const r = store.data.roles[id];
  return el('button', {
    type: 'button',
    className: `claim-tile${on ? ' on' : ''}${className ? ` ${className}` : ''}`,
    dataset: { role: id },
    'aria-pressed': String(!!on),
    title: title ?? `${r.name}: ${r.ability}`,
    style: { '--tc': store.data.types[r.type]?.color },
    onclick,
    ...attrs,
  }, el('span', { className: 'ico' }, r.icon), el('b', {}, r.name), extra);
}

// div.claim-grid of one type's tiles on this script, or null when the script has none of that type.
export function roleGrid(type, tile) {
  const ids = scriptRoleIds(type);
  if (!ids.length) return null;
  const t = store.data.types[type];
  return el('div', { className: 'claim-grid', role: 'group', 'aria-label': t?.name || type, style: { '--tc': t?.color } }, ...ids.map(tile));
}
