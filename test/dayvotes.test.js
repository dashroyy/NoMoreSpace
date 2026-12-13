// Round 12: the day log's "(n votes)" is right. kill() clears the block, so the airlock line used to be logged
// with 0 votes; the Sentinel's zap was never voted on but copied whoever was on the block. Plus: a host pause
// moves the last-chance deadlines (Clown / Stargazer, envelope, Jackpot) on by the pause. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const { Game } = require('../server/engine');

// Repeatable "random" numbers so tests behave the same every run.
function seeded(seed = 1) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A started game where seat i gets deal[i].
function setup(deal, { seed = 1, script = null } = {}) {
  const g = new Game('TEST', { mode: 'autopilot', random: seeded(seed) });
  if (script) g.script = script;
  const p = deal.map((_, i) => g.addPlayer(`P${i}`));
  g.start(p[0].id, 0, { deal });
  const role = (r) => g.players.find((x) => x.role === r);
  return { g, p, role };
}

function playNight(g, choices = {}, now = 1000) {
  for (const [pid, targets] of Object.entries(choices)) g.submitChoice(pid, targets, now);
  g.resolveNight(now);
  return g.draft;
}

function dawnToNominations(g, now = 2000) {
  g.applyDraft(now);
  g.beginRoam(now);
  g.beginMeeting(now);
  g.beginNominations(now);
}

function runVote(g, nominator, nominee, voters, now = 3000) {
  g.nominate(nominator.id, nominee.id, now);
  if (!g.nomination) return null;
  for (const v of voters) g.setHand(v.id, true);
  let t = now;
  while (g.nomination) {
    t += 100_000;
    g.tickNomination(t);
  }
  return g.lastNomination;
}

// Go to dusk; whoever is on the block skips their last words straight to the airlock.
function dusk(g, now = 5000) {
  g.beginDusk(now);
  if (g.phase === 'lastwords') g.finishLastWords(now);
}

const entry = (g, k) => g.dayLog.filter((e) => e.k === k).at(-1);
const story = (g, k) => g.history.flatMap((c) => c.events || []).filter((e) => e?.k === k).at(-1);

test('an airlock logs the votes that sent them out (kill() used to clear the block first)', () => {
  const { g, p } = setup(['comms', 'engineer', 'medic', 'hacker', 'parasite']);
  playNight(g);
  dawnToNominations(g);
  const r = runVote(g, p[0], p[1], [p[0], p[2], p[3], p[4]]);
  assert.ok(r && r.votes === 4, JSON.stringify(r));
  dusk(g);
  assert.ok(!p[1].alive);
  const e = entry(g, 'airlock');
  assert.ok(e, 'airlock logged');
  assert.strictEqual(e.id, p[1].id);
  assert.strictEqual(e.votes, 4);
  assert.strictEqual(e.votes, g.lastNomination.votes);
  assert.strictEqual(story(g, 'execute').votes, 4);
});

test('the Sentinel zap was never voted on: 0 votes, not whoever else is on the block', () => {
  const { g, role } = setup(['parasite', 'hacker', 'sentinel', 'comms', 'engineer', 'scanner', 'medic']);
  playNight(g, { [role('hacker').id]: [role('medic').id], [role('scanner').id]: [role('comms').id, role('medic').id] });
  dawnToNominations(g);
  g.block = { id: role('engineer').id, votes: 5 };
  g.nominate(role('comms').id, role('sentinel').id, 3000);
  assert.ok(!role('comms').alive, 'the crew nominator is zapped');
  const e = entry(g, 'sentinel');
  assert.ok(e, 'sentinel logged');
  assert.strictEqual(e.id, role('comms').id);
  assert.strictEqual(e.votes, 0);
  assert.strictEqual(story(g, 'execute').votes, 0);
});

test('the Acrobat\'s safety net keeps the block\'s votes', () => {
  const { g, role } = setup(['parasite', 'hexer', 'liontamer', 'acrobat', 'palmreader', 'stagehand', 'tickettaker'], { script: 'carnival' });
  g.resolveNight(1000);
  dawnToNominations(g, 2000);
  const acrobat = role('acrobat');
  g.block = { id: acrobat.id, votes: 5 };
  dusk(g);
  assert.ok(acrobat.alive);
  assert.strictEqual(entry(g, 'net').votes, 5);
});

test('a rigged hatch keeps the block\'s votes', () => {
  const { g, role } = setup(['comms', 'engineer', 'medic', 'hacker', 'parasite']);
  playNight(g);
  dawnToNominations(g);
  const victim = role('engineer');
  g.rigged = victim.id;
  g.block = { id: victim.id, votes: 4 };
  dusk(g);
  assert.ok(victim.alive);
  assert.strictEqual(entry(g, 'rigged').votes, 4);
});

test('a host pause moves the last-chance deadlines on by the pause, and nothing resolves while paused', () => {
  const { g, p } = setup(['comms', 'engineer', 'medic', 'hacker', 'parasite']);
  playNight(g);
  g.applyDraft(2000);
  g.beginRoam(2000);
  assert.ok(g.phaseEndsAt, 'roam is timed');
  g.wish = { id: p[1].id, role: 'clown', until: null };
  g.offer = { id: p[2].id, from: p[3].id, until: null };
  g.tickWish(3000);
  g.tickOffer(3000);
  const wishUntil = g.wish.until;
  const offerUntil = g.offer.until;
  assert.ok(wishUntil > 3000 && offerUntil > 3000);
  g.togglePause(p[0].id, 4000);
  assert.strictEqual(g.pausedRemaining != null, true);
  // a pause far longer than the wish: nothing resolves
  assert.strictEqual(g.tickWish(wishUntil + 60_000), false);
  assert.ok(g.wish);
  g.togglePause(p[0].id, 14_000);
  assert.strictEqual(g.pausedRemaining, null);
  assert.strictEqual(g.wish.until, wishUntil + 10_000);
  assert.strictEqual(g.offer.until, offerUntil + 10_000);
  // and the time left after the pause is the time that was left before it
  assert.strictEqual(g.tickWish(wishUntil + 9_000), false);
  assert.ok(g.wish, 'still waiting for the Clown');
  // a second pause starts its own clock
  g.togglePause(p[0].id, 20_000);
  g.togglePause(p[0].id, 25_000);
  assert.strictEqual(g.wish.until, wishUntil + 15_000);
});
