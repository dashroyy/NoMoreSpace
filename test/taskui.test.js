// Round 11: the task mini-games introduce themselves with a picture (icon + 2-3 words + pips, or a hold ring)
// instead of a sentence; a miss shakes the box red with a ✖ chip; the sentence is behind ❔. The overlay is
// the same for every role and for ghosts. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { TASKS } = require('../server/tasks');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const look = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'ui', 'tasklook.js')).href);
const tasks = read('public/js/ui/tasks.js');
const css = read('public/css/report.css');

test('every task has a look: an icon, at most 3 words, pips or a hold time, and its old sentence', async () => {
  const { TASK_LOOK, missText } = await look();
  assert.deepStrictEqual(Object.keys(TASK_LOOK).sort(), Object.keys(TASKS).sort());
  for (const [id, l] of Object.entries(TASK_LOOK)) {
    assert.ok(l.icon, id);
    const n = l.words.trim().split(/\s+/).length;
    assert.ok(n >= 1 && n <= 3, `${id}: "${l.words}" is ${n} words`);
    assert.ok((l.pips > 0) !== (l.hold > 0), `${id}: pips or hold, not both`);
    if (id === 'plants') assert.strictEqual(l.tip, null, 'plants uses the theme sentence');
    else assert.ok(typeof l.tip === 'string' && /[.!]$/.test(l.tip), `${id} keeps its sentence`);
  }
  assert.strictEqual(TASK_LOOK.signal.hold, 1.2);
  assert.strictEqual(TASK_LOOK.telescope.hold, 1.0);
  assert.ok(TASK_LOOK.noodles.faces, 'the noodles pips are the recipe');
  assert.strictEqual(missText(false), '✖');
  assert.strictEqual(missText(true), '✖ ↺');
  assert.ok(!/^\s*import\b/m.test(read('public/js/ui/tasklook.js')), 'tasklook.js has no imports');
});

test('tasks.js draws the header and no sentences; misses shake and show a chip', () => {
  assert.ok(!tasks.includes('status.textContent'));
  assert.ok(!tasks.includes("const status = el('div', { className: 'hint' })"));
  assert.ok(!tasks.includes('Calibrated:') && !tasks.includes('LOCKING'), 'no text drawn on the canvases');
  for (const s of ["'tk-bad'", "ghost tk-q'", "'tk-head'", "'tk-ring dial'", 'replay(box', 'missText(reset)', "fail('The cat dodged", 'ui.faces(recipe)', 'themeInfo().plants']) assert.ok(tasks.includes(s), s);
  assert.ok((tasks.match(/ui\.ring\(/g) || []).length >= 2, 'the hold tasks fill the ring');
  assert.ok(tasks.includes("sfx('buzz')"), 'the miss sound is the same buzz');
  assert.ok(tasks.includes('box.isConnected'), 'chip timers survive the modal closing');
  // the hold times come from the look table (the ring and the rule agree)
  assert.ok(tasks.includes('TASK_LOOK.signal.hold') && tasks.includes('TASK_LOOK.telescope.hold'));
  // a reset miss says so: core, course and noodles start again; thrusters only at zero
  assert.strictEqual((tasks.match(/, true\);/g) || []).length, 3);
  assert.ok(tasks.includes('hits === 0);'));
  // hidden info: the overlay reads nothing about the player
  assert.ok(!/you\??\.(role|team)|\bteam\b|store\.state/.test(tasks));
});

test('the Use button shows the same icon as the task header', () => {
  const hud = read('public/js/ui/hud.js');
  assert.ok(hud.includes("import { TASK_LOOK } from './tasklook.js'"));
  assert.ok(hud.includes('TASK_LOOK[taskId]?.icon'));
});

test('report.css: header, pips, ring, shake, inset button glow, reduced motion', () => {
  const from = css.indexOf('/* ---------- task mini-games (tasks.js)');
  assert.ok(from > 0);
  const block = css.slice(from);
  for (const s of ['.tk-head', '.tk-pips i.on', '.tk-ring', '@keyframes tk-shake', '.tk-pips.faces', 'padding-right: 44px']) assert.ok(block.includes(s), s);
  assert.ok(/\.tk-box\.tk-bad \.task-btn \{ box-shadow: inset/.test(block), 'buttons are clip-pathed in retro: the glow is inset');
  assert.ok(/@media \(prefers-reduced-motion: reduce\) \{[^}]*tk-bad/.test(block));
  assert.ok(!block.includes('.modal-box'), 'the shake is on .tk-box, not the modal box');
});
