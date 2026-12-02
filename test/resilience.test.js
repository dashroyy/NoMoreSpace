// Things that keep the site up and every game finishing: the disaster arrives in the end (no endless
// stalemates), robots stop wasting attacks on players they cannot kill, and one table's error never takes
// the server (and every other game on it) down.
const test = require('node:test');
const assert = require('node:assert');
const { Game } = require('../server/engine');
const { runBots, nightTargets } = require('../server/bots');
const safe = require('../server/safe');

function ship(n, deal) {
  const g = new Game('SAFE');
  const host = g.addPlayer('Host');
  for (let i = 1; i < n; i++) g.addBot(host.id);
  g.start(host.id, 1000, deal ? { deal } : {});
  return g;
}

test('the disaster arrives: a stalemate cannot go on forever, and everyone is warned first', () => {
  const g = ship(5);
  assert.strictEqual(g.doomDay(), 15, 'at least 15 days');
  assert.strictEqual(ship(12).doomDay(), 24, 'two days per player in big games');
  g.day = 12;
  g.checkDoom();
  assert.ok(!g.winner && !g.log.some((l) => /arrives/.test(l.text)), 'no warning yet');
  g.day = 13;
  g.checkDoom();
  assert.ok(g.log.some((l) => /black hole arrives in 2 days/.test(l.text)), 'a warning two days ahead');
  g.day = 14;
  g.checkDoom();
  assert.ok(g.log.some((l) => /arrives tomorrow/.test(l.text)), 'and the day before');
  assert.ok(!g.winner);
  g.day = 15;
  g.checkDoom();
  assert.strictEqual(g.winner, 'infiltrators');
  assert.match(g.winReason, /^Time is up: the black hole arrives before anyone stops the Parasite/);
});

test('a stalemate found by playing 1,760 robot games now ends (a Leech whose only target left is the Marine)', () => {
  // seeded like the stress test that found it: before the fix this game went on past day 1,000
  function seeded(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const real = Math.random;
  Math.random = seeded(10010 * 7 + 3);
  try {
    const g = new Game('FUZZ', { random: seeded(10010) });
    const host = g.addPlayer('Host');
    for (let i = 1; i < 10; i++) g.addBot(host.id);
    g.pace = 0.05;
    g.start(host.id, 1000);
    g.players[0].isBot = true;
    const room = { code: 'FUZZ', game: g, positions: {} };
    let now = 1000;
    for (let i = 0; i < 60000 && g.phase !== 'ended'; i++) {
      now += 250;
      runBots(room, now, { say() {}, emote() {} }, 0.25);
      g.tick(now);
    }
    assert.strictEqual(g.phase, 'ended');
    assert.ok(g.day <= g.doomDay(), `ended by day ${g.doomDay()} at the latest (day ${g.day})`);
  } finally {
    Math.random = real;
  }
});

test('robot demons stop attacking a player their attacks keep failing on (a Marine)', () => {
  const g = ship(5, ['marine', 'comms', 'engineer', 'hacker', 'parasite']);
  const demon = g.players.find((p) => p.role === 'parasite');
  const marine = g.players.find((p) => p.role === 'marine');
  const prompt = { role: 'parasite', target: 'alive', choose: 1 };
  let picked = 0;
  for (let i = 0; i < 200; i++) if (nightTargets(g, demon, prompt, {})[0] === marine.id) picked++;
  assert.ok(picked > 0, 'the Marine can be picked at first');
  g.history.push({ k: 'night', n: 2, events: [{ k: 'kill', a: demon.id, t: marine.id, result: 'marine' }] });
  for (let i = 0; i < 200; i++) assert.notStrictEqual(nightTargets(g, demon, prompt, {})[0], marine.id, 'never again while others are left');
});

test('safely(): errors are thrown as usual in tests, and reported (not crashing) on the server', () => {
  const boom = safe.safely('test', () => {
    throw new Error('boom');
  });
  assert.throws(boom, /boom/, 'no reporter installed: the error still surfaces');
  const seen = [];
  safe.onError((label, err) => seen.push(`${label}: ${err.message}`));
  try {
    assert.strictEqual(boom(), undefined, 'with a reporter it is caught');
    assert.deepStrictEqual(seen, ['test: boom']);
    assert.strictEqual(safe.safely('ok', (a, b) => a + b)(2, 3), 5, 'normal results pass through');
  } finally {
    safe.onError(null);
  }
});
