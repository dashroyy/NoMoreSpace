// The Emojii Game 2: the shared rules (an arena plays out), the robots, a whole match on the server's clock
// (attacks, knockouts, scores), a live practice match over the socket, and the arcade page.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const R = require('../public/js/emoji/rules.js');
const { EmojiGame, sanitizeSnap } = require('../server/emoji/engine');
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

test('the cast: eight heroes with specials, six bosses (Meownicide first, the sweaty aubergine last), six rounds', () => {
  assert.strictEqual(R.HERO_IDS.length, 8);
  for (const id of R.HERO_IDS) {
    const h = R.HEROES[id];
    assert.ok(R.WEAPONS[h.weapon], id);
    assert.ok(h.special && h.special.cd > 0, id);
  }
  assert.strictEqual(R.ROUNDS.length, 6);
  assert.strictEqual(R.ROUNDS[0].boss, 'meownicide');
  assert.strictEqual(R.BOSSES.meownicide.name, 'MEOWNICIDE');
  for (const r of R.ROUNDS) assert.ok(R.BOSSES[r.boss], r.name);
  const last = R.BOSSES[R.ROUNDS[5].boss];
  assert.ok(last.final && last.sweat && last.icon === '🍆');
  assert.ok(last.attacks.some(([, , o]) => o.icon === '💦'), 'the final boss throws sweat drops');
  for (const id of Object.keys(R.EVOLUTIONS)) assert.ok(R.WEAPONS[id] && R.PASSIVES[R.EVOLUTIONS[id].with], id);
  for (let i = 0; i < 6; i++) assert.strictEqual(R.shopFor(i).length, 6);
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

test.after(() => server.close());
