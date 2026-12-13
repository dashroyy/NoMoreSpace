// Round 11: "Previously on No More Space…" is a strip of picture beats (tokens, 🚪 ✋n, 🔫, 📣 + role icons),
// built by a pure recapBeats() from yesterday's PUBLIC day log. Last night's deaths are not repeated (the dawn
// shows them as big tokens). Short landscape phones wait for roam; nothing is centred with transform.
// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Game } = require('../server/engine');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const glyphs = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'ui', 'glyphs.js')).href);

const D = 3; // today; yesterday is day 2
const ev = (k, extra = {}, day = D - 1, phase = 'roam') => ({ k, day, phase, ...extra });

test('(a) no dawn beat, and nobody on the dawn tokens shows up twice', async () => {
  const { recapBeats } = await glyphs();
  const log = [
    ev('poison', { id: 'A' }, D - 1, 'dusk'),
    ev('poison', { id: 'C' }, D - 1, 'dusk'),
    { k: 'dawn', deaths: ['A', 'B'], day: D, phase: 'night' },
  ];
  const beats = recapBeats(log, D);
  assert.ok(!beats.some((b) => b.k === 'dawn'));
  assert.ok(!beats.some((b) => (b.ids || []).includes('A') || (b.ids || []).includes('B')));
  assert.deepStrictEqual(beats.map((b) => [b.k, b.cause, b.ids[0]]), [['death', 'poison', 'C']]);
  // a night-phase leech death stays out (the dawn story covers the night)
  assert.strictEqual(recapBeats([ev('leech', { id: 'Z', host: 'Y' }, D - 1, 'night')], D).length, 0);
  // the Stargazer: only a good target dies
  assert.deepStrictEqual(recapBeats([ev('star', { a: 'S', t: 'T', good: true }), ev('star', { a: 'S', t: 'U', good: false })], D).map((b) => [b.icon, b.ids[0]]), [['🌠', 'T']]);
});

test('(b) other days are ignored', async () => {
  const { recapBeats } = await glyphs();
  const log = [ev('airlock', { id: 'X', votes: 4 }, D - 2), ev('airlock', { id: 'Y', votes: 4 }, D), ev('noexec', {}, D - 1, 'dusk')];
  assert.deepStrictEqual(recapBeats(log, D).map((b) => b.k), ['noexec']);
  assert.strictEqual(recapBeats(log, D)[0].badge, '🤷');
});

test('(c) one claims beat, first, the latest claim per player, newest last, at most 3', async () => {
  const { recapBeats } = await glyphs();
  const log = [ev('claim', { id: 'A', role: 'X' }), ev('claim', { id: 'B', role: 'Z' }), ev('claim', { id: 'A', role: 'Y' }), ev('noexec', {}, D - 1, 'dusk')];
  const beats = recapBeats(log, D);
  assert.strictEqual(beats.filter((b) => b.k === 'claims').length, 1);
  assert.strictEqual(beats[0].k, 'claims');
  assert.deepStrictEqual(beats[0].claims, [{ id: 'B', role: 'Z' }, { id: 'A', role: 'Y' }]);
  const many = ['P', 'Q', 'R', 'S', 'T'].map((id) => ev('claim', { id, role: 'seer' }));
  assert.deepStrictEqual(recapBeats(many, D)[0].claims.map((c) => c.id), ['R', 'S', 'T']);
});

test('(d) airlock carries the votes, and unmask only when the server set it', async () => {
  const { recapBeats } = await glyphs();
  const [plain] = recapBeats([ev('airlock', { id: 'A', votes: 5, unmask: null }, D - 1, 'dusk')], D);
  assert.deepStrictEqual(plain, { k: 'airlock', icon: '🚪', ids: ['A'], votes: 5, unmask: null });
  const [cloak] = recapBeats([ev('airlock', { id: 'A', votes: 3, unmask: 'traitor' }, D - 1, 'dusk')], D);
  assert.strictEqual(cloak.unmask, 'traitor');
  // the engine logs the airlock after the kill clears the block (votes 0): the biggest vote against them that day fills in
  const [filled] = recapBeats([ev('vote', { t: 'A', votes: 3 }, D - 1, 'nominations'), ev('vote', { t: 'A', votes: 6 }, D - 1, 'nominations'), ev('vote', { t: 'A', votes: 9 }, D - 2), ev('airlock', { id: 'A', votes: 0 }, D - 1, 'dusk')], D);
  assert.strictEqual(filled.votes, 6);
  const [fried] = recapBeats([ev('sentinel', { id: 'B', votes: 0 }, D - 1, 'nominations')], D);
  assert.deepStrictEqual([fried.k, fried.icon, fried.badge], ['sentinel', '⚡', '💀']);
});

test('(e) survivors of the airlock get their cause badge', async () => {
  const { recapBeats } = await glyphs();
  const want = { net: '🤸', jam: '🤝', rigged: '🔧', 'leech-hold': '🩸' };
  for (const [k, badge] of Object.entries(want)) {
    const [b] = recapBeats([ev(k, { id: 'A', votes: 4 }, D - 1, 'dusk')], D);
    assert.deepStrictEqual([b.k, b.cause, b.icon, b.badge, b.votes], ['survive', k, '🚪', badge, 4], k);
  }
});

