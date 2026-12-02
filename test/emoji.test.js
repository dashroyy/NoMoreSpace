// The Emojii Game 2: the shared rules (an arena plays out), the robots, a whole match on the server's clock
// (attacks, knockouts, scores), a live practice match over the socket, and the arcade page.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const R = require('../public/js/emoji/rules.js');
const { EmojiGame, sanitizeSnap, LENGTHS } = require('../server/emoji/engine');
const { newBrain, botInput, botPick } = require('../server/emoji/brain');

const ROOT = path.join(__dirname, '..');
function seeded(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('the cast: ten heroes with specials, nine bosses (Meownicide first, the sweaty aubergine last), nine rounds', () => {
  assert.strictEqual(R.HERO_IDS.length, 10);
  for (const id of R.HERO_IDS) {
    const h = R.HEROES[id];
    assert.ok(R.WEAPONS[h.weapon], id);
    assert.ok(h.special && h.special.cd > 0, id);
  }
  assert.strictEqual(R.ROUNDS.length, 9);
  assert.strictEqual(R.ROUNDS[0].boss, 'meownicide');
  assert.strictEqual(R.BOSSES.meownicide.name, 'MEOWNICIDE');
  for (const r of R.ROUNDS) assert.ok(R.BOSSES[r.boss], r.name);
  const last = R.BOSSES[R.ROUNDS[5].boss];
  assert.ok(last.final && last.sweat && last.icon === '🍆');
  assert.ok(last.attacks.some(([, , o]) => o.icon === '💦'), 'the final boss throws sweat drops');
  for (const id of Object.keys(R.EVOLUTIONS)) assert.ok(R.WEAPONS[id] && R.PASSIVES[R.EVOLUTIONS[id].with], id);
  for (let i = 0; i < 9; i++) assert.strictEqual(R.shopFor(i).length, 6);
  for (const id of Object.keys(R.BOSSES)) assert.match(R.BOSSES[id].color, /^#[0-9a-f]{6}$/, `${id} has its own colour`);
});

test('an arena plays out: a robot flies a round, levels up, meets the boss, picks upgrades in the break', () => {
  const a = new R.Arena({ random: seeded(7), hero: 'knight' });
  const brain = newBrain(0.9, seeded(8));
  a.startRound(0);
  const seen = new Set();
  const step = (secs) => {
    for (let t = 0; t < secs; t += 0.05) {
      a.update(0.05, botInput(a, brain, 0.05));
      for (const e of a.drain()) seen.add(e.type);
    }
  };
  step(R.ROUNDS[0].wave);
  assert.ok(a.kills > 5, `kills: ${a.kills}`);
  assert.ok(a.score > 0);
  a.startBoss();
  assert.ok(a.boss && a.boss.id === 'meownicide');
  step(45);
  a.startBreak();
  assert.strictEqual(a.phase, a.alive ? 'break' : 'dead');
  if (a.alive) {
    assert.ok(a.picks >= 1 && a.cards.length >= 1);
    const before = a.picks;
    botPick(a);
    assert.strictEqual(a.picks, before - 1);
  }
  assert.ok(seen.has('sfx') && seen.has('burst'));
  const snap = sanitizeSnap(a.snapshot());
  assert.strictEqual(snap.hero, 'knight');
  assert.ok(Array.isArray(snap.e));
});

test('sabotage lands after a warning, the shop sells by hovering, and the special works', () => {
  const a = new R.Arena({ random: seeded(3), hero: 'wizard' });
  a.startRound(1);
  a.applyAttack('poos', 3, 'x');
  assert.ok(a.drain().some((e) => e.type === 'incoming'));
  const before = a.enemies.length;
  for (let i = 0; i < 40; i++) a.update(0.05, { x: 320, y: 700 });
  assert.ok(a.enemies.filter((e) => e.sent).length >= 3 || a.enemies.length >= before + 3);
  // buy: hover the first shop slot for a moment
  a.coins = 100;
  const slot = a.shopRects()[0];
  for (let i = 0; i < 40; i++) a.update(0.05, { x: slot.x + slot.w / 2, y: R.FIELD.h + 60 });
  assert.ok(a.coins < 100, 'something was bought');
  // an attack item sends an attack
  a.activate('fog', 'shop');
  assert.ok(a.drain().some((e) => e.type === 'attack' && e.kind === 'fog'));
  a.specialCd = 0;
  assert.ok(a.useSpecial({}));
  assert.ok(a.specialCd > 0);
});

test('a whole match of robots on the server clock: rounds, attacks, knockouts and a ranking by score', () => {
  const g = new EmojiGame('TEST', { random: seeded(11) });
  const events = [];
  g.onEvent = (e, d) => events.push([e, d]);
  for (let i = 0; i < 8; i++) g.addBot(null);
  let now = 0;
  g.start(null, now);
  while (g.phase !== 'ended' && now < 20 * 60_000) {
    now += 50;
    g.tick(now);
  }
  assert.strictEqual(g.phase, 'ended');
  const phases = events.filter(([e]) => e === 'phase').map(([, d]) => d.phase);
  for (const p of ['countdown', 'wave', 'boss', 'break', 'ended']) assert.ok(phases.includes(p), p);
  assert.ok(events.some(([e]) => e === 'zap'), 'somebody attacked somebody');
  assert.strictEqual(g.results.length, 8);
  for (let i = 1; i < g.results.length; i++) assert.ok(g.results[i - 1].score >= g.results[i].score);
  assert.ok(g.feed.some((f) => f.kind === 'ko') || g.players.every((p) => p.alive));
});

test('targets: modes and a chosen target, and the whole warm-up round is a grace period', () => {
  const g = new EmojiGame('TEST', { random: seeded(5) });
  const a = g.addPlayer('A');
  const b = g.addPlayer('B');
  const c = g.addPlayer('C');
  g.start(a.id, 0);
  b.score = 50;
  c.score = 10;
  g.setTarget(a.id, { mode: 'leader' });
  assert.strictEqual(g.targetFor(a).id, b.id);
  g.setTarget(a.id, { target: c.id });
  assert.strictEqual(g.targetFor(a).id, c.id);
  g.tick(5000); // into the first wave
  assert.strictEqual(g.phase, 'wave');
  assert.strictEqual(g.attack(a.id, { kind: 'poos', n: 3 }, 5000), null, 'no sabotage in the warm-up');
  g.setPhase('boss', 45, 5500);
  assert.strictEqual(g.attack(a.id, { kind: 'poos', n: 3 }, 5500), null, 'nor at the warm-up boss');
  g.roundIdx = 1;
  g.round = 1;
  g.setPhase('boss', 45, 6000);
  assert.strictEqual(g.attack(a.id, { kind: 'poos', n: 3 }, 6000), c.id);
  // a knockout soon after an attack earns the attacker a badge
  g.ko(c.id, 7000);
  assert.strictEqual(a.badges, 1);
  assert.strictEqual(c.place, 3);
});

// ---------------------------------------------------------------------------
// Live, over the socket
// ---------------------------------------------------------------------------
process.env.PORT = '0';
process.env.NMS_DATA_DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'emo-test-'));
const { server } = require('../server/index');
const { io } = require('socket.io-client');

