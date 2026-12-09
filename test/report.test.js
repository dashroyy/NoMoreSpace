// Round 6: the game-over report and the night screen show, not tell. Big icons and one number
// per award, a two-word legend for the suspicion web, a Rematch row that stays on screen,
// and short labels at night (the long explanations moved into tooltips). Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const reveal = read('public/js/ui/reveal.js');
const night = read('public/js/ui/night.js');
const html = read('public/nms.html');
const css = read('public/css/report.css');

test('the report leads with the winners and keeps Rematch on screen', () => {
  assert.ok(reveal.includes("className: 'rs-winners'"), 'winners shown as a row of role icons');
  assert.ok(reveal.includes("className: 'row rs-actions'"));
  assert.ok(/\.rs-actions\s*\{[^}]*position:\s*sticky/.test(css), 'the action row sticks to the bottom');
  assert.ok(html.indexOf('/css/report.css') > html.indexOf('/css/retro.css'), 'report.css loads after retro.css so it wins');
});

test('awards are tiles with a big number, and the sentence only on tap', () => {
  assert.ok(reveal.includes("className: 'aw-stat'"));
  assert.ok(/\.award \.aw-why\s*\{[^}]*display:\s*none/.test(css));
  assert.ok(/\.award\.open \.aw-why\s*\{[^}]*display:\s*block/.test(css));
  assert.ok(reveal.includes("className: 'medals'"), 'award icons also sit on each player card');
});

test('no explanation paragraphs left on the report', () => {
  assert.ok(!reveal.includes('Every YES vote of the game, from voter to nominee. Green arrows'), 'web legend replaces the paragraph');
  assert.ok(reveal.includes("className: 'web-legend'"));
  assert.ok(reveal.includes("className: 'bet-chips'"));
});

test('the night screen uses short labels', () => {
  assert.ok(!/<span class="hint">Your drawing appears/.test(html));
  assert.ok(night.includes('`🌙 Ready ${count}`'));
  for (const line of night.match(/function nightNote[\s\S]*?\n}/)[0].match(/return '([^']*)'/g)) {
    assert.ok(line.length <= 60, `night note is short: ${line}`);
  }
});
