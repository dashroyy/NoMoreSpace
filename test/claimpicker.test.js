// Round 11: the claim picker is a picture grid. Role tiles bordered in the claimed role's team colour, a
// 🤥 chip instead of the hint sentence, ✏️ hides the note, tap/hover/focus peeks a role's ability, and the
// keyboard works (Tab, Enter, Space, Esc, C) without the HUD stealing keys. It never reads your real role.
// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../server/engine');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const social = read('public/js/ui/social.js');
const css = read('public/css/report.css');
const claims = social.slice(social.indexOf('// Claims'), social.indexOf('// Day log'));
// Round 12: the tile and the grid moved to roletiles.js (shared with the notebook and the role card's 🎭 tab)
const roletiles = read('public/js/ui/roletiles.js');

test('the picker is a grid of picture tiles in team colours', () => {
  assert.ok(claims.length > 500, 'found the Claims section');
  assert.ok(claims.includes('roleGrid(') && claims.includes('roleTile('), 'the picker uses the shared tiles');
  for (const s of ['claim-grid', 'claim-tile', "'🤥 Lies OK'", "'aria-pressed'", "'--tc'", 'store.data.types', '.color', 'claim-note-btn', "'aria-expanded'", 'claim-peek', 'claim-bar']) {
    assert.ok((claims + roletiles).includes(s), s);
  }
  // the send path is unchanged
  assert.ok(claims.includes("send('claim', { role: roleId, text })"));
  assert.ok(claims.includes('postClaim(pickedRole, text.value)'));
  assert.ok(claims.includes("postClaim(null, '')"), 'take back');
  assert.ok(claims.includes('maxLength: 60'));
});

test('the hint sentence is a tooltip now, not rendered text', () => {
  assert.ok(!claims.includes("className: 'hint'"));
  const at = claims.indexOf('You can lie!');
  assert.ok(at >= 0, 'the rule is still reachable');
  assert.ok(claims.includes('title: LIES_TEXT'), 'as the chip tooltip');
  assert.ok(claims.includes('drawPeek(LIES_TEXT)'), 'and in the peek strip on a tap');
});

test('picking updates tiles in place, and the keyboard stays inside the menu', () => {
  const setPick = claims.slice(claims.indexOf('function setPick('), claims.indexOf('\n}\n', claims.indexOf('function setPick(')));
  assert.ok(setPick.length > 50);
  assert.ok(!setPick.includes('renderClaimMenu'), 'no re-render on pick (keeps focus)');
  assert.ok(setPick.includes("sfx('blip')"));
  assert.ok(social.includes('initClaimKeys();'), 'bound once from initSocial');
  for (const s of ['stopPropagation', "'Escape'", "'Tab'", "'Enter'", "' '", "startsWith('Arrow')", "'focusin'", "'pointerover'"]) assert.ok(claims.includes(s), s);
  // the long-press peek was cut: a tap already picks AND peeks
  assert.ok(!claims.includes('contextmenu') && !claims.includes("'pointerdown'"));
});

test('hidden info: the picker never reads your real role, team or bluffs', () => {
  for (const src of [claims, roletiles]) {
    assert.ok(!/you\??\.(role|bluffs|believed|team)\b/.test(src));
    assert.ok(!src.includes('bluffs'));
    assert.ok(!src.includes('roleTeam') && !src.includes('.team'));
  }
  assert.ok(!roletiles.includes('.you') && !roletiles.includes('store.state'), 'the shared tiles read no game state at all');
});

test('the picker CSS: big tiles, sticky send bar, retro-safe highlight, reduced motion', () => {
  assert.ok(css.includes('button.claim-tile {'));
  assert.ok(css.includes('.claim-bar {') && css.includes('position: sticky'));
  assert.ok(css.includes('minmax(84px'));
  assert.ok(/button\.claim-tile\.on \{[^}]*box-shadow: inset/.test(css), 'the picked glow is inset (retro clip-path)');
  assert.ok(/button\.claim-tile \{[^}]*--edge: var\(--tc/.test(css), 'tiles use the retro --edge');
  assert.ok(/button\.claim-tile:focus-visible \{[^}]*outline-offset: -/.test(css));
  const reduced = css.slice(css.indexOf('/* ---------- the claim picker'));
  assert.ok(/@media \(prefers-reduced-motion: reduce\) \{[^}]*claim-tile/.test(reduced));
});

test('the server claim contract is unchanged: a 60-character note and a claim log line', () => {
  const g = new Game('TEST', { random: () => 0.5 });
  g.script = 'traitors';
  const deal = ['headtraitor', 'recruiter', 'seer', 'daggerbearer', 'guardian', 'loyalist', 'comms'];
  const p = deal.map((_, i) => g.addPlayer(`P${i}`));
  g.start(p[0].id, 0, { deal });
  g.setClaim(p[1].id, 'seer', 'x'.repeat(80));
  assert.strictEqual(g.claims[p[1].id].text.length, 60);
  assert.strictEqual(g.claims[p[1].id].role, 'seer');
  assert.ok(g.dayLog.some((e) => e.k === 'claim' && e.id === p[1].id && e.role === 'seer'));
  // nothing picked and no note = take it back
  g.setClaim(p[1].id, null, '');
  assert.strictEqual(g.claims[p[1].id], undefined);
});
