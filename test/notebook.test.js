// Round 12: the notebook (R → 🗒️) is pictures. Each row is a player token, a big role button that opens the shared
// role tiles (roletiles.js) under that row, ONE trust face you tap to cycle ❔ → 😇 → 😈 → ❔, and a ✏️ note. The
// seat badges on the bridge table are bigger. It only ever reads public data, and nothing leaves this browser.
// Also: Enter on a focused button inside the role card or a dialog clicks it (the chat no longer grabs it).
// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('Enter on a button in the role card or a dialog is not grabbed by the chat', () => {
  const chat = read('public/js/ui/chat.js');
  const line = chat.split('\n').find((l) => l.includes("e.key === 'Enter'") && l.includes('closest'));
  assert.ok(line, 'found the chat Enter handler');
  for (const id of ['#modal', '#wish', '#offer', '#jackpot']) assert.ok(line.includes(id), id);
});

const notebook = read('public/js/ui/notebook.js');
const roletiles = read('public/js/ui/roletiles.js');
const rolecard = read('public/js/ui/rolecard.js');
const css = read('public/css/report.css');
function nbCss() {
  const start = css.indexOf('Round 12: the notebook');
  assert.ok(start > 0, 'report.css has the notebook section');
  assert.strictEqual(css.slice(start - 14, start), '/* ---------- ', 'it starts its own section');
  const next = css.indexOf('/* ----------', start);
  return css.slice(start, next < 0 ? undefined : next);
}

test('the notebook is pictures: shared role tiles, one trust face, player tokens (no dropdown)', () => {
  for (const s of ["'select'", "'optgroup'", "'option'", "el('select'"]) assert.ok(!notebook.includes(s), `no ${s}`);
  for (const s of ['roleTile(', 'roleGrid(', 'ROLE_TYPES', "'aria-expanded'", 'NEXT', 'nb-face', "replay(b, 'pop')", 'playerToken(', "sfx('blip')", 'nb-pick', 'nb-claimed', 'CSS.escape']) {
    assert.ok(notebook.includes(s), s);
  }
  assert.ok(notebook.includes("from './roletiles.js'"));
  // the saved shape is unchanged, so old notebooks still load
  assert.ok(notebook.includes("const PREFIX = 'nms-notebook:'"));
  assert.ok(notebook.includes('`${PREFIX}${s.code}:${s.you.id}`'));
  for (const k of ['{ role: id }', '{ trust: next }', '{ text: e.target.value.trim() }']) assert.ok(notebook.includes(k), k);
});

test('the trust face cycles ❔ → 😇 → 😈 → ❔ and updates in place', () => {
  const m = notebook.match(/const NEXT = (\{[^}]*\})/);
  assert.ok(m, 'NEXT map');
  const NEXT = Function(`return ${m[1]}`)();
  let t = '';
  const seen = [];
  for (let i = 0; i < 3; i++) seen.push((t = NEXT[t]));
  assert.deepStrictEqual(seen, ['good', 'evil', '']);
  const face = notebook.slice(notebook.indexOf("className: `nb-face"), notebook.indexOf('faceOf(trust));'));
  assert.ok(face.includes('onChange?.(false)'), 'only the seat badge redraws');
  assert.ok(!face.includes('onChange?.()'), 'no whole-card rebuild on a face tap');
  // the note never rebuilds the card either (a tap that blurs the input must not be lost)
  const text = notebook.slice(notebook.indexOf("className: 'nb-text'"), notebook.indexOf('let picker'));
  assert.ok(text.includes('update(p.id, { text: e.target.value.trim() }, null)') && text.includes('onChange?.(false)'));
});

test('open state lives in module scope and resets on a fresh open', () => {
  assert.ok(/^let openPick = null, refocus = null, onlyOpen = false;/m.test(notebook));
  assert.ok(notebook.includes("if (!document.querySelector('#modal-body .notebook'))"));
  const clear = notebook.slice(notebook.indexOf('export function clearNotebook'), notebook.indexOf('function update('));
  assert.ok(clear.includes('openPick = null'));
  // the 🔒 rule is tappable (phones have no tooltips), not a title only
  assert.ok(notebook.includes('nb-only') && notebook.includes('nb-say') && notebook.includes('Only you can see this.'));
});

test('hidden info: the notebook and the shared tiles never read your role, team or lies', () => {
  for (const src of [notebook, roletiles]) {
    assert.ok(!/you\??\.(role|bluffs|believed|team|evilTeam)\b/.test(src));
    assert.ok(!src.includes('bluffs'));
    assert.ok(!src.includes('.team') && !src.includes('roleTeam') && !src.includes('truthful'));
  }
  // the 📣 marker uses the public claims only
  assert.ok(notebook.includes('state.claims?.[p.id]?.role'));
});

test('the role card keeps an open grid (and the focused tile) through server re-renders and redraws only the badge on a face tap', () => {
  const refresh = rolecard.slice(rolecard.indexOf('export function refreshRoleCard'), rolecard.indexOf('function render()'));
  // (review fix: a focused grid no longer freezes the card; the redraw puts focus back on the same row + role)
  assert.ok(!refresh.includes("a.closest('.nb-pick')"));
  assert.ok(refresh.includes("n.closest('[data-id]')?.dataset.id"));
  assert.ok(rolecard.includes('const keep = focusKey(document.activeElement);'));
  assert.ok(refresh.includes("'input, select, textarea'"));
  assert.ok(rolecard.includes('const onNotebookChange = (redraw = true) =>'));
  assert.ok(rolecard.includes("if (redraw && current === 'notebook') render();"));
});

test('the notebook CSS: big face with inset rings, bigger dashed seat badges, no re-pop in the modal', () => {
  const sec = nbCss();
  const badge = sec.match(/\.seat \.nb-badge \{([^}]*)\}/);
  assert.ok(badge, 'seat badge rule');
  const px = (k) => Number((badge[1].match(new RegExp(`(?:^|[ ;])${k}: (\\d+)px`)) || [])[1]);
  assert.ok(px('min-width') >= 24 && px('height') >= 24, 'at least 24px');
  assert.ok(badge[1].includes('dashed'));
  for (const t of ['good', 'evil']) assert.ok(new RegExp(`button\\.nb-face\\.${t} \\{[^}]*box-shadow: inset`).test(sec), `${t} ring is inset`);
  assert.ok(/button\.nb-face \{[^}]*clip-path: none/.test(sec), 'the round face drops the retro clip-path');
  assert.ok(/#modal-body button\.claim-tile\.on \{ animation: none/.test(sec));
  assert.ok(/button\.nb-role:focus-visible[^{]*\{[^}]*outline-offset: -/.test(sec), 'focus ring inside the clip-path');
  assert.ok(sec.includes('text-transform: none'));
  assert.ok(sec.includes('@media (max-width: 640px)'));
  assert.ok(/@media \(prefers-reduced-motion: reduce\) \{[^}]*nb-face\.pop \{ animation: none/.test(sec));
  assert.ok(!sec.includes('infinite'));
});
