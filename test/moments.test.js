// Round 11: big moments are pictures, not toasts. Last words get a draining ring around the speaker's
// token (and "🎤 Your turn!" for the speaker), the launch and the rematch get title cards instead of
// sentence toasts, and the practice toast is a few icons. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../server/engine');
const { SCRIPTS } = require('../server/scripts');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const main = read('public/js/main.js');
const lw = read('public/js/ui/lastwords.js');
const party = read('public/js/ui/party.js');
const session = read('public/js/ui/session.js');
const css = read('public/css/report.css');

test('last words: a ring in onState instead of the 9-second toast', () => {
  assert.ok(!main.includes('15 seconds for your last words'));
  assert.ok(main.includes("import { renderLastWords } from './ui/lastwords.js'"));
  assert.ok(main.includes('renderLastWords(state)'));
  // it lives in onState (which also runs on a reconnect), not in onPhaseChange (which returns early)
  const onPhase = main.slice(main.indexOf('function onPhaseChange('));
  assert.ok(!onPhase.includes('renderLastWords('));
  assert.ok(main.includes("titleCard(`🎤 ${who?.name || '…'}`, 'Last words'"), 'the title card stays');
  assert.ok(main.includes("sfx('drumroll')"), 'the drumroll stays');
});

test('lastwords.js: a draining dial around the token, "Your turn" for the speaker, phones tap to type', () => {
  for (const s of ["'🎤 Your turn!'", 'playerToken(', "'--p'", 'phaseEndsAt', 'pausedRemaining', 'serverNow()', 'clearInterval(tick)']) assert.ok(lw.includes(s), s);
  assert.ok(/el\('button'[^\n]*lw-you[^\n]*onclick: openChat/.test(lw), 'Your turn is a button that opens the chat');
  // the automatic focus is desktop only (no phone keyboard popping up)
  const auto = lw.split('\n').find((l) => l.includes('openChat();') && l.includes('if ('));
  assert.ok(auto && auto.indexOf('!isTouch()') >= 0 && auto.indexOf('!isTouch()') < auto.indexOf('openChat();'));
  // hidden info: nothing about roles or teams
  assert.ok(!/\b(role|roles|team|evil|unmask|believed|bluffs)\b/i.test(lw.replace(/^\/\/.*$/gm, '')), 'no role/team identifiers');
});

test('the launch and the rematch are title cards, and their log lines are not toasted', () => {
  assert.ok(main.includes('const carded ='));
  assert.ok(main.includes('scriptInfo(state.script).intro'));
  assert.ok(main.includes('/^Round \\d+! /'));
  assert.ok(main.includes('const repeats ='));
  assert.ok(main.includes('!carded(line)'));
  const night = main.slice(main.indexOf("case 'night':"), main.indexOf("case 'dawn':"));
  assert.ok(night.includes("prev?.phase === 'lobby'") && night.includes('LAUNCHED') && night.includes('systemLine('));
  assert.ok(party.includes('titleCard(`🔁 ROUND ${state.round}`'));
  assert.ok(!party.includes('phaseBanner(`🔁 Round'));
  assert.ok(party.includes("import { titleCard } from './hud.js'"));
});

test('the practice toast is a few icons', () => {
  assert.ok(session.includes("'🎓 Practice · 🤖×6'"));
  assert.ok(!session.includes('six robot'));
});

test('report.css: the shared dial, the ring, the bubble moves under it, the minimap makes room', () => {
  for (const s of ['.dial {', '.lw-ring', '.lw-dial', 'body.phase-lastwords .story', 'body.phase-lastwords .minimap', 'button.lw-you { pointer-events: auto']) assert.ok(css.includes(s), s);
  const block = css.slice(css.indexOf('/* ---------- Round 11: last-words ring'));
  // short screens put the bubble back, or it is pushed off a landscape phone
  assert.ok(/@media \(max-height: 560px\) \{[^@]*\.lw-ring[^@]*body\.phase-lastwords \.story \{ top: 18%/.test(block));
  assert.ok(/@media \(prefers-reduced-motion: reduce\) \{[^}]*lw-ring/.test(block));
});

test('the server strings the client filter matches: every script has an intro, the rematch says "Round n! "', () => {
  for (const [id, s] of Object.entries(SCRIPTS)) {
    assert.ok(typeof s.intro === 'string' && s.intro.length > 0, id);
    assert.ok(s.icon && s.name, id);
  }
  const g = new Game('TEST', { random: () => 0.5 });
  const deal = ['parasite', 'hacker', 'engineer', 'comms', 'scanner', 'medic', 'marine'];
  const p = deal.map((_, i) => g.addPlayer(`P${i}`));
  g.start(p[0].id, 0, { deal });
  assert.ok(g.log.some((l) => l.kind === 'system' && l.text === SCRIPTS[g.script].intro), 'the launch intro is a system line');
  g.endGame(p[0].id, 'crew', 5000);
  g.rematch(p[0].id, 6000);
  const last = g.log.at(-1);
  assert.strictEqual(last.kind, 'system');
  assert.match(last.text, /^Round \d+! /);
});
