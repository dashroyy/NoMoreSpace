// Round 11: the action bar. Ready is ⏭️ + a big "3/8" over a fill bar (the phase phrase and the rule live in
// the tooltip), and the floating "press E" pill is gone: 🛠️ Use, with the console's room icon, is the one
// task target, last in the bar. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('public/nms.html');
const hud = read('public/js/ui/hud.js');
const main = read('public/js/main.js');
const util = read('public/js/util.js');
const css = read('public/css/report.css');

// hud.js imports browser modules, so lift the pure helper out of the source and run it on its own
function loadReadyTally() {
  const start = hud.indexOf('export function readyTally(');
  assert.ok(start >= 0, 'hud.js exports readyTally');
  const end = hud.indexOf('\n}', start);
  const src = hud.slice(start, end + 2).replace('export function', 'function');
  return new Function(`${src}\nreturn readyTally;`)();
}

test('Ready is ⏭️ + a count over a fill bar; the pill is gone and Use sits in the bar', () => {
  assert.ok(html.includes('id="btn-ready"'));
  assert.ok(html.includes('class="rd-bar"'));
  assert.ok(!html.includes('id="use-prompt"'), 'no floating use pill');
  const nav = html.slice(html.indexOf('<nav class="actionbar">'), html.indexOf('</nav>'));
  assert.ok(nav.includes('id="btn-use"'), 'btn-use is inside the action bar');
  assert.ok(nav.includes('class="use-ico"'));
  // no stale use-prompt anywhere (a leftover listener would throw in initHud)
  assert.ok(!hud.includes("$('use-prompt')"));
  for (const f of ['public/css/style.css', 'public/css/retro.css', 'public/css/readable.css']) assert.ok(!read(f).includes('use-prompt'), f);
});

test('the shortcuts and click paths still work, and the tooltip keeps the rule', () => {
  assert.ok(hud.includes("k === 'e' && !$('btn-use').hidden"));
  assert.ok(hud.includes("$('btn-ready').addEventListener('click'"));
  assert.ok(hud.includes("$('btn-use').addEventListener('click', onUse)"));
  assert.ok(hud.includes("'--rd'"));
  assert.ok(!hud.includes("setProperty('--fill'"), 'never the retro --fill variable');
  assert.ok(/READY_LABEL\[state\.phase\]\}: \$\{have\} of \$\{need\} ready/.test(hud), 'the phase phrase lives in the tooltip');
  assert.ok(hud.includes("setAttribute('aria-label', tip)"));
  assert.ok(hud.includes('ROOM_ICONS[task.room]'));
  assert.ok(hud.includes('TASK_LOOK[taskId]?.icon'), 'the Use button shows the task header icon');
  assert.ok(main.includes('onNearTask: (taskId) => setUsePrompt(taskId)'));
  assert.ok(util.includes('export function replay('));
  assert.ok(hud.includes("replay(readyBtn, 'bump')") && hud.includes("replay(b, 'pop')"));
});

test('the bar CSS: fill, inset glows only, reduced motion', () => {
  assert.ok(css.includes('#btn-ready .rd-bar i'));
  assert.ok(css.includes('var(--rd'));
  assert.ok(css.includes('#btn-use {'));
  assert.ok(!/#btn-(use|ready)[^{]*\{[^}]*box-shadow:\s*0 0/.test(css), 'no outer glow (the retro clip-path hides it)');
  assert.ok(!/@keyframes use-glow[^}]*box-shadow:\s*0 0/.test(css));
  const section = css.slice(css.indexOf('/* ---------- the action bar (hud.js)'));
  assert.ok(/@media \(prefers-reduced-motion: reduce\) \{\s*#btn-use/.test(section), 'reduced motion stops the Use glow');
});

test('readyTally counts connected players only and never shows more than needed', () => {
  const readyTally = loadReadyTally();
  const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, connected: id !== 'd' }));
  // d is ready but disconnected; c is away (afk) and counts; a is in both lists once
  assert.deepStrictEqual(readyTally({ players, ready: ['a', 'd'], afk: ['a', 'c'], readyNeeded: 3 }), { have: 2, need: 3 });
  // a stale extra id cannot push it past the need
  assert.deepStrictEqual(readyTally({ players, ready: ['a', 'b', 'c'], afk: ['c'], readyNeeded: 2 }), { have: 2, need: 2 });
  assert.deepStrictEqual(readyTally({}), { have: 0, need: 0 });
});
