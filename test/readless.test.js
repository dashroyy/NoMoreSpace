// Round 9: fewer sentences, more pictures. The top bar is icon chips with big numbers (the doom % counts up
// at dawn), dawn leads with big death tokens, the night action is "icon + VERB + slots", the rooms menu has
// task badges instead of rule paragraphs, and repeat toasts are gone. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../server/engine');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const main = read('public/js/main.js');
const hud = read('public/js/ui/hud.js');
const night = read('public/js/ui/night.js');
const rooms = read('public/js/ui/rooms.js');
const chat = read('public/js/ui/chat.js');
const session = read('public/js/ui/session.js');
const party = read('public/js/ui/party.js');
const html = read('public/nms.html');
const css = read('public/css/report.css');

test('the top bar is icon chips, and the doom % counts up at dawn instead of a toast', () => {
  assert.ok(hud.includes('function horizonStats('));
  for (const k of ['doom', 'alive', 'votes', 'pot', 'sick']) assert.ok(hud.includes(`'${k}'`) || hud.includes(`stat ${k}`), k);
  assert.ok(hud.includes('export function bumpDoom('));
  assert.ok(main.includes('bumpDoom(doomFrom, doomTo'));
  assert.ok(css.includes('.horizon .stat b'));
  assert.ok(css.includes('.horizon .doom-plus'));
});

test('dawn leads with big death tokens; the guess lands on them instead of a toast', () => {
  assert.ok(main.includes('function obitRow('));
  assert.ok(main.includes("className: 'obit-token'"));
  assert.ok(html.indexOf('id="story-deaths"') < html.indexOf('id="story-text"'), 'the deaths come before the joke');
  assert.ok(css.includes('-webkit-line-clamp'));
  assert.ok(!/toast\([^)]*Your guess was wrong this time/.test(session), 'no guess toast (it is a tooltip now)');
  assert.ok(session.includes('function markGuess('));
});

test('the night action is icon + VERB + slots, with the full rule behind ⓘ', () => {
  assert.ok(night.includes('act-strip'));
  assert.ok(night.includes('last-badge'));
  assert.ok(!/className: 'hint' \}, .*ARIA picks/.test(night), 'the "ARIA picks at random" line is a 🎲 chip now');
  const verbs = night.slice(night.indexOf('const ACTIONS'), night.indexOf('function actionFor')).match(/\['[^']+', '[A-Z ]+', /g) || [];
  assert.ok(verbs.length >= 40, `every night role has an action (${verbs.length})`);
  // every role with a sentence also has a picture
  const sentences = night.slice(night.indexOf('const INSTRUCTIONS'), night.indexOf('const ACTIONS')).match(/^ {2}([a-z]+):/gm).map((s) => s.trim().slice(0, -1));
  const pictured = night.slice(night.indexOf('const ACTIONS'), night.indexOf('function actionFor'));
  for (const r of sentences) if (r !== 'leech') assert.ok(pictured.includes(`  ${r}: [`), `${r} has an action strip`);
});

test("a not-twice ability is told last night's pick, so that tile is greyed out", () => {
  const g = new Game('TEST', { random: () => 0.5 });
  g.script = 'traitors';
  const deal = ['headtraitor', 'recruiter', 'seer', 'daggerbearer', 'guardian', 'loyalist', 'comms'];
  const p = deal.map((_, i) => g.addPlayer(`P${i}`));
  g.start(p[0].id, 0, { deal });
  const guardian = g.players.find((x) => x.role === 'guardian');
  const prompt = g.promptFor(guardian);
  assert.ok(prompt && 'lastPick' in prompt);
  guardian.lastPick = p[5].id;
  assert.strictEqual(g.promptFor(guardian).lastPick, p[5].id);
  // roles without the rule are not told anything extra
  const seer = g.players.find((x) => x.role === 'seer');
  assert.strictEqual(g.promptFor(seer)?.lastPick, undefined);
});

test('the rooms menu shows tasks, not rules; teleporting adds no chat line', () => {
  assert.ok(rooms.includes('room-task'));
  assert.ok(!rooms.includes('Teleported to'));
  const rule = rooms.split('\n').filter((l) => l.includes('Only people in the same room can hear your chat.'));
  assert.ok(rule.length === 1 && rule[0].includes('title:'), 'the rule is only a tooltip');
  assert.ok(!chat.includes('Press M (🚀 Rooms) to teleport to someone, then chat.'));
});

test('no repeat toasts: the 10-second warning is the countdown turning red', () => {
  assert.ok(!party.includes('Wrap it up!'));
  assert.ok(party.includes("'cd-next'") || party.includes('cd-next'));
  assert.ok(main.includes('const repeats ='), 'log lines already shown on screen are not toasted again');
});

// review fixes
test('dawn counts up from the pre-night doom %, so the nightly step shows even when nobody died', () => {
  assert.ok(hud.includes('export function shownDoom('));
  assert.ok(/state\.phase === 'night' && heldDoom != null/.test(hud), 'the % is held through the night');
  assert.ok(main.includes('shownDoom() ??'));
});

test('initials take a whole emoji, not half of one', () => {
  assert.ok(main.includes("([...p.name.trim()][0] || '?').toUpperCase()"));
  assert.ok(!main.includes('p.name[0].toUpperCase()'));
});

test("the Peacekeeper's 'was a good player' line is still toasted (only the plain airlock line repeats the card)", () => {
  assert.ok(main.includes('l.text === `${duskName} is airlocked.`'));
  assert.ok(!main.includes("(l.kind === 'death' || l.kind === 'vote') && (l.text.startsWith(`${duskName} is airlocked`)"));
});

test("the Parasite's right guess shows 🔮 but no +1 (its guesses never score)", () => {
  const g = new Game('TEST', { random: () => 0.5 });
  const p = ['A', 'B', 'C'].map((n) => g.addPlayer(n));
  g.night = 2;
  g.deathGuesses = { [p[0].id]: p[2].id, [p[1].id]: p[2].id };
  g.scoreDeathGuesses([{ id: p[2].id }], p[1].id);
  assert.strictEqual(g.lastGuess[p[0].id].scored, true);
  assert.strictEqual(g.lastGuess[p[1].id].correct, true);
  assert.strictEqual(g.lastGuess[p[1].id].scored, false);
  assert.ok(session.includes("g.scored ? el('div', { className: 'guess-plus' }, '+1') : null"));
});