test('(f) a shot: 💀 on a hit, 💨 on a miss', async () => {
  const { recapBeats } = await glyphs();
  const beats = recapBeats([ev('shot', { a: 'G', t: 'H', hit: true }), ev('shot', { a: 'G', t: 'I', hit: false })], D);
  assert.deepStrictEqual(beats.map((b) => [b.ids.join('>'), b.badge, b.hit]), [['G>H', '💀', true], ['G>I', '💨', false]]);
});

test('(g) at most 5 beats: the claims beat drops first, the dusk beat always stays', async () => {
  const { recapBeats } = await glyphs();
  const log = [
    ev('claim', { id: 'A', role: 'seer' }),
    ev('shot', { a: 'A', t: 'B', hit: false }),
    ev('shot', { a: 'C', t: 'D', hit: false }),
    ev('shot', { a: 'E', t: 'F', hit: false }),
    ev('poison', { id: 'G' }, D - 1, 'nominations'),
    ev('shot', { a: 'H', t: 'I', hit: false }),
    ev('airlock', { id: 'J', votes: 6 }, D - 1, 'dusk'),
  ];
  const beats = recapBeats(log, D);
  assert.strictEqual(beats.length, 5);
  assert.ok(!beats.some((b) => b.k === 'claims'));
  assert.strictEqual(beats[beats.length - 1].k, 'airlock');
});

test('(h) a real game: day 2 dawn recaps the claim and the airlock', async () => {
  const { recapBeats } = await glyphs();
  const g = new Game('TEST', { random: () => 0.5 });
  g.script = 'carnival';
  const deal = ['parasite', 'hexer', 'liontamer', 'acrobat', 'palmreader', 'stagehand', 'tickettaker'];
  const p = deal.map((_, i) => g.addPlayer(`P${i}`));
  g.start(p[0].id, 0, { deal });
  g.resolveNight(1000);
  g.applyDraft(2000);
  assert.strictEqual(g.day, 1);
  g.beginRoam(3000);
  const reader = g.players.find((x) => x.role === 'palmreader');
  const tamer = g.players.find((x) => x.role === 'liontamer');
  g.setClaim(tamer.id, 'acrobat', '');
  g.beginMeeting(3000);
  g.beginNominations(3000);
  g.block = { id: reader.id, votes: 5 };
  g.logEvent({ k: 'vote', a: tamer.id, t: reader.id, voters: [], votes: 5, threshold: 4, result: 'block' }); // (what nominate() logs)
  g.beginDusk(3000);
  if (g.phase === 'lastwords') g.finishLastWords(3000);
  assert.strictEqual(g.winner, null);
  g.beginNight(3001);
  g.resolveNight(5000);
  g.applyDraft(5001);
  assert.strictEqual(g.day, 2);
  const beats = recapBeats(g.dayLog, g.day);
  const kinds = beats.map((b) => b.k);
  assert.ok(kinds.includes('claims') && kinds.includes('airlock'), kinds.join());
  assert.deepStrictEqual(beats.find((b) => b.k === 'claims').claims, [{ id: tamer.id, role: 'acrobat' }]);
  assert.strictEqual(beats.find((b) => b.k === 'airlock').votes, 5);
});

test('(i) the client: no sentence lines, no repeat of the dawn, no viewer data, centred without transform', () => {
  const party = read('public/js/ui/party.js');
  const glyphSrc = read('public/js/ui/glyphs.js');
  const css = read('public/css/report.css');
  const block = party.slice(party.indexOf('// "Previously on No More Space'), party.indexOf('// The 10-second warning'));
  assert.ok(block.length > 500);
  assert.ok(!party.includes('recapLines'));
  assert.ok(!block.includes('died in the night'));
  assert.ok(!/\byou\./.test(block) && !block.includes('state.you'), 'the recap reads no viewer data');
  assert.ok(party.includes('recapBeats('));
  assert.ok(block.includes('playerToken('));
  const recapFn = glyphSrc.slice(glyphSrc.indexOf('export function recapBeats('));
  assert.ok(!/\byou\b|believed|team|state\./.test(recapFn.slice(0, recapFn.indexOf('\n}\n'))), 'recapBeats takes no viewer, role or team');
  assert.ok(css.includes('button.rcp-beat') && css.includes('body.recap-on .story'));
  const mq = party.match(/const WAIT_MQ = '([^']+)'/);
  assert.ok(mq && css.includes(`@media ${mq[1]}`), 'the same short-landscape query in party.js and report.css');
  const from = css.indexOf('/* ---------- the dawn recap (party.js)');
  const next = css.indexOf('/* ---------- ', from + 10);
  const section = css.slice(from, next > 0 ? next : undefined); // (just this section: later ones may centre with transform)
  assert.ok(section.length > 200);
  assert.ok(!section.includes('translateX(-50%)'));
  assert.ok(/button\.rcp-beat\.on \{[^}]*box-shadow: inset/.test(section), 'the open beat is an inset ring (retro clip-path)');
  assert.ok(/@media \(prefers-reduced-motion: reduce\) \{[^}]*rcp-beat/.test(section));
});