function listen() {
  return new Promise((resolve) => {
    if (server.listening) return resolve(server.address().port);
    server.once('listening', () => resolve(server.address().port));
  });
}
const get = (port, p) =>
  new Promise((resolve, reject) => {
    http
      .get({ port, path: p }, (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      })
      .on('error', reject);
  });

test('the page, the data, and a live practice match over the socket', async () => {
  const port = await listen();
  assert.strictEqual((await get(port, '/emoji')).status, 200);
  assert.strictEqual((await get(port, '/js/emoji/rules.js')).status, 200);
  assert.deepStrictEqual(JSON.parse((await get(port, '/emoji-data.json')).body).heroes, R.HERO_IDS);
  const sock = io(`http://localhost:${port}/emoji`, { transports: ['websocket'], forceNew: true });
  try {
    let latest = null;
    sock.on('state', (s) => (latest = s));
    const minis = [];
    sock.on('minis', (m) => minis.push(m));
    const reply = await new Promise((resolve) => sock.emit('create', { name: 'Tester', hero: 'archer', practice: true, bots: 3 }, resolve));
    assert.ok(reply.ok, reply.error);
    const until = async (fn, ms = 8000) => {
      const end = Date.now() + ms;
      while (!fn()) {
        if (Date.now() > end) throw new Error('timed out');
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    await until(() => latest && latest.phase === 'countdown');
    assert.strictEqual(latest.players.length, 4);
    assert.strictEqual(latest.players.find((p) => p.id === latest.you.id).hero, 'archer');
    sock.emit('snap', { x: 300, y: 700, h: 3, sc: 1234, al: 1, e: [0, 10, 10], f: [], hero: 'archer' });
    await until(() => latest.players.find((p) => p.id === latest.you.id).score === 1234);
    await until(() => minis.length > 0);
    // the code finds this match from the arcade's front page
    assert.strictEqual(JSON.parse((await get(port, `/api/code?code=${latest.code}`)).body).game, 'emoji');
    const t = await new Promise((resolve) => sock.emit('target', { mode: 'weakest' }, resolve));
    assert.ok(t.ok);
  } finally {
    sock.close();
  }
});

test('the arcade page lists The Emojii Game 2, counts its matches and takes you back to your seat', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.match(html, /href="\/emoji"/);
  assert.match(html, /data-live="emoji"/);
  const hub = fs.readFileSync(path.join(ROOT, 'public/js/hub.js'), 'utf8');
  assert.match(hub, /stats\.emoji/);
  const net = fs.readFileSync(path.join(ROOT, 'public/js/emoji/net.js'), 'utf8');
  const key = /SEAT_KEY = '([\w-]+)'/.exec(net)[1];
  assert.ok(hub.includes(`'${key}'`));
  for (const f of ['m1.wav', 'm2.wav', 'laugh.wav']) assert.ok(fs.existsSync(path.join(ROOT, 'public/assets/emoji', f)), f);
});

test('evolutions: a maxed weapon plus its partner upgrade is offered as an evolution, and the final boss sweats', () => {
  const a = new R.Arena({ random: seeded(9), hero: 'classic' });
  a.startRound(5);
  a.weapons.beam = 5;
  assert.ok(!a.canEvolve('beam'));
  a.passives.might = 1;
  assert.ok(a.canEvolve('beam'));
  a.picks = 1;
  a.dealCards();
  const evo = a.cards.find((c) => c.kind === 'evolve');
  assert.ok(evo, 'the evolution card is dealt');
  a.take(evo);
  assert.ok(a.evolved.beam);
  assert.ok(a.drain().some((e) => e.type === 'evolved'));
  // the sweaty aubergine: rain and sweaty minions
  a.startBoss();
  a.boss.entering = false;
  a.boss.hp = a.boss.maxHp = 1e6; // (the evolved laser would otherwise win before we look)
  a.hurtPlayer = () => {};
  let sweat = false;
  let minion = false;
  for (let i = 0; i < 400 && !(sweat && minion); i++) {
    a.update(0.05, { x: 320, y: 760 });
    sweat ||= a.foes.some((f) => f.icon === '💦');
    minion ||= a.enemies.some((e) => e.minion);
  }
  assert.ok(sweat, 'it rains sweat drops');
  assert.ok(minion, 'it spits out sweaty little aubergines');
  a.hurtBoss(a.boss.hp - a.boss.maxHp / 2 + 1);
  assert.ok(a.boss.enraged, 'SWEATY MODE at half health');
});

test('mutators: the host picks one (or a surprise), every arena in the match plays by it', () => {
  const g = new EmojiGame('TEST', { random: seeded(4) });
  const h = g.addPlayer('Host');
  g.addBot(h.id);
  g.setSettings(h.id, { mutator: 'glass' });
  g.start(h.id, 0);
  assert.strictEqual(g.mutator, 'glass');
  assert.strictEqual(g.viewFor(h.id).mutator, 'glass');
  const bot = g.players.find((p) => p.isBot);
  assert.strictEqual(bot.arena.mutator, 'glass');
  assert.strictEqual(bot.arena.maxHearts, Math.max(1, R.HEROES[bot.hero].hearts - 1));
  // a surprise is one of them; "none" is none
  g.end(1000);
  g.toLobby(h.id);
  g.setSettings(h.id, { mutator: 'random' });
  g.start(h.id, 2000);
  assert.ok(R.MUTATORS[g.mutator]);
  g.end(3000);
  g.toLobby(h.id);
  g.setSettings(h.id, { mutator: 'none' });
  g.start(h.id, 4000);
  assert.strictEqual(g.mutator, null);
  // gold rush doubles coins
  const a = new R.Arena({ random: seeded(2), mutator: 'gold' });
  a.collect({ kind: 'coin', value: 3 });
  assert.strictEqual(a.coins, 6);
});

test('quick picks mid-fight, healing high-fives, and a quick shop', () => {
  const a = new R.Arena({ random: seeded(6), hero: 'classic' });
  a.startRound(0);
  assert.strictEqual(a.hearts, 4, 'Smiley starts with 4 hearts');
  // a level-up mid-wave deals small cards at the top; flying into one takes it
  a.gainXp(R.xpFor(1));
  assert.ok(a.cards && a.cardRects()[0].quick);
  const r = a.cardRects()[0];
  const before = Object.keys(a.weapons).length + Object.keys(a.passives).length + Object.values(a.weapons).reduce((x, y) => x + y, 0);
  a.hurtPlayer = () => {};
  for (let i = 0; i < 40; i++) a.update(0.05, { x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const after = Object.keys(a.weapons).length + Object.keys(a.passives).length + Object.values(a.weapons).reduce((x, y) => x + y, 0);
  assert.ok(after > before, 'an upgrade was taken mid-wave');
  // two high-fives heal a heart
  a.hearts = 1;
  a.collect({ kind: 'hand' });
  assert.strictEqual(a.hearts, 1);
  a.collect({ kind: 'hand' });
  assert.strictEqual(a.hearts, 2);
  assert.ok(a.drain().some((e) => e.type === 'healed'));
  // buying takes a fraction of a second
  assert.ok(R.BUY_HOLD <= 0.25);
});

test('the soundtrack: one live band with styles for waves, bosses, the final and the break, wired to the game', () => {
  const score = fs.readFileSync(path.join(ROOT, 'public/js/emoji/score.js'), 'utf8');
  for (const style of ['intro', 'wave', 'dark', 'boss', 'final', 'break']) assert.ok(score.includes(`  ${style}: { bpm`), style);
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  for (const call of ["style: 'intro'", "'final' : 'boss'", "style: 'break'", 'S.intensity(', 'S.danger(', "S.stinger('boss')", "S.stinger('victory')"]) assert.ok(game.includes(call), call);
});

test('junk from a client is refused: names every object has ("constructor", "__proto__") are not heroes, lengths or mutators', () => {
  const g = new EmojiGame('TEST', { random: seeded(3) });
  const h = g.addPlayer({ toString: null }, 'constructor');
  assert.strictEqual(h.hero, 'classic');
  assert.throws(() => g.setHero(h.id, '__proto__'));
  g.setSettings(h.id, { length: 'constructor', mutator: '__proto__' });
  assert.strictEqual(g.settings.length, 'full');
  assert.strictEqual(g.settings.mutator, 'random');
  g.start(h.id, 0);
  assert.ok(R.MUTATORS[g.mutator] && Object.prototype.hasOwnProperty.call(R.MUTATORS, g.mutator));
  assert.strictEqual(g.attack(h.id, { kind: 'constructor' }, 10), null);
  assert.doesNotThrow(() => g.addChat(h.id, { toString: null }));
  const snap = sanitizeSnap({ hero: 'constructor', b: ['__proto__', 1, 2, 3], pw: 'toString', fx: ['constructor', 'fog'], w: { constructor: 3, beam: 2 } });
  assert.strictEqual(snap.hero, null);
  assert.strictEqual(snap.b, null);
  assert.strictEqual(snap.pw, null);
  assert.deepStrictEqual(snap.fx, ['fog']);
  assert.deepStrictEqual(snap.w, { beam: 2 });
  assert.strictEqual(new R.Arena({ hero: 'constructor', mutator: '__proto__' }).hero, 'classic');
});

test('keyboard shortcuts: buy any shop item from anywhere, take an upgrade card by number', () => {
  const a = new R.Arena({ random: seeded(8), hero: 'classic' });
  a.startRound(1);
  a.coins = 0;
  assert.strictEqual(a.buySlot(0), false, 'not without the coins');
  a.coins = 100;
  const before = a.coins;
  a.update(0.05, { x: 320, y: 300, buy: 0 }); // high up the field, nowhere near the shop strip
  assert.strictEqual(a.coins, before - a.shop[0].price);
  assert.ok(a.drain().some((e) => e.type === 'bought'));
  a.picks = 1;
  a.dealCards();
  const card = a.cards[2];
  a.update(0.05, { x: 320, y: 600, pick: 2 });
  assert.strictEqual(a.picks, 0);
  assert.ok(card.kind !== 'weapon' || a.weapons[card.id] >= 1);
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  for (const k of ["'KeyQ'", "'KeyY'", "'Digit1'", "'Tab'", "'ShiftLeft'"]) assert.ok(game.includes(k), k);
});

test('a hit gives you room: bullets around you vanish, enemies touching you are knocked away, 2 s of safety', () => {
  const a = new R.Arena({ random: seeded(5), hero: 'classic' });
  a.startRound(2);
  const p = a.player;
  for (let i = 0; i < 6; i++) a.foes.push({ x: p.x + 20 * i - 50, y: p.y - 30, vx: 0, vy: 100, r: 8, life: 5 });
  a.foes.push({ x: p.x, y: p.y - 400, vx: 0, vy: 100, r: 8, life: 5 });
  const poo = a.spawn('poo', { x: p.x + 10, y: p.y });
  a.hurtPlayer('poo');
  assert.strictEqual(a.foes.length, 1, 'only the far bullet is left');
  assert.ok(Math.hypot(poo.x - p.x, poo.y - p.y) > 100, 'the poo was knocked away');
  assert.ok(p.inv >= 2);
  assert.ok(a.drain().some((e) => e.type === 'hurt' && e.by === 'poo' && e.hearts === a.hearts));
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  assert.ok(main.includes('you have become stone'), 'the ascended ending');
});

test('the no-hit multiplier: points multiply the longer you go without losing a heart; a hit resets it, a shield saves it', () => {
  const a = new R.Arena({ random: seeded(12), hero: 'knight' });
  a.startRound(1);
  a.hurtPlayer = a.hurtPlayer.bind(a);
  assert.strictEqual(a.noHitMult(), 1);
  a.clean = 36;
  assert.strictEqual(a.noHitMult(), 3);
  const before = a.score;
  a.addScore(100);
  assert.strictEqual(a.score - before, 300, 'points are tripled');
  a.addScore(100, true);
  assert.strictEqual(a.score - before, 400, 'outside bonuses are not');
  // it climbs while you fight
  a.clean = 21.99;
  a.enemies = [];
  a.update(0.05, { x: 320, y: 700 });
  assert.strictEqual(a.noHitMult(), 2);
  assert.ok(a.drain().some((e) => e.type === 'multUp' && e.mult === 2));
  // a shield takes the hit and keeps it; a lost heart resets it
  a.shield = 1;
  a.player.inv = 0;
  a.hurtPlayer('poo');
  assert.strictEqual(a.noHitMult(), 2);
  a.player.inv = 0;
  a.hurtPlayer('poo');
  assert.strictEqual(a.noHitMult(), 1);
  assert.ok(a.drain().some((e) => e.type === 'multLost' && e.mult === 2));
  assert.strictEqual(sanitizeSnap(a.snapshot()).bm, 2, 'the best multiplier reaches the results');
});

test('every effect has a description, and the wiki has a tab for each kind of thing', () => {
  for (const [table, field] of [['ENEMIES', 'desc'], ['BOSSES', 'desc'], ['POWERS', 'desc'], ['PASSIVES', 'text'], ['EVOLUTIONS', 'text'], ['MUTATORS', 'text']])
    for (const [id, v] of Object.entries(R[table])) assert.ok(typeof v[field] === 'string' && v[field].length > 3, `${table}.${id}`);
  for (const [id, w] of Object.entries(R.WEAPONS)) assert.strictEqual(w.text.length, w.max, id);
  for (const [id, h] of Object.entries(R.HEROES)) assert.ok(h.special.text, id);
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  for (const tab of ['heroes', 'weapons', 'upgrades', 'shop', 'enemies', 'bosses', 'effects', 'twists', 'scoring']) assert.ok(main.includes(`['${tab}',`), tab);
  assert.ok(main.includes('id="wiki"') && main.includes('id="lobby-wiki"'));
});

test('Extended: nine rounds, the three arcade stages in between, the Aubergine still last, and it keeps getting harder', () => {
  assert.deepStrictEqual(LENGTHS.full, [0, 1, 2, 3, 4, 5]);
  assert.strictEqual(LENGTHS.extended.length, 9);
  assert.strictEqual(LENGTHS.extended.at(-1), 5, 'the Sweaty Aubergine is the final boss');
  for (const i of [6, 7, 8]) assert.ok(LENGTHS.extended.includes(i));
  // Quick and Full go by the round (as before); Extended climbs one step per round
  assert.deepStrictEqual([0, 1, 2].map((i) => R.tierFor(LENGTHS.quick, i)), [0, 2, 5]);
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map((i) => R.tierFor(LENGTHS.full, i)), [0, 1, 2, 3, 4, 5]);
  assert.deepStrictEqual(LENGTHS.extended.map((_, i) => R.tierFor(LENGTHS.extended, i)), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  // a boss met later is tougher: Octo-Doom as the eighth round of nine
  const a = new R.Arena({ random: seeded(1) });
  a.startRound(4, 7);
  a.startBoss();
  assert.strictEqual(a.boss.maxHp, Math.round(R.BOSSES.octo.hp * 8 / 5));
  // ...and the same boss in Full is as it always was
  const b = new R.Arena({ random: seeded(1) });
  b.startRound(4, 4);
  b.startBoss();
  assert.strictEqual(b.boss.maxHp, R.BOSSES.octo.hp);
  // the server plays them in that order and hands every arena its difficulty
  const g = new EmojiGame('TEST', { random: seeded(2) });
  const h = g.addPlayer('Host');
  g.setSettings(h.id, { length: 'extended' });
  g.start(h.id, 0);
  g.tick(5000);
  assert.strictEqual(g.viewFor(h.id).rounds.length, 9);
  assert.strictEqual(g.viewFor(h.id).tier, 0);
});

test('the smart bomb (X): clears every bullet (they pay out), blasts everything, a fresh stock every round', () => {
  const a = new R.Arena({ random: seeded(3), hero: 'classic' });
  a.startRound(1, 1);
  assert.strictEqual(a.bombs, R.BOMBS);
  for (let i = 0; i < 20; i++) a.foes.push({ x: 50 + i * 25, y: 200, vx: 0, vy: 100, r: 8, life: 5 });
  const poo = a.spawn('poo', { x: 300, y: 300 });
  const before = a.score;
  a.update(0.016, { x: 320, y: 700, bomb: true });
  assert.strictEqual(a.foes.length, 0);
  assert.strictEqual(a.bombs, R.BOMBS - 1);
  assert.ok(a.score - before >= 20 * R.SCORE.bombBullet);
  assert.ok(poo.hp < poo.maxHp);
  assert.ok(a.drain().some((e) => e.type === 'smartbomb'));
  a.bombs = 0;
  assert.strictEqual(a.useBomb(), false, 'none left');
  a.startRound(2, 2);
  assert.strictEqual(a.bombs, R.BOMBS, 'restocked');
  a.passives.bombbag = 2;
  a.startRound(3, 3);
  assert.strictEqual(a.bombs, R.BOMBS + 2, 'the Bomb Bag adds more');
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  assert.ok(game.includes("e.code === 'KeyX'") && game.includes('e.button === 1'), 'X and the middle mouse button');
});

test('grazing: a bullet that only just misses pays out and charges your special', () => {
  const a = new R.Arena({ random: seeded(4), hero: 'classic' });
  a.startRound(0, 0);
  a.enemies = [];
  a.specialCd = 10;
  const p = a.player;
  a.foes.push({ x: p.x + PLAYER_R() + 20, y: p.y - 60, vx: 0, vy: 600, r: 7, life: 3 });
  const before = a.score;
  for (let i = 0; i < 12; i++) a.update(0.016, { x: p.x, y: p.y });
  assert.strictEqual(a.hearts, R.HEROES.classic.hearts, 'not hit');
  assert.strictEqual(a.grazes, 1);
  assert.ok(a.score > before);
  assert.ok(a.specialCd < 10 - 0.19);
});
function PLAYER_R() {
  return R.PLAYER.r;
}

test('the arcade gang: butterflies swoop into formation then dive, mines burst into bullets, rocks split', () => {
  const a = new R.Arena({ random: seeded(5) });
  a.startRound(6, 2);
  a.hurtPlayer = () => {};
  a.spawnFormation(4);
  const flies = a.enemies.filter((e) => e.kind === 'butterfly');
  assert.strictEqual(flies.length, 4);
  for (let i = 0; i < 200; i++) a.updateEnemies(0.016);
  assert.ok(flies.every((e) => e.stage !== 'enter'), 'all in formation');
  for (let i = 0; i < 600; i++) a.updateEnemies(0.016);
  assert.ok(flies.some((e) => e.stage === 'dive' || e.stage === 'return' || e.hp <= 0) || a.foes.length > 0, 'they dive or shoot');
  // a mine bursts into a ring of eight
  const b = new R.Arena({ random: seeded(6) });
  b.startRound(7, 4);
  const mine = b.spawn('mine', { x: 320, y: 200 });
  b.damage(mine, 99, true);
  assert.strictEqual(b.foes.length, 8);
  // ...but not when a smart bomb takes it out
  const c = new R.Arena({ random: seeded(6) });
  c.startRound(7, 4);
  c.spawn('mine', { x: 320, y: 200 });
  c.useBomb();
  assert.strictEqual(c.foes.length, 0);
  // a rock splits in two small ones, which do not split again
  const d = new R.Arena({ random: seeded(7) });
  d.startRound(7, 4);
  const rock = d.spawn('rock', { x: 320, y: 200 });
  d.damage(rock, 99, true);
  const bits = d.enemies.filter((e) => e.kind === 'rock' && e.small);
  assert.strictEqual(bits.length, 2);
  for (const bit of bits) d.damage(bit, 99, true);
  assert.strictEqual(d.enemies.filter((e) => e.kind === 'rock' && e.hp > 0).length, 0);
});

test('boss lasers warn first (a red line, harmless) and then fire; a tractor beam hauls you up', () => {
  const a = new R.Arena({ random: seeded(8) });
  a.startRound(7, 4);
  a.startBoss();
  a.boss.entering = false;
  a.enemies = [];
  const p = a.player;
  a.bossAttack(a.boss, 'laser', { n: 1 });
  const bm = a.beams[0];
  assert.ok(bm && bm.kind === 'laser');
  for (let i = 0; i < 40; i++) a.updateBeams(0.016); // 0.64 s: still the warning
  assert.strictEqual(a.hearts, a.maxHearts, 'the red line does not hurt');
  for (let i = 0; i < 20; i++) a.updateBeams(0.016); // now it fires, and you are still in its path
  assert.strictEqual(a.hearts, a.maxHearts - 1, 'the beam does');
  // Galaga's tractor beam
  const b = new R.Arena({ random: seeded(9) });
  b.startRound(6, 2);
  b.startBoss();
  b.boss.entering = false;
  b.enemies = [];
  b.boss.x = b.player.x;
  b.bossAttack(b.boss, 'tractor', { dur: 2 });
  const y0 = b.player.y;
  for (let i = 0; i < 70; i++) b.update(0.016, { x: b.player.x, y: y0 });
  assert.ok(b.player.y < y0 - 40, `pulled up (${y0} -> ${Math.round(b.player.y)})`);
  assert.ok(b.boss.hold, 'the boss holds still while it pulls');
});

test('new guns and heroes: wingmen trail you and shoot, the rainbow laser burns a column, rockets blow up, Wave Cannon, Time Warp', () => {
  const a = new R.Arena({ random: seeded(10), hero: 'robo' });
  a.startRound(2, 2);
  a.enemies = [];
  for (let i = 0; i < 30; i++) a.update(0.016, { x: 200 + i * 5, y: 700 });
  assert.strictEqual(a.wingmen().length, 1);
  assert.ok(a.shots.some((s) => s.kind === 'option'), 'the wingman shoots');
  // the rainbow laser hurts what is straight above you, not to the side
  a.weapons.rainbow = 3;
  const above = a.spawn('poo', { x: a.player.x, y: 200 });
  const aside = a.spawn('poo', { x: a.player.x + 200, y: 200 });
  above.from = above.to = { x: above.x, y: above.y };
  aside.from = aside.to = { x: aside.x, y: aside.y };
  a.cool.rainbow = 0;
  a.fire(0.016);
  assert.ok(above.hp < above.maxHp && aside.hp === aside.maxHp);
  // rockets go off in an area
  const r = new R.Arena({ random: seeded(11), hero: 'alien' });
  r.startRound(2, 2);
  r.enemies = [];
  const near1 = r.spawn('ghost', { x: r.player.x - 20, y: 400 });
  const near2 = r.spawn('ghost', { x: r.player.x + 20, y: 400 });
  r.explodeRocket({ x: r.player.x, y: 400, dmg: 50, blast: 60, life: 1 });
  assert.ok(near1.hp <= 0 && near2.hp <= 0, 'both caught in the blast');
  // the Robo's Wave Cannon, the Alien's Time Warp
  a.specialCd = 0;
  a.useSpecial({});
  assert.ok(a.specialFx > 0);
  const ghost = a.spawn('ghost', { x: a.player.x, y: 300 });
  for (let i = 0; i < 20; i++) a.tickSpecial(0.016);
  assert.ok(ghost.hp < ghost.maxHp, 'the beam hurts what is above');
  r.specialCd = 0;
  r.useSpecial({});
  assert.ok(r.warpT > 0);
  const g1 = r.spawn('germ', { x: 100, y: 0 });
  const y1 = g1.y;
  r.update(0.1, { x: r.player.x, y: r.player.y });
  const slowDy = g1.y - y1;
  r.warpT = 0;
  const y2 = g1.y;
  r.update(0.1, { x: r.player.x, y: r.player.y });
  assert.ok(slowDy < (g1.y - y2) * 0.5, 'Time Warp slows the world down');
});

test('the soundtrack: a style for every stage, a theme for every boss, and every boss has a voice', () => {
  const score = fs.readFileSync(path.join(ROOT, 'public/js/emoji/score.js'), 'utf8');
  for (const r of R.ROUNDS) assert.ok(score.includes(`  ${r.music}: { bpm`), `${r.name}: ${r.music}`);
  for (const id of Object.keys(R.BOSSES)) if (!R.BOSSES[id].final) assert.ok(score.includes(`  ${id}: { bpm`), `${id} theme`);
  const sound = fs.readFileSync(path.join(ROOT, 'public/js/emoji/sound.js'), 'utf8');
  for (const id of Object.keys(R.BOSSES)) assert.ok(sound.includes(`voice_${id}:`), `${id} voice`);
  for (const k of ['graze', 'smartbomb', 'laserwarn', 'laserfire', 'tractor', 'rocket', 'wavecannon', 'warp']) assert.ok(sound.includes(`  ${k}: `), k);
  assert.ok(sound.includes('createStereoPanner'), 'sounds come from where they happen');
});

test('procedural games: a seed decides the stage order and every round; the same seed, the same game', () => {
  for (const n of [3, 6, 9]) {
    for (let seed = 1; seed < 40; seed++) {
      const o = R.stageOrder(seed, n);
      assert.strictEqual(o.length, n);
      assert.strictEqual(o[0], 0, 'Warm-up opens');
      assert.strictEqual(o.at(-1), 5, 'the Sweaty Aubergine closes');
      assert.strictEqual(new Set(o).size, n, 'no stage twice');
    }
  }
  const orders = new Set();
  for (let seed = 1; seed <= 50; seed++) orders.add(R.stageOrder(seed, 6).join());
  assert.ok(orders.size > 30, `different games get different orders (${orders.size} of 50)`);
  // a round's plan: the same for everybody with the seed, and always something the game can play
  assert.deepStrictEqual(R.planRound(99, 2, 7, 2), R.planRound(99, 2, 7, 2));
  assert.notDeepStrictEqual(R.planRound(99, 2, 7, 2), R.planRound(100, 2, 7, 2));
  for (let seed = 1; seed <= 60; seed++) {
    const order = R.stageOrder(seed, 9);
    order.forEach((stage, i) => {
      const plan = R.planRound(seed, i, stage, R.tierFor(order, i));
      for (const k of Object.keys(plan.spawns)) assert.ok(R.ENEMIES[k], k);
      for (const h of plan.happenings) {
        assert.ok(R.EVENTS[h.id], h.id);
        assert.ok(h.at > 0 && h.at < plan.wave, `${h.id} at ${h.at}`);
      }
      assert.strictEqual(plan.boss.id, R.ROUNDS[stage].boss);
      for (const m of plan.boss.mods) assert.ok(R.BOSS_MODS[m], m);
      assert.ok(!(plan.boss.mods.includes('giant') && plan.boss.mods.includes('tiny')));
      for (const [kind, every] of plan.boss.attacks) assert.ok(['spread', 'ring', 'aimed', 'spiral', 'rain', 'summon', 'bombs', 'laser', 'tractor', 'sweep'].includes(kind) && every > 0, kind);
      if (i === 0) assert.ok(plan.boss.mods.every((m) => R.BOSS_MODS[m].gentle), 'the warm-up boss gets a gentle twist at most');
      if (R.BOSSES[plan.boss.id].final) assert.ok(plan.boss.mods.length >= 2, 'the final boss always has twists');
    });
  }
});

test('a round follows its plan: surprise events go off, Golden Hour brings elites', () => {
  const plan = R.planRound(7, 1, 1, 1);
  plan.happenings = [{ id: 'hands', at: 1 }, { id: 'golden', at: 2 }, { id: 'storm', at: 3 }];
  const a = new R.Arena({ random: seeded(13) });
  a.startRound(1, 1, plan);
  a.hurtPlayer = () => {};
  const seen = [];
  for (let i = 0; i < 250; i++) {
    a.update(0.016, { x: 320, y: 700 });
    for (const e of a.drain()) if (e.type === 'happening') seen.push(e.id);
  }
  assert.deepStrictEqual(seen, ['hands', 'golden', 'storm']);
  assert.ok(a.goldenUntil > a.t);
  let elites = 0;
  for (let i = 0; i < 40; i++) if (a.spawn('poo').elite) elites++;
  assert.ok(elites >= 6, `Golden Hour: ${elites} of 40 elites`);
});

test('boss twists change the fight: Giant, Tiny, Shielded, Explosive, Frosty, Magnetic, Regenerating, Blinking', () => {
  const fight = (mods, stage = 2) => {
    const plan = R.planRound(5, 2, stage, 2);
    plan.boss = { ...plan.boss, mods, attacks: [['spread', 0.5, { n: 3, spd: 200 }]], rage: [] };
    const a = new R.Arena({ random: seeded(14) });
    a.startRound(stage, 2, plan);
    a.enemies = [];
    a.startBoss();
    a.boss.entering = false;
    return a;
  };
  const plain = fight([]);
  const giant = fight(['giant']);
  const tiny = fight(['tiny']);
  assert.ok(giant.boss.r > plain.boss.r && giant.boss.maxHp > plain.boss.maxHp);
  assert.ok(tiny.boss.r < plain.boss.r && tiny.boss.maxHp < plain.boss.maxHp);
  // Shielded: its bubble takes the hits
  const sh = fight(['shielded']);
  sh.boss.shieldT = 1;
  const hp = sh.boss.hp;
  sh.hurtBoss(50);
  assert.strictEqual(sh.boss.hp, hp);
  // Explosive: its shots burst into three
  const ex = fight(['explosive']);
  ex.hurtPlayer = () => {};
  ex.bossAttack(ex.boss, 'spread', { n: 1, spd: 100 });
  for (let i = 0; i < 60; i++) ex.updateFoes(0.016);
  assert.strictEqual(ex.foes.length, 3);
  // Frosty: getting hit slows you
  const fr = fight(['frost']);
  fr.foes.push({ x: fr.player.x, y: fr.player.y, vx: 0, vy: 0, r: 8, life: 2, frost: true });
  fr.updateFoes(0.016);
  assert.ok(fr.effects.slow > 0);
  // Magnetic: your face is dragged towards it
  const mg = fight(['magnetic']);
  mg.movePlayer(0.016, { x: 320, y: 800 });
  assert.ok(mg.player.ty < 800, 'pulled up towards the boss');
  // Regenerating: it heals when left alone
  const rg = fight(['regen']);
  rg.boss.hp = rg.boss.maxHp / 2;
  rg.boss.lastHit = -10;
  rg.hurtPlayer = () => {};
  for (let i = 0; i < 60; i++) rg.updateBoss(0.05);
  assert.ok(rg.boss.hp > rg.boss.maxHp / 2);
  // Blinking: it teleports
  const bl = fight(['blink'], 7);
  bl.hurtPlayer = () => {};
  const x0 = bl.boss.x + ',' + bl.boss.y;
  let blinked = false;
  for (let i = 0; i < 120; i++) {
    bl.updateBoss(0.05);
    if (bl.drain().some((e) => e.type === 'bossBlink')) blinked = true;
  }
  assert.ok(blinked && bl.boss.x + ',' + bl.boss.y !== x0);
});

test('every match on the server is a new game: a fresh seed, its own stage order, the robots on the same plan', () => {
  const g = new EmojiGame('TEST', { random: Math.random });
  const h = g.addPlayer('Host');
  g.addBot(h.id);
  const seeds = new Set();
  for (let i = 0; i < 5; i++) {
    g.start(h.id, 0);
    seeds.add(g.seed);
    assert.strictEqual(g.viewFor(h.id).seed, g.seed);
    assert.deepStrictEqual(g.viewFor(h.id).rounds, R.stageOrder(g.seed, 6));
    g.tick(5000); // into the first wave
    const bot = g.players.find((p) => p.isBot);
    assert.deepStrictEqual(bot.arena.plan, R.planRound(g.seed, 0, g.round, 0), 'the robot plays what the players play');
    g.end(6000);
    g.toLobby(h.id);
  }
  assert.ok(seeds.size >= 4, 'a new seed every match');
});

test.after(() => server.close());
