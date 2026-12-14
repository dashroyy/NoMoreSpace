// Round 11 review fixes. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');

// review fixes
test('the lobby still hides the top bar, ring panel, action bar and minimap', () => {
  const style = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public/css/style.css'), 'utf8');
  assert.ok(style.includes('body.screen-lobby .minimap { display: none !important; }'));
  assert.ok(/body\.screen-lobby \.topbar,\s*body\.screen-lobby #ring-panel,\s*body\.screen-lobby \.actionbar,\s*body\.screen-lobby \.minimap \{ display: none !important; \}/.test(style));
});

test('a finished task cannot be shaken red or have its pips un-lit by a late key press', () => {
  const tasks = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public/js/ui/tasks.js'), 'utf8');
  assert.ok(tasks.includes('if (finished) return; // (a late press after ✅)'));
  assert.ok(tasks.includes('if (n === lit || locked) return;'));
});

test("the last-words ring's full length comes from the phase start, so a reconnect shows the time already used", () => {
  const fs = require('node:fs');
  const p = require('node:path');
  const lw = fs.readFileSync(p.join(__dirname, '..', 'public/js/ui/lastwords.js'), 'utf8');
  assert.ok(lw.includes('state.phaseEndsAt - state.phaseStartedAt'));
  const { Game } = require('../server/engine');
  const g = new Game('TEST', { random: () => 0.5 });
  const ps = ['A', 'B', 'C', 'D', 'E'].map((n) => g.addPlayer(n));
  g.start(ps[0].id, 1000);
  const v = g.viewFor(ps[0].id);
  assert.strictEqual(v.phaseStartedAt, g.phaseStartedAt);
});

test('the recap stays left of the dawn cloud on desktop and pushes it down by its real height on phones', () => {
  const fs = require('node:fs');
  const p = require('node:path');
  const css = fs.readFileSync(p.join(__dirname, '..', 'public/css/report.css'), 'utf8');
  const party = fs.readFileSync(p.join(__dirname, '..', 'public/js/ui/party.js'), 'utf8');
  assert.ok(css.includes('max-width: clamp(240px, calc(50vw - 330px), 320px)'));
  assert.ok(css.includes('var(--recap-bottom, 132px)'));
  assert.ok(party.includes('function measureRecap()'));
});

// round 12 review fixes
test('round 12: keyboard stays inside last-chance cards and door/whisper cards', () => {
  const fs = require('node:fs');
  const p = require('node:path');
  const read = (f) => fs.readFileSync(p.join(__dirname, '..', f), 'utf8');
  assert.ok(read('public/js/ui/chat.js').includes("'#modal, #wish, #offer, #jackpot, #door-card, #whisper-card'"));
  assert.ok(read('public/js/ui/hud.js').includes("['wish', 'offer', 'jackpot'].some((id) => $(id) && !$(id).hidden)"));
  const wish = read('public/js/ui/wish.js');
  assert.ok(wish.includes('.wish-pick[data-id="${CSS.escape(hadPick)}"]'));
});

test('round 12: the timeout rule is readable behind a tap on every last-chance card', () => {
  const fs = require('node:fs');
  const p = require('node:path');
  const read = (f) => fs.readFileSync(p.join(__dirname, '..', f), 'utf8');
  assert.ok(read('public/js/ui/wish.js').includes('If the 🎲 ring runs out, the pie flies at a random player.'));
  assert.ok(read('public/js/ui/offer.js').includes('If the ✋ ring runs out, that counts as a refusal.'));
  assert.ok(read('public/js/ui/jackpot.js').includes('counts as ❤️ LIVE.` }]'));
});

test('round 12: a ring first drawn mid-pause uses the pause start, which the server sends', () => {
  const fs = require('node:fs');
  const p = require('node:path');
  for (const f of ['wish', 'offer', 'jackpot']) {
    assert.ok(fs.readFileSync(p.join(__dirname, '..', `public/js/ui/${f}.js`), 'utf8').includes('(store.state.paused && store.state.pausedAt) || serverNow()'), f);
  }
  assert.ok(fs.readFileSync(p.join(__dirname, '..', 'server/engine.js'), 'utf8').includes('pausedAt: this.pausedRemaining != null ? this.pausedAt : null'));
});
