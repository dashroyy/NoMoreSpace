// Round 7: a lobby you can set up without reading. Hats and pets are picture tiles (name on
// hover), scripts are icon tiles, the team split is coloured chips, and the helper sentences
// moved into tooltips. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const lobby = read('public/js/ui/lobby.js');
const html = read('public/nms.html');
const css = read('public/css/nms-menu.css');

test('hats and pets are picture tiles with the name as a tooltip', () => {
  assert.ok(lobby.includes('look-tile'));
  assert.ok(/title: open \? name/.test(lobby), 'the name is the tooltip');
  assert.ok(/\.chip\.look-tile\s*\{[^}]*width:\s*48px/.test(css));
});

test('scripts are icon tiles and the team split is chips', () => {
  assert.ok(!/el\('small', \{\}, s\.tagline\)/.test(lobby), 'no tagline on script cards (it is in the tooltip)');
  assert.ok(lobby.includes('function teamChips('));
  assert.ok(/\.script-cards\s*\{\s*grid-template-columns:\s*1fr 1fr/.test(css));
});

test('helper sentences live in tooltips, not on screen', () => {
  assert.ok(!html.includes('<p class="hint">ARIA will work it into the story'));
  assert.ok(!html.includes('id="lobby-seat-hint"'));
  assert.ok(!html.includes('to show off your look.</p>'));
  for (const long of ['Hand-pick the roles (otherwise', 'Open to the public (strangers', 'Relaxed (long chats)']) assert.ok(!lobby.includes(long), long);
});
