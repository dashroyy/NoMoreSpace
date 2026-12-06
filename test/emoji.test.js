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

test('the cast: twelve heroes with specials, eleven bosses (Meownicide first, the sweaty aubergine last), eleven rounds', () => {
  assert.strictEqual(R.HERO_IDS.length, 12);
  for (const id of R.HERO_IDS) {
    const h = R.HEROES[id];
    assert.ok(R.WEAPONS[h.weapon], id);
    assert.ok(h.special && h.special.cd > 0, id);
  }
  assert.strictEqual(R.ROUNDS.length, 11);
  assert.strictEqual(R.ROUNDS[0].boss, 'meownicide');
  assert.strictEqual(R.BOSSES.meownicide.name, 'MEOWNICIDE');
  for (const r of R.ROUNDS) assert.ok(R.BOSSES[r.boss], r.name);
  const last = R.BOSSES[R.ROUNDS[5].boss];
  assert.ok(last.final && last.sweat && last.icon === '🍆');
  assert.ok(last.attacks.some(([, , o]) => o.icon === '💦'), 'the final boss throws sweat drops');
  for (const id of Object.keys(R.EVOLUTIONS)) assert.ok(R.WEAPONS[id] && R.PASSIVES[R.EVOLUTIONS[id].with], id);
  for (let i = 0; i < R.ROUNDS.length; i++) assert.strictEqual(R.shopFor(i).length, 6);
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
  assert.strictEqual(a.hearts, 5, 'Smiley starts with 5 hearts');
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
  // (and Classic's chiptunes, and Nightmare's darker ones)
  for (const style of ['intro', 'wave', 'dark', 'boss', 'final', 'break', 'chipboss', 'chipfinal', 'chipbreak', 'nightwave', 'nightboss']) assert.ok(score.includes(`  ${style}: { bpm`), style);
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  for (const call of ["'chipbreak' : 'intro'", "'final' : 'boss'", "'chipfinal' : st.nightmare ? 'nightboss' : 'chipboss'", "st.nightmare ? 'nightwave' : 'chip'", "'chipbreak' : 'break'", 'S.intensity(', 'S.danger(', "S.stinger('boss')", "S.stinger('victory')"]) assert.ok(game.includes(call), call);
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

test('★ power stars: a weapon at its top level keeps going on the cards, harder and faster, five stars at most', () => {
  const a = new R.Arena({ random: seeded(31), hero: 'knight' });
  a.startRound(2);
  a.weapons = { beam: 4 };
  assert.ok(!a.cardOptions().some((c) => c.kind === 'star'), 'not before its top level');
  a.weapons.beam = R.WEAPONS.beam.max;
  const card = a.cardOptions().find((c) => c.kind === 'star');
  assert.ok(card && card.id === 'beam' && card.level === 1);
  a.picks = 1;
  a.take(card);
  assert.strictEqual(a.stars.beam, 1);
  assert.ok(a.drain().some((e) => e.type === 'star' && e.id === 'beam' && e.n === 1));
  // harder: on enemies and on the boss, only for that weapon
  const hit = (src, n) => {
    a.stars.beam = n;
    a.src = src;
    const e = a.spawn('rock', { x: 300, y: 300 });
    e.hp = 1000;
    a.damage(e, 10, true);
    return 1000 - e.hp;
  };
  assert.strictEqual(hit('beam', 0), 10);
  assert.ok(Math.abs(hit('beam', 3) - 10 * (1 + 3 * R.STARS.dmg)) < 1e-9);
  assert.strictEqual(hit('spread', 3), 10, 'another weapon is not');
  a.startBoss();
  a.boss.entering = false;
  const hp = a.boss.hp;
  a.src = 'beam';
  a.hurtBoss(10);
  assert.ok(Math.abs(hp - a.boss.hp - 10 * (1 + 3 * R.STARS.dmg)) < 1e-9);
  // faster: more volleys in the same time
  const volleys = (n) => {
    const b = new R.Arena({ random: seeded(31), hero: 'knight' });
    b.startRound(2);
    b.weapons = { beam: 5 };
    b.stars = { beam: n };
    b.enemies = [];
    let v = 0;
    for (let i = 0; i < 600; i++) {
      b.shots = [];
      b.fire(1 / 60);
      if (b.shots.some((s) => s.kind === 'beam')) v++;
    }
    return v;
  };
  assert.ok(volleys(5) > volleys(0) * 1.2, `${volleys(5)} vs ${volleys(0)} volleys`);
  // five at most
  a.stars.beam = R.STARS.max;
  assert.ok(!a.cardOptions().some((c) => c.kind === 'star' && c.id === 'beam'));
  // the results show them (and Classic's gun level)
  const s = sanitizeSnap({ ...a.snapshot(), st: { beam: 9, nope: 2 }, gl: 99 });
  assert.deepStrictEqual(s.st, { beam: R.STARS.max });
  assert.strictEqual(s.gl, R.CLASSIC.gunMax);
  const render = fs.readFileSync(path.join(ROOT, 'public/js/emoji/render.js'), 'utf8');
  assert.ok(render.includes("c.kind === 'star'"), 'the card has its own look');
  // the robots like them too
  const bot = new R.Arena({ random: seeded(32), hero: 'knight' });
  bot.weapons = { beam: 5 };
  bot.cards = [{ kind: 'star', id: 'beam', level: 1 }, { kind: 'passive', id: 'speed', level: 1 }];
  bot.picks = 1;
  botPick(bot);
  assert.strictEqual(bot.stars.beam, 1);
});

test('🛟 nobody is knocked out in the Warm-up: the last heart is saved, and every heart comes back after it (not in Nightmare)', () => {
  const lastHit = (opts, round) => {
    const a = new R.Arena({ random: seeded(8), hero: 'knight', ...opts });
    a.startRound(round);
    a.hearts = 1;
    a.clean = 40;
    a.chain = 12;
    a.player.inv = 0;
    a.hurtPlayer('poo');
    return a;
  };
  for (const opts of [{}, { classic: true }, { wide: true }]) {
    const a = lastHit(opts, 0);
    assert.ok(a.alive && a.hearts === 1 && a.phase !== 'dead', `still in the game (${JSON.stringify(opts)})`);
    assert.ok(a.safeRound());
    assert.ok(a.player.inv >= R.WARMUP.inv, 'a moment of safety');
    assert.ok(a.noHitMult() === 1 && a.chain === 0, 'it still costs the multiplier and the streak');
    const ev = a.drain();
    assert.ok(ev.some((e) => e.type === 'hurt' && e.saved && e.hearts === 1) && !ev.some((e) => e.type === 'ko'));
    // the hit before it still takes a heart, as ever
    a.hearts = 3;
    a.player.inv = 0;
    a.hurtPlayer('poo');
    assert.strictEqual(a.hearts, 2);
    // and the Warm-up over, every heart is back
    a.startBreak();
    assert.strictEqual(a.hearts, a.maxHearts);
    assert.ok(a.drain().some((e) => e.type === 'refill'));
  }
  // after the Warm-up it counts again; and Nightmare never had a safety net
  for (const [opts, round] of [[{}, 1], [{ nightmare: true }, 0]]) {
    const a = lastHit(opts, round);
    assert.ok(!a.alive && a.hearts === 0 && !a.safeRound(), `knocked out (${JSON.stringify(opts)}, round ${round + 1})`);
  }
  const b = new R.Arena({ random: seeded(8), hero: 'knight' });
  b.startRound(1);
  b.hearts = 1;
  b.startBreak();
  assert.strictEqual(b.hearts, 1, 'no free hearts after the other rounds');
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  assert.ok(game.includes("case 'refill'") && game.includes('SAVED!'), 'the game shows both');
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
  // Quick jumps ahead (its last round well short of the top: two rounds of upgrades is not five; robots beat its
  // final boss about as often as Full's), Full goes by the round, Extended climbs one step per round
  assert.deepStrictEqual([0, 1, 2].map((i) => R.tierFor(LENGTHS.quick, i)), [0, 2, 3]);
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map((i) => R.tierFor(LENGTHS.full, i)), [0, 1, 2, 3, 4, 5]);
  assert.deepStrictEqual(LENGTHS.extended.map((_, i) => R.tierFor(LENGTHS.extended, i)), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  // a boss met later is tougher: Octo-Doom as the eighth round of nine
  // (and every boss a little tougher the further in you are, as you carry more relics by then)
  const a = new R.Arena({ random: seeded(1) });
  a.startRound(4, 7);
  a.startBoss();
  assert.strictEqual(a.boss.maxHp, Math.round(R.BOSSES.octo.hp * ((1 + 7) / (1 + 4)) * (1 + 7 * 0.07)));
  // ...and the same boss in Full has its own round's strength
  const b = new R.Arena({ random: seeded(1) });
  b.startRound(4, 4);
  b.startBoss();
  assert.strictEqual(b.boss.maxHp, Math.round(R.BOSSES.octo.hp * (1 + 4 * 0.07)));
  assert.ok(a.boss.maxHp > b.boss.maxHp);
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

test('boss lasers warn first (a yellow line, harmless) and then fire; a tractor beam hauls you up', () => {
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
  assert.strictEqual(a.hearts, a.maxHearts, 'the yellow line does not hurt');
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
      for (const [kind, every] of plan.boss.attacks) assert.ok(['spread', 'ring', 'aimed', 'spiral', 'rain', 'summon', 'bombs', 'laser', 'tractor', 'sweep', 'rise', 'lunge', 'lob', 'avalanche', 'gust'].includes(kind) && every > 0, kind);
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

// ---- roguelite treasures: relics, deals, synergies, shrines, the run summary, hats ----

// an arena in round 2's wave with nothing on screen yet
function quiet(seed = 30, hero = 'classic', round = 1, tier = round) {
  const a = new R.Arena({ random: seeded(seed), hero });
  a.startRound(round, tier);
  a.enemies = [];
  a.player.inv = 0;
  a.drain();
  return a;
}

test('treasure: a beaten boss drops a chest, flying into it deals three relics, the one you take lasts the game', () => {
  for (const id of R.RELIC_IDS) {
    const rl = R.RELICS[id];
    assert.ok(R.RARITY[rl.rarity] && rl.icon && rl.name && rl.desc.length > 5, id);
  }
  for (const r of Object.keys(R.RARITY)) assert.ok(R.RELIC_IDS.filter((id) => R.RELICS[id].rarity === r).length >= 3, `enough ${r} relics`);
  const a = quiet(21);
  a.startBoss();
  a.boss.entering = false;
  a.hurtBoss(a.boss.hp + 1);
  assert.strictEqual(a.phase, 'cleared');
  const chest = a.pickups.find((k) => k.kind === 'chest');
  assert.ok(chest && R.RARITY[chest.rarity], 'a chest dropped');
  assert.ok(a.drain().some((e) => e.type === 'chestDrop'));
  // it floats down and waits for you
  a.pickups = [chest];
  for (let i = 0; i < 40; i++) a.updatePickups(0.1);
  assert.ok(!chest.gone && chest.y === 560);
  const picks = a.picks;
  a.player.x = chest.x;
  a.player.y = chest.y;
  a.updatePickups(0.016);
  assert.ok(chest.gone && a.picks === picks + 1);
  assert.ok(a.drain().some((e) => e.type === 'chest'));
  assert.ok(a.pickups.filter((k) => k.kind === 'coin').length >= 6, 'coins spill out');
  // three different relics: one as rare as the chest, none rarer
  const order = ['common', 'rare', 'legendary'];
  assert.strictEqual(a.cards.length, 3);
  assert.ok(a.cards.every((c) => c.kind === 'relic' && c.chest && R.RELICS[c.id]));
  assert.strictEqual(new Set(a.cards.map((c) => c.id)).size, 3);
  assert.ok(a.cards.some((c) => c.rarity === chest.rarity));
  assert.ok(a.cards.every((c) => order.indexOf(c.rarity) <= order.indexOf(chest.rarity)));
  const pick = a.cards[1];
  a.take(pick);
  assert.ok(a.relics[pick.id] && a.relicPending.length === 0);
  assert.ok(a.drain().some((e) => e.type === 'relic' && e.id === pick.id));
  for (let i = 0; i < 30; i++) assert.ok(!a.relicCards('legendary').some((c) => c.id === pick.id), 'never offered twice');
  // a chest nobody flew into opens by itself in the break, before the usual cards
  const b = quiet(22, 'classic', 2);
  b.pickups.push({ id: 999, kind: 'chest', rarity: 'legendary', x: 300, y: 200, vx: 0, vy: 0, t: 0, life: 999 });
  b.startBreak();
  assert.ok(!b.pickups.some((k) => k.kind === 'chest'));
  assert.ok(b.cards.every((c) => c.chest) && b.cards.some((c) => c.rarity === 'legendary'));
  assert.strictEqual(b.picks, 2, 'the relic, then the pick for surviving the round');
  b.take(b.cards[0]);
  assert.ok(b.cards && !b.cards.some((c) => c.chest));
  // with every relic owned, a chest still gives something
  const c = quiet(23);
  for (const id of R.RELIC_IDS) c.relics[id] = true;
  assert.deepStrictEqual(c.relicCards('rare').map((x) => x.kind), ['coins', 'heal']);
  // the final boss gives the ending, not a chest
  const f = quiet(24, 'classic', 5);
  f.startBoss();
  f.boss.entering = false;
  f.hurtBoss(f.boss.hp + 1);
  assert.ok(f.ascended && !f.pickups.some((k) => k.kind === 'chest'));
});

test('relics change the game: crown, clover, love, wish, teddy, the Phoenix Egg, hourglass, glove, piggy bank', () => {
  const crown = quiet();
  crown.gainRelic('crown');
  crown.addScore(100);
  assert.strictEqual(crown.score, 125);
  const clover = quiet();
  const crit = clover.critChance();
  clover.gainRelic('clover');
  assert.strictEqual(clover.critChance(), crit * 2);
  const love = quiet();
  love.hearts = 1;
  const mh = love.maxHearts;
  love.gainRelic('love');
  assert.ok(love.maxHearts === Math.min(R.PLAYER.maxHearts, mh + 2) && love.hearts === love.maxHearts);
  const wish = quiet();
  wish.weapons = { beam: 2, spread: 1 };
  wish.gainRelic('wish');
  assert.deepStrictEqual(wish.weapons, { beam: 3, spread: 2 });
  // the Teddy Bear shrugs off a hit now and then (1 in 7)
  const teddy = quiet();
  teddy.gainRelic('teddy');
  const h = teddy.hearts;
  teddy.random = () => 0;
  teddy.hurtPlayer('bullet');
  assert.strictEqual(teddy.hearts, h);
  assert.ok(teddy.drain().some((e) => e.type === 'teddy'));
  teddy.player.inv = 0;
  teddy.random = () => 0.5;
  teddy.hurtPlayer('bullet');
  assert.strictEqual(teddy.hearts, h - 1);
  // the Phoenix Egg: knocked out once, back with 2 hearts; the second time is for real
  const egg = quiet();
  egg.gainRelic('chick');
  egg.hearts = 1;
  egg.hurtPlayer('bullet');
  assert.ok(egg.alive && egg.hearts === 2 && egg.player.inv >= 3);
  assert.ok(egg.drain().some((e) => e.type === 'reborn'));
  egg.hearts = 1;
  egg.player.inv = 0;
  egg.hurtPlayer('bullet');
  assert.ok(!egg.alive);
  // the Hourglass: losing a heart slows time
  const glass = quiet();
  glass.gainRelic('hourglass');
  glass.hurtPlayer('bullet');
  assert.ok(glass.warpT >= 3 && glass.drain().some((e) => e.type === 'warp' && e.relic));
  // the Lucky Glove: every high five heals
  const glove = quiet();
  glove.gainRelic('glove');
  glove.hearts = 1;
  glove.collect({ kind: 'hand' });
  assert.strictEqual(glove.hearts, 2);
  // the Piggy Bank: coins every round
  const pig = quiet();
  pig.gainRelic('piggy');
  const coins = pig.coins;
  pig.startRound(2, 2);
  assert.strictEqual(pig.coins, coins + 6);
  // relics only come once
  const twice = quiet();
  twice.gainRelic('love');
  const mh2 = twice.maxHearts;
  twice.gainRelic('love');
  twice.gainRelic('nonsense');
  assert.ok(twice.maxHearts === mh2 && !twice.relics.nonsense);
});

test('relics against sabotage and for fighting: crystal ball, ping pong, storm cloud, volcano, lucky bone', () => {
  // the Crystal Ball halves what is sent at you (amounts and times)
  const crystal = quiet();
  crystal.gainRelic('crystal');
  crystal.applyAttack('poos', 6, 'x');
  crystal.applyAttack('fog', 1, 'x', 8);
  assert.strictEqual(crystal.incoming[0].n, 3);
  assert.strictEqual(crystal.incoming[1].dur, 4);
  // Ping Pong: a third of it bounces on to your own target (and never lands on you)
  const pong = quiet();
  pong.gainRelic('pong');
  pong.random = () => 0.1;
  pong.applyAttack('poos', 4, 'x');
  assert.strictEqual(pong.incoming.length, 0);
  const ev = pong.drain();
  assert.ok(ev.some((e) => e.type === 'attack' && e.kind === 'poos' && e.n === 4 && e.via === 'bounce'));
  assert.ok(ev.some((e) => e.type === 'pong'));
  pong.random = () => 0.9;
  pong.applyAttack('poos', 4, 'x');
  assert.strictEqual(pong.incoming.length, 1);
  // the Storm Cloud: lightning every second (its damage is the storm's in the summary)
  const storm = quiet();
  storm.gainRelic('storm');
  storm.spawn('aub', { x: 300, y: 300 });
  const hp = storm.enemies[0].hp;
  storm.stormTick(0.5);
  assert.strictEqual(storm.enemies[0].hp, hp, 'not yet');
  storm.stormTick(0.6);
  assert.ok(storm.enemies[0].hp < hp && storm.dmg.storm > 0);
  assert.ok(storm.drain().some((e) => e.type === 'strike'));
  storm.startBreak();
  storm.stormTick(5);
  assert.ok(!storm.drain().some((e) => e.type === 'strike'), 'no lightning in the break');
  // the Volcano: a kill erupts and burns what is close (not what is far)
  const vol = quiet();
  vol.gainRelic('volcano');
  for (const x of [300, 340, 600]) vol.spawn('aub', { x, y: 300 });
  const [e1, e2, e3] = vol.enemies;
  const hp2 = e2.hp;
  const hp3 = e3.hp;
  vol.damage(e1, 999, true);
  assert.ok(e2.hp < hp2 && e3.hp === hp3 && vol.dmg.volcano > 0);
  assert.ok(vol.drain().some((e) => e.type === 'erupt'));
  // the Lucky Bone: now and then a heart drops (it heals, or pays when you are full)
  const bone = quiet();
  bone.gainRelic('bone');
  bone.random = () => 0.005;
  bone.spawn('germ', { x: 300, y: 300 });
  bone.damage(bone.enemies[0], 99, true);
  const heart = bone.pickups.find((k) => k.kind === 'heart');
  assert.ok(heart);
  bone.hearts = 1;
  bone.collect(heart);
  assert.strictEqual(bone.hearts, 2);
  const c0 = bone.coins;
  bone.hearts = bone.maxHearts;
  bone.collect({ kind: 'heart' });
  assert.strictEqual(bone.coins, c0 + 3);
});

test('deals: a break may offer one in place of the third card; never in round 1, never mid-fight, never picked for you', () => {
  for (const id of R.PACT_IDS) assert.ok(R.PACTS[id].icon && R.PACTS[id].good && R.PACTS[id].bad, id);
  let offered = 0;
  for (let s = 1; s <= 80; s++) {
    const a = quiet(s, 'classic', 2);
    a.startBreak();
    const deal = a.cards.findIndex((c) => c.kind === 'pact');
    if (deal >= 0) {
      offered += 1;
      assert.strictEqual(deal, 2, 'always the third card');
    }
    // the first round (tier 0) never offers one, and nor does a level-up mid-fight
    const first = quiet(s, 'classic', 0);
    first.startBreak();
    assert.ok(!first.cards.some((c) => c.kind === 'pact'));
    const mid = quiet(s, 'classic', 3);
    mid.gainXp(R.xpFor(1));
    assert.ok(mid.cards && !mid.cards.some((c) => c.kind === 'pact'));
  }
  assert.ok(offered >= 10 && offered <= 45, `offered in ${offered} breaks out of 80`);
  // at most three deals a game
  const full = quiet(5, 'classic', 2);
  for (const id of ['greed', 'chaos', 'fever']) full.makePact(id);
  full.random = () => 0;
  full.startBreak();
  assert.ok(!full.cards.some((c) => c.kind === 'pact'));
  // when time runs out, the card taken for you is never the deal
  for (let s = 1; s <= 20; s++) {
    const a = quiet(s, 'classic', 2);
    a.startBreak();
    a.cards[2] = { kind: 'pact', id: 'blood', level: 0 };
    a.picks = 1;
    a.autoPick();
    assert.ok(!a.pacts.blood);
  }
});

test('deals have a price: blood, greed, chaos, fever, zombie, void', () => {
  const blood = quiet();
  const m = blood.might();
  const mh = blood.maxHearts;
  blood.take({ kind: 'pact', id: 'blood', level: 0 });
  assert.ok(Math.abs(blood.might() - m * 1.5) < 1e-9 && blood.maxHearts === mh - 1);
  assert.ok(blood.drain().some((e) => e.type === 'pact' && e.id === 'blood'));
  // greed: double coins, dearer shop
  const greed = quiet();
  greed.makePact('greed');
  const item = greed.shop[0];
  assert.strictEqual(greed.priceOf(item), Math.round(item.price * 1.5));
  const c = greed.coins;
  greed.collect({ kind: 'coin', value: 1 });
  assert.strictEqual(greed.coins, c + 2);
  greed.coins = greed.priceOf(item) - 1;
  assert.ok(!greed.buySlot(0), 'the old price is not enough');
  greed.coins += 1;
  assert.ok(greed.buySlot(0) && greed.coins === 0);
  // chaos: points ×1.3, tougher enemies
  const chaos = quiet(31);
  const calm = quiet(31);
  chaos.makePact('chaos');
  chaos.addScore(100);
  assert.strictEqual(chaos.score, 130);
  chaos.spawn('aub', { x: 300, y: 300 });
  calm.spawn('aub', { x: 300, y: 300 });
  assert.ok(Math.abs(chaos.enemies[0].hp / calm.enemies[0].hp - 1.3) < 0.08);
  // fever: faster shooting
  const fever = quiet();
  const rate = fever.fireRate();
  fever.makePact('fever');
  assert.ok(Math.abs(fever.fireRate() - rate * 1.3) < 1e-9);
  // zombie: +2 hearts, but high fives stop healing
  const zombie = quiet();
  const zh = zombie.maxHearts;
  zombie.makePact('zombie');
  assert.strictEqual(zombie.maxHearts, Math.min(R.PLAYER.maxHearts, zh + 2));
  zombie.hearts = 1;
  for (let i = 0; i < 4; i++) zombie.collect({ kind: 'hand' });
  assert.strictEqual(zombie.hearts, 1);
  // void: a legendary relic now, and the no-hit bonus stops at ×3
  const voidDeal = quiet();
  voidDeal.makePact('void');
  assert.ok(Object.keys(voidDeal.relics).some((id) => R.RELICS[id].rarity === 'legendary'));
  voidDeal.clean = 999;
  assert.strictEqual(voidDeal.noHitMult(), 3);
  voidDeal.clean = 40;
  assert.strictEqual(voidDeal.noHitProgress().next, null, 'nothing more to aim for');
  const plain = quiet();
  plain.clean = 999;
  assert.ok(plain.noHitMult() > 3);
});

test('synergies: two things that work together are found the moment you have both (once); planets eat bullets, love bombs explode', () => {
  for (const id of R.SYNERGY_IDS) {
    const s = R.SYNERGIES[id];
    assert.ok(s.icons.length === 2 && s.name && s.desc && s.needs.length === 2, id);
    for (const [t, k] of s.needs) assert.ok(t === 'w' ? R.WEAPONS[k] : R.PASSIVES[k], `${id} needs ${k}`);
  }
  const a = quiet(40);
  a.take({ kind: 'weapon', id: 'garlic', level: 1 });
  assert.ok(!a.syn.stinky);
  a.take({ kind: 'weapon', id: 'orbit', level: 1 });
  assert.ok(a.syn.stinky);
  assert.strictEqual(a.drain().filter((e) => e.type === 'synergy' && e.id === 'stinky').length, 1);
  a.take({ kind: 'weapon', id: 'orbit', level: 2 });
  a.startRound(2, 2);
  assert.ok(!a.drain().some((e) => e.type === 'synergy'), 'found once');
  // Gravity Well: the planets eat enemy bullets
  const g = quiet(41);
  g.weapons.orbit = 1;
  g.passives.magnet = 1;
  g.checkSynergies();
  assert.ok(g.syn.gravity);
  g.t = 5;
  const o = g.orbiters()[0];
  g.foes.push({ x: o.x, y: o.y, vx: 0, vy: 0, r: 8, life: 2 }, { x: 20, y: 20, vx: 0, vy: 0, r: 8, life: 2 });
  g.updateShots(0.001);
  assert.strictEqual(g.foes.length, 1, 'the bullet on the planet is gone, the far one is not');
  assert.ok(g.drain().some((e) => e.type === 'eat'));
  // Love Bombs: love missiles carry a blast
  const lb = quiet(42);
  lb.weapons = { hearts: 1, rockets: 1 };
  lb.checkSynergies();
  assert.ok(lb.syn.lovebomb);
  for (let i = 0; i < 40 && !lb.shots.some((s) => s.kind === 'heart'); i++) lb.fire(0.05);
  assert.ok(lb.shots.filter((s) => s.kind === 'heart').every((s) => s.blast > 0));
  // Air Strike: the wingmen launch rockets
  const air = quiet(43);
  air.weapons = { wingmen: 1, rockets: 1 };
  air.checkSynergies();
  assert.ok(air.syn.airstrike);
  air.fire(0.05);
  const wing = air.wingmen();
  assert.ok(air.shots.some((s) => s.kind === 'rocket' && wing.some((w) => Math.abs(w.x - s.x) < 1)));
});

test('shrines: a surprise event in later rounds; hover over one with the coins to pray, without them it tells you the price', () => {
  assert.ok(R.EVENTS.shrine && R.EVENTS.shrine.good && R.EVENTS.shrine.min >= 1);
  let planned = false;
  for (let s = 1; s <= 300 && !planned; s++) for (let i = 1; i < 6; i++) if (R.planRound(s, i, i, i).happenings.some((h) => h.id === 'shrine')) planned = true;
  assert.ok(planned, 'shrines turn up in the plans');
  for (let s = 1; s <= 60; s++) assert.ok(!R.planRound(s, 0, 0, 0).happenings.some((h) => h.id === 'shrine'), 'never in the warm-up');
  const a = quiet(50, 'classic', 2);
  a.runHappening('shrine');
  const sh = a.pickups.find((k) => k.kind === 'shrine');
  assert.ok(sh && sh.cost === 10 + 2 * 3, 'dearer later on');
  a.t = 30; // (well into the game)
  a.coins = 0;
  a.player.x = sh.x;
  a.player.y = sh.y;
  for (let i = 0; i < 20; i++) a.updatePickups(0.1);
  assert.ok(!sh.gone, 'no coins, no blessing');
  assert.ok(a.drain().some((e) => e.type === 'text' && e.text.includes(String(sh.cost))));
  a.coins = 50;
  for (let i = 0; i < 6; i++) a.updatePickups(0.1);
  assert.ok(!sh.gone, 'it takes a moment');
  for (let i = 0; i < 4; i++) a.updatePickups(0.1);
  assert.ok(sh.gone && a.coins === 50 - sh.cost);
  assert.ok(a.drain().some((e) => e.type === 'shrine'));
  // every kind of blessing (or none)
  const gifts = new Set();
  for (let s = 1; s <= 80; s++) {
    const b = quiet(s, 'classic', 2);
    b.coins = 99;
    b.hearts = 1;
    b.runHappening('shrine');
    b.drain();
    b.pray(b.pickups.find((k) => k.kind === 'shrine'));
    const gift = b.drain().find((e) => e.type === 'shrine').gift;
    gifts.add(gift);
    if (gift === 'relic') assert.ok(b.relicPending.length === 1 && b.cards.every((c) => c.kind === 'relic'));
    if (gift === 'heal') assert.strictEqual(b.hearts, b.maxHearts);
    if (gift === 'gifts') assert.strictEqual(b.pickups.filter((k) => k.kind === 'box').length, 2);
  }
  assert.deepStrictEqual([...gifts].sort(), ['gifts', 'heal', 'nothing', 'relic']);
  // one nobody visited is gone by the break; and it fades away on its own
  const c = quiet(51, 'classic', 2);
  c.runHappening('shrine');
  c.startBreak();
  assert.ok(!c.pickups.some((k) => k.kind === 'shrine'));
  const d = quiet(52, 'classic', 2);
  d.runHappening('shrine');
  d.player.y = 900;
  for (let i = 0; i < 170; i++) d.updatePickups(0.1);
  assert.ok(!d.pickups.some((k) => k.kind === 'shrine'));
});

test('the run summary: damage by source, the build and the best chain reach the results; junk is dropped', () => {
  const a = quiet(60);
  a.src = 'beam';
  a.tally(30);
  a.src = 'zap';
  a.tally(10);
  assert.deepStrictEqual(a.damageShare(), [['beam', 75], ['zap', 25]]);
  // overkill does not count, and a smart bomb's damage is the bomb's
  a.dmg = {};
  a.spawn('aub', { x: 300, y: 300 });
  const hp = a.enemies[0].hp;
  a.src = 'beam';
  a.damage(a.enemies[0], 999, true);
  assert.strictEqual(a.dmg.beam, hp);
  a.dmg = {};
  a.spawn('aub', { x: 300, y: 300 });
  a.useBomb();
  assert.deepStrictEqual(Object.keys(a.dmg), ['bomb']);
  for (const src of Object.values(R.SHOT_SRC)) assert.ok(R.DMG_SOURCES.includes(src), src);
  // what a snapshot carries
  a.gainRelic('crown');
  a.makePact('greed');
  a.weapons.garlic = 1;
  a.weapons.orbit = 1;
  a.checkSynergies();
  const snap = sanitizeSnap(a.snapshot());
  assert.deepStrictEqual(snap.rl, ['crown']);
  assert.deepStrictEqual(snap.pc, ['greed']);
  assert.ok(snap.sy.includes('stinky'));
  assert.deepStrictEqual(snap.dm, [['bomb', 100]]);
  // junk from a client is dropped
  const junk = sanitizeSnap({ rl: ['crown', 'constructor', '__proto__', 'crown', 7], pc: ['toString', 'void'], sy: [{}], ev: ['beam', 'hasOwnProperty'], dm: [['beam', 999], ['__proto__', 5], 'x', ['storm', -3], ['beam', 20]], bc: 'lots', gz: -5 });
  assert.deepStrictEqual(junk.rl, ['crown']);
  assert.deepStrictEqual(junk.pc, ['void']);
  assert.deepStrictEqual(junk.sy, []);
  assert.deepStrictEqual(junk.ev, ['beam']);
  assert.deepStrictEqual(junk.dm, [['beam', 20], ['storm', 0]]);
  assert.ok(junk.bc === 0 && junk.gz === 0);
  assert.deepStrictEqual(sanitizeSnap({}).dm, []);
});

test('hats and tickets: tickets from every game win hats; a hat is only for looks, checked by the server and shown to all', () => {
  assert.strictEqual(R.ticketsFor({ score: 0 }), 1, 'a ticket just for playing');
  assert.strictEqual(R.ticketsFor({ score: 120000 }), 3);
  assert.strictEqual(R.ticketsFor({ score: 120000, rank: 1 }), 6);
  assert.strictEqual(R.ticketsFor({ score: 1e9, rank: 1, ascended: true }), 10, 'ten at most');
  assert.strictEqual(R.ticketsFor(), 1);
  let last = 0;
  for (const id of R.HAT_IDS) {
    assert.ok(R.HATS[id].icon && R.HATS[id].tickets > last, id);
    last = R.HATS[id].tickets;
  }
  const g = new EmojiGame('TEST', { random: seeded(70) });
  const h = g.addPlayer('Host', 'classic', 'top');
  assert.strictEqual(h.hat, 'top');
  assert.strictEqual(g.addPlayer('Junk', 'classic', '__proto__').hat, null);
  assert.strictEqual(g.addPlayer('Junk2', 'classic', { evil: true }).hat, null);
  g.addBot(h.id);
  assert.strictEqual(g.viewFor(h.id).players.find((p) => p.id === h.id).hat, 'top');
  g.start(h.id, 0);
  g.tick(5000);
  g.snap(h.id, { sc: 1234, rl: ['crown', 'nope'], pc: ['greed'], sy: ['stinky'], ev: ['beam'], dm: [['beam', 70], ['bomb', 30]], bc: 12, gz: 40, w: { beam: 5 } });
  g.end(6000);
  const mine = g.results.find((r) => r.id === h.id);
  assert.strictEqual(mine.hat, 'top');
  assert.deepStrictEqual(mine.relics, ['crown']);
  assert.deepStrictEqual(mine.pacts, ['greed']);
  assert.deepStrictEqual(mine.synergies, ['stinky']);
  assert.deepStrictEqual(mine.evolved, ['beam']);
  assert.deepStrictEqual(mine.damage, [['beam', 70], ['bomb', 30]]);
  assert.ok(mine.bestChain === 12 && mine.grazes === 40);
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  for (const tab of ['relics', 'deals', 'synergies']) assert.ok(main.includes(`['${tab}',`), tab);
  assert.ok(main.includes('id="wardrobe"') && main.includes('ticketsFor'));
});

test('later rounds are tougher, to match the treasure you carry: tougher enemies, sturdier and faster bosses', () => {
  const at = (tier) => {
    const a = quiet(80, 'classic', 2, tier);
    a.spawn('aub', { x: 300, y: 300 });
    const hp = a.enemies[0].hp;
    a.enemies = [];
    a.startBoss();
    return { hp, boss: a.boss };
  };
  const early = at(2);
  const late = at(6);
  assert.ok(late.hp > early.hp);
  assert.ok(late.boss.maxHp > early.boss.maxHp && late.boss.fury > early.boss.fury && early.boss.fury === 1);
});

test("a shield that takes a hit puts out the fire under you and keeps you safe a moment: the multiplier lives on", () => {
  const a = new R.Arena({ random: seeded(31), hero: 'classic' });
  a.startRound(0, 0);
  a.spawnT = { poo: 99, germ: 99 };
  a.handT = 99;
  a.enemies = [];
  a.clean = 40;
  a.shield = 1;
  const p = a.player;
  const hearts = a.hearts;
  // a bomb goes off right where you stand (its fire burns on afterwards)
  const b = a.spawn('bomb');
  b.x = p.x;
  b.y = p.y;
  b.stage = 'boom';
  b.timer = 0.05;
  a.drain();
  const seen = [];
  for (let i = 0; i < 240; i++) {
    a.update(1 / 60, { x: p.tx, y: p.ty });
    seen.push(...a.drain());
  }
  assert.ok(seen.some((e) => e.type === 'shieldPop' && e.mult === 3), 'the shield took the blast');
  assert.ok(!seen.some((e) => e.type === 'hurt' || e.type === 'multLost'), 'and nothing got through after it');
  assert.strictEqual(a.hearts, hearts);
  assert.strictEqual(a.shield, 0);
  assert.ok(a.noHitMult() >= 3);
});

// ---------------------------------------------------------------------------
// Classic: the simple old arcade game
// ---------------------------------------------------------------------------
function classicArena(seed = 40, round = 1, tier = round) {
  const a = new R.Arena({ random: seeded(seed), hero: 'robo', mutator: 'giants', classic: true });
  a.startRound(round, tier, R.planRound(1234, round, round, tier));
  a.enemies = [];
  a.spawnT = {};
  for (const k of Object.keys(a.plan.spawns)) a.spawnT[k] = 999;
  a.handT = 999;
  a.player.inv = 0;
  a.drain();
  return a;
}

test('Classic: everybody flies the same ship, plays the hand-made stage, and has no shop, cards, coins or twists', () => {
  const a = classicArena();
  assert.ok(a.classic);
  assert.strictEqual(a.hero, 'classic', 'everybody is Smiley (asked for Robo)');
  assert.strictEqual(a.mutator, null, 'no twists');
  assert.strictEqual(a.hearts, R.CLASSIC.hearts);
  assert.strictEqual(a.maxHearts, R.CLASSIC.hearts);
  assert.deepStrictEqual(a.weapons, { beam: 1 });
  assert.strictEqual(a.gun(), 1);
  assert.strictEqual(a.bombs, R.CLASSIC.bombs);
  assert.deepStrictEqual(a.shop, []);
  assert.deepStrictEqual(a.plan.happenings, [], 'the hand-made stage, not the procedural one');
  assert.strictEqual(a.plan.wave, R.ROUNDS[1].wave);
  // kills drop no gems, coins or gifts
  for (let i = 0; i < 5; i++) a.kill(a.spawn('poo', { x: 200, y: 200 }));
  assert.ok(!a.pickups.some((k) => ['gem', 'gem5', 'coin', 'box'].includes(k.kind)));
  // no docking at the bottom: the whole field is yours
  for (let i = 0; i < 60; i++) a.update(1 / 30, { x: 320, y: R.FIELD.h + 200 });
  assert.ok(a.player.y > R.FIELD.h - 40 && !a.docked);
  // the break hands out no picks
  a.startBreak();
  assert.strictEqual(a.picks, 0);
  assert.strictEqual(a.cards, null);
});

test('Classic: every button is the bomb (with a moment between two), and there is no special', () => {
  const a = classicArena(41);
  const cd = a.specialCd;
  a.update(0.05, { x: 320, y: 700, special: true });
  assert.strictEqual(a.bombs, R.CLASSIC.bombs - 1);
  assert.strictEqual(a.specialCd, cd);
  a.update(0.05, { x: 320, y: 700, fire: true });
  assert.strictEqual(a.bombs, R.CLASSIC.bombs - 1, 'a double-click does not waste a second bomb');
  for (let i = 0; i < 14; i++) a.update(0.05, { x: 320, y: 700 });
  a.update(0.05, { x: 320, y: 700, bomb: true });
  assert.strictEqual(a.bombs, R.CLASSIC.bombs - 2);
  assert.strictEqual(a.useSpecial(), false);
  // and the robots never reach for a special
  const brain = newBrain(1, seeded(3));
  a.boss = { x: 320, y: 150, r: 50 };
  for (let i = 0; i < 50; i++) assert.ok(!botInput(a, brain, 0.5).special);
});

test('Classic: kills fill the bar that drops a 🆙 (longer every level), catching it powers the gun up to the Mega Grin and on to MAX POWER', () => {
  const a = classicArena(42);
  assert.strictEqual(a.upNeed(), R.CLASSIC.upFirst);
  for (let i = 0; i < R.CLASSIC.upFirst - 1; i++) a.kill(a.spawn('germ', { x: 300, y: 300 }));
  assert.ok(!a.pickups.some((k) => k.kind === 'up'));
  a.kill(a.spawn('germ', { x: 300, y: 300 }));
  const up = a.pickups.find((k) => k.kind === 'up');
  assert.ok(up, 'a full bar drops a 🆙');
  assert.strictEqual(a.upKills, 0);
  a.collect(up);
  assert.strictEqual(a.gun(), 2);
  assert.ok(a.drain().some((e) => e.type === 'gunUp' && e.level === 2));
  assert.strictEqual(a.upNeed(), R.CLASSIC.upFirst + R.CLASSIC.upStep, 'the next bar is longer');
  // past the Mega Grin, every level is a few kills more, not twenty
  a.setGun(8);
  assert.strictEqual(a.upNeed(), R.CLASSIC.upFirst + 5 * R.CLASSIC.upStep + 2 * R.CLASSIC.upLate);
  assert.ok(R.CLASSIC.gunMax === 12 && R.CLASSIC_EXTRAS.length === R.CLASSIC.gunMax - 6);
  // the gun: one more beam at every level, then five piercing lasers, then a fan of stars and wingmen besides
  for (let lv = 1; lv <= R.CLASSIC.gunMax; lv++) {
    a.setGun(lv);
    a.shots = [];
    a.cool = {};
    a.fire(0.01);
    const kinds = a.shots.map((s) => s.kind);
    if (lv < 6) assert.deepStrictEqual(kinds, Array(lv).fill('beam'), `level ${lv}`);
    else if (lv === 6) assert.deepStrictEqual(kinds, Array(5).fill('mega'), 'the Mega Grin');
    else {
      const ex = R.CLASSIC_EXTRAS[lv - 7].w;
      assert.strictEqual(kinds.filter((k) => k === 'mega').length, 5, `level ${lv}: the Mega Grin still`);
      assert.strictEqual(kinds.filter((k) => k === 'star').length, ex.spread >= 5 ? 7 : ex.spread >= 3 ? 5 : 3, `level ${lv}: its fan of stars`);
      assert.strictEqual(a.weapons.wingmen || 0, ex.wingmen || 0, `level ${lv}: its wingmen`);
    }
  }
  assert.ok(a.evolved.beam && a.gun() === R.CLASSIC.gunMax);
  // (Nightmare's gun stops sooner: a hit there still costs you the Mega Grin before long)
  const nm = new R.Arena({ random: seeded(43), nightmare: true });
  nm.setGun(99);
  assert.ok(nm.gun() === R.NIGHTMARE.gunMax && nm.gunTop() < R.CLASSIC.gunMax && nm.gun() > 6);
  // a 🆙 at full power pays out instead
  const before = a.score;
  a.dropUp(300, 300);
  a.collect(a.pickups[a.pickups.length - 1]);
  assert.strictEqual(a.gun(), R.CLASSIC.gunMax);
  assert.ok(a.score > before);
  // a 🆙 past the Mega Grin says what it brought
  a.setGun(7);
  a.drain();
  a.dropUp(300, 300);
  a.collect(a.pickups[a.pickups.length - 1]);
  assert.ok(a.drain().some((e) => e.type === 'gunUp' && e.level === 8 && e.icon === '🛩️' && e.name));
  // a hit knocks a level off (and the guns that came with it), and the 🆙 pops out to be caught again
  a.setGun(7);
  a.player.inv = 0;
  a.hurtPlayer('poo');
  assert.ok(a.gun() === 6 && a.evolved.beam && !a.weapons.spread, 'back to the Mega Grin alone');
  a.player.inv = 0;
  a.hurtPlayer('poo');
  assert.strictEqual(a.gun(), 5);
  assert.ok(!a.evolved.beam);
  const popped = a.pickups.find((k) => k.kind === 'up' && k.pop > 0 && !k.gone);
  assert.ok(popped, 'the 🆙 pops out');
  assert.ok(a.drain().some((e) => e.type === 'gunDown' && e.level === 5));
  // at the bottom of the gun, a hit costs only the heart
  a.setGun(1);
  a.player.inv = 0;
  const n = a.pickups.length;
  a.hurtPlayer('poo');
  assert.strictEqual(a.gun(), 1);
  assert.strictEqual(a.pickups.length, n);
});

test('Classic: a beaten boss sends a 🆙 and a ❤️ straight to you (no chest), and bosses stop getting tougher after the Full game', () => {
  const a = classicArena(43);
  a.startBoss();
  a.boss.entering = false;
  a.hurtBoss(a.boss.hp + 1);
  const up = a.pickups.find((k) => k.kind === 'up');
  const heart = a.pickups.find((k) => k.kind === 'heart');
  assert.ok(up && up.home && heart && heart.home);
  assert.ok(!a.pickups.some((k) => k.kind === 'chest'));
  // (they fly home on their own)
  a.hearts = 2;
  for (let i = 0; i < 120; i++) a.update(1 / 30, { x: a.player.x, y: a.player.y });
  assert.strictEqual(a.gun(), 2);
  assert.strictEqual(a.hearts, 3);
  // tougher a step a stage, up to the last stage of a Full game
  const at = (tier) => {
    const b = classicArena(44, 2, tier);
    b.spawn('aub', { x: 300, y: 300 });
    const hp = b.enemies[0].hp;
    b.enemies = [];
    b.startBoss();
    return { hp, boss: b.boss };
  };
  const t2 = at(2);
  const t5 = at(5);
  const t8 = at(8);
  assert.ok(t5.hp > t2.hp && t5.boss.maxHp > t2.boss.maxHp);
  assert.strictEqual(t8.hp, t5.hp);
  assert.strictEqual(t8.boss.maxHp, t5.boss.maxHp);
  assert.strictEqual(t8.boss.fury, t5.boss.fury);
});

test('Classic: beating the final boss ascends you: you have become stone', () => {
  const a = classicArena(48, 5, 5);
  a.startBoss();
  a.boss.entering = false;
  a.hurtBoss(a.boss.hp + 1);
  assert.ok(a.ascended);
  assert.ok(a.drain().some((e) => e.type === 'ascended'));
  assert.strictEqual(sanitizeSnap(a.snapshot()).asc, 1, 'the results hear about it');
  // the phrase on the screen, whatever the mode
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  assert.ok(game.includes("text: 'YOU HAVE ASCENDED'") && game.includes('You have become stone'));
  assert.ok(main.includes('mine && mine.ascended ?') && main.includes('You have ascended,<br>you have become stone'));
});

test("Classic: the final boss's dashes keep to the top of the screen (your gun only shoots up)", () => {
  const lowest = (classic) => {
    const a = new R.Arena({ random: seeded(45), hero: 'classic', classic });
    a.startRound(5, 5);
    a.startBoss();
    a.boss.entering = false;
    a.boss.hp = a.boss.maxHp = 1e9;
    let low = 0;
    for (let i = 0; i < 1200; i++) {
      a.player.inv = 99;
      a.update(1 / 30, { x: 320, y: R.FIELD.h - 30 });
      low = Math.max(low, a.boss.y);
    }
    return low;
  };
  assert.ok(lowest(true) <= R.FIELD.h * R.CLASSIC.bossLow + 0.01);
  assert.ok(lowest(false) > R.FIELD.h * R.CLASSIC.bossLow + 20, 'Party keeps the whole screen');
});

test('Classic matches on the server: the mode setting, the same stages in order, no twist, robots in Classic, short breaks', () => {
  const g = new EmojiGame('TEST', { random: seeded(46) });
  const h = g.addPlayer('Host', 'ninja');
  g.setSettings(h.id, { mode: 'nonsense' });
  assert.strictEqual(g.settings.mode, 'party');
  g.setSettings(h.id, { mode: 'classic', length: 'extended', mutator: 'giants' });
  assert.strictEqual(g.settings.mode, 'classic');
  g.addBot(h.id);
  assert.strictEqual(g.viewFor(h.id).players[0].hero, 'ninja', 'the lobby shows your own pick (kept for Party)');
  g.start(h.id, 0);
  assert.deepStrictEqual(g.order, LENGTHS.extended, 'the stages in their usual order');
  assert.strictEqual(g.mutator, null);
  const view = g.viewFor(h.id);
  assert.strictEqual(view.classic, true);
  assert.ok(view.players.every((p) => p.hero === 'classic') && view.you.hero === 'classic', 'everybody is Smiley in the match');
  assert.strictEqual(h.hero, 'ninja');
  const bot = g.players.find((p) => p.isBot);
  assert.ok(bot.arena.classic);
  assert.strictEqual(bot.arena.hero, 'classic');
  assert.strictEqual(bot.arena.hearts, R.CLASSIC.hearts);
  // the break is short (nothing to pick)
  g.setPhase('break', g.breakTime(), 1000);
  assert.strictEqual(g.endsAt - 1000, 5000);
  // a whole Classic match of robots plays out
  const m = new EmojiGame('TEST', { random: seeded(47) });
  m.settings.length = 'quick';
  m.settings.mode = 'classic';
  for (let i = 0; i < 4; i++) m.addBot(null);
  let now = 0;
  m.start(null, now);
  while (m.phase !== 'ended' && now < 15 * 60000) {
    now += 50;
    m.tick(now);
  }
  assert.strictEqual(m.phase, 'ended');
  assert.strictEqual(m.results.length, 4);
  assert.ok(m.results.every((r) => r.hero === 'classic'));
  for (const p of m.players) assert.ok(p.arena.classic && p.arena.gun() >= 1 && !Object.keys(p.arena.relics).length);
  // and back in the lobby, everybody has their own hero again
  m.toLobby(null);
  assert.ok(m.viewFor(m.players[0].id).players.every((p, i) => p.hero === m.players[i].hero));
});

test('a Classic practice match over the socket', async () => {
  const port = await listen();
  const sock = io(`http://localhost:${port}/emoji`, { transports: ['websocket'], forceNew: true });
  try {
    let latest = null;
    sock.on('state', (s) => (latest = s));
    const reply = await new Promise((resolve) => sock.emit('create', { name: 'Tester', hero: 'robo', practice: true, bots: 2, length: 'quick', mode: 'classic' }, resolve));
    assert.ok(reply.ok, reply.error);
    const end = Date.now() + 8000;
    while (!(latest && latest.phase === 'countdown')) {
      if (Date.now() > end) throw new Error('timed out');
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.strictEqual(latest.classic, true);
    assert.strictEqual(latest.settings.mode, 'classic');
    assert.strictEqual(latest.mutator, null);
  } finally {
    sock.close();
  }
});

// ---- Nightmare 💀: Classic's ship in a bullet hell ----
function nightmareArena(seed = 60, round = 1, tier = round) {
  const a = new R.Arena({ random: seeded(seed), hero: 'robo', mutator: 'giants', nightmare: true });
  a.startRound(round, tier, R.planRound(1234, round, round, tier));
  a.enemies = [];
  a.spawnT = {};
  for (const k of Object.keys(a.plan.spawns)) a.spawnT[k] = 999;
  a.handT = 999;
  a.player.inv = 0;
  a.drain();
  return a;
}
// a still bullet, `d` px to the right of the player
const still = (a, d, r = 7) => ({ x: a.player.x + d, y: a.player.y, vx: 0, vy: 0, r, life: 5 });

test("Nightmare: Classic's ship and stages, three hearts and one bomb, and every boss fiercer (its helpers at the usual pace)", () => {
  const a = nightmareArena();
  assert.ok(a.nightmare && a.classic, 'Nightmare is Classic, made harder');
  assert.strictEqual(a.hero, 'classic', 'everybody is Smiley');
  assert.strictEqual(a.mutator, null);
  assert.strictEqual(a.hearts, R.NIGHTMARE.hearts);
  assert.strictEqual(a.maxHearts, R.NIGHTMARE.hearts);
  assert.strictEqual(a.bombs, R.NIGHTMARE.bombs);
  assert.deepStrictEqual(a.weapons, { beam: 1 });
  assert.deepStrictEqual(a.plan.happenings, [], 'the hand-made stage');
  for (let i = 0; i < R.ROUNDS.length; i++) {
    const c = R.classicPlan(i, i).boss;
    const n = R.nightmarePlan(i, i).boss;
    const extra = R.NIGHTMARE_ATTACKS[c.id];
    assert.strictEqual(n.attacks.length, c.attacks.length + (extra ? 1 : 0), c.id);
    c.attacks.forEach(([kind, every, o], j) => {
      const [k2, every2, o2] = n.attacks[j];
      assert.strictEqual(k2, kind);
      if (kind === 'summon') assert.strictEqual(every2, every, `${c.id}: helpers come at the usual pace`);
      else assert.ok(every2 < every, `${c.id} ${kind} comes more often`);
      if (['spread', 'aimed', 'rain', 'ring', 'sweep'].includes(kind) && o.n) assert.ok(o2.n > o.n, `${c.id} ${kind} is thicker`);
    });
  }
  const fin = R.nightmarePlan(5, 5).boss.attacks.find(([k, , o]) => k === 'summon' && o.kind === 'aub');
  assert.strictEqual(fin[2].life, R.NIGHTMARE.chaserLife, 'the final chasers give up sooner');
  assert.ok(R.nightmarePlan(5, 5).boss.attacks.some(([k]) => k === 'stream'));
  // the multiplier climbs faster
  a.clean = R.NIGHTMARE_NO_HIT[1][0];
  assert.strictEqual(a.noHitMult(), R.NIGHTMARE_NO_HIT[1][1]);
  assert.ok(R.NIGHTMARE_NO_HIT[R.NIGHTMARE_NO_HIT.length - 1][0] < R.NO_HIT[R.NO_HIT.length - 1][0]);
});

test('Nightmare: only the dot in the middle can be hit; a bullet that would catch Classic Smiley grazes past and pays', () => {
  const c = classicArena(61);
  c.foes = [still(c, 14)];
  c.updateFoes(1 / 60);
  assert.strictEqual(c.hearts, R.CLASSIC.hearts - 1, 'in Classic that is a hit');
  const a = nightmareArena(61);
  a.t = 5; // (a graze sparkle at most every few frames)
  a.foes = [still(a, 14)];
  const before = a.score;
  a.updateFoes(1 / 60);
  assert.strictEqual(a.hearts, R.NIGHTMARE.hearts, 'in Nightmare it slips past');
  assert.strictEqual(a.grazeBank, 1);
  assert.ok(a.score >= before + R.NIGHTMARE.grazePts);
  assert.ok(a.drain().some((e) => e.type === 'graze'));
  // dead centre still hurts
  a.foes = [still(a, 2)];
  a.updateFoes(1 / 60);
  assert.strictEqual(a.hearts, R.NIGHTMARE.hearts - 1);
});

test('Nightmare: every so many grazes earn a bomb (up to the most you can hold, then points)', () => {
  const a = nightmareArena(62);
  a.grazeBank = R.NIGHTMARE.grazeBomb - 1;
  a.foes = [still(a, 20)];
  a.updateFoes(1 / 60);
  assert.strictEqual(a.bombs, R.NIGHTMARE.bombs + 1);
  assert.strictEqual(a.grazeBank, 0);
  assert.ok(a.drain().some((e) => e.type === 'grazeBomb'));
  a.bombs = R.NIGHTMARE.bombMax;
  a.grazeBank = R.NIGHTMARE.grazeBomb - 1;
  const before = a.score;
  a.foes = [still(a, 20)];
  a.updateFoes(1 / 60);
  assert.strictEqual(a.bombs, R.NIGHTMARE.bombMax, 'no more than the most');
  assert.ok(a.score >= before + R.NIGHTMARE.grazePts * 11, 'paid as points instead');
  // a fresh round tops you up to one bomb, no more
  a.bombs = 0;
  a.startRound(2, 2);
  assert.strictEqual(a.bombs, R.NIGHTMARE.bombs);
});

test('Nightmare: high fives never heal; a boss beaten without a scratch gives a heart and big points, one with a scratch gives nothing', () => {
  const a = nightmareArena(63);
  a.hearts = 1;
  for (let i = 0; i < 4; i++) a.collect({ kind: 'hand', x: 300, y: 300, t: 0, life: 5 });
  assert.strictEqual(a.hearts, 1, 'no healing from high fives');
  // flawless
  a.startBoss();
  a.boss.entering = false;
  const before = a.score;
  a.hurtBoss(a.boss.hp + 1);
  assert.strictEqual(a.flawless, 1);
  assert.ok(a.pickups.some((k) => k.kind === 'heart' && k.home), 'a heart flies to you');
  assert.ok(a.score >= before + R.NIGHTMARE.flawlessPts * (a.tier + 1));
  const ev = a.drain().find((e) => e.type === 'flawless');
  assert.ok(ev && ev.pts === R.NIGHTMARE.flawlessPts * (a.tier + 1));
  assert.strictEqual(sanitizeSnap(a.snapshot()).fl, 1, 'the results hear about it');
  // hit once during the fight: no heart
  const b = nightmareArena(64);
  b.startBoss();
  b.boss.entering = false;
  b.hurtPlayer('bullet');
  b.hurtBoss(b.boss.hp + 1);
  assert.strictEqual(b.flawless, 0);
  assert.ok(!b.pickups.some((k) => k.kind === 'heart'));
  assert.ok(b.pickups.some((k) => k.kind === 'up'), 'the 🆙 still comes');
  assert.ok(!b.drain().some((e) => e.type === 'flawless'));
});

test('Nightmare: a boss glows before a big attack (a tell), then fires; spirals and summons need none, and Classic has none', () => {
  const a = nightmareArena(65, 0, 0);
  a.startBoss();
  const b = a.boss;
  b.entering = false;
  a.bossFire(b, 'ring', { n: 10, spd: 200 });
  assert.strictEqual(a.foes.length, 0, 'nothing yet');
  assert.strictEqual(b.tells.length, 1);
  assert.ok(a.drain().some((e) => e.type === 'tell' && e.kind === 'ring'));
  b.cd = b.cd.map(() => 99);
  for (let i = 0; i < 4; i++) a.updateBoss(0.1);
  assert.strictEqual(a.foes.length, 0, 'still winding up');
  for (let i = 0; i < 2; i++) a.updateBoss(0.1);
  assert.strictEqual(a.foes.length, 10, 'and then it fires');
  assert.strictEqual(b.tells.length, 0);
  a.bossFire(b, 'spiral', { arms: 3, spd: 200 });
  assert.strictEqual(a.foes.length, 13, 'a spiral needs no tell');
  assert.ok(R.TOLD.includes('stream') && R.TOLD.includes('bloom') && !R.TOLD.includes('summon') && !R.TOLD.includes('laser'));
  const c = classicArena(65, 0, 0);
  c.startBoss();
  c.boss.entering = false;
  c.bossFire(c.boss, 'ring', { n: 10, spd: 200 });
  assert.strictEqual(c.foes.length, 10, 'Classic fires at once');
});

test('Nightmare: a stream follows you shot by shot; a bloom ring stops dead, then every bullet flies at you', () => {
  const a = nightmareArena(66, 0, 0);
  a.startBoss();
  const b = a.boss;
  b.entering = false;
  b.x = 320;
  b.y = 150;
  a.player.inv = 99;
  a.player.x = 100;
  a.bossAttack(b, 'stream', { n: 6, spd: 300 });
  for (let i = 0; i < 3; i++) a.updateFoes(0.05);
  a.player.x = 540;
  for (let i = 0; i < 10; i++) a.updateFoes(0.05);
  assert.strictEqual(a.foes.length, 6);
  assert.ok(a.foes[0].vx < 0 && a.foes[5].vx > 0, 'the later shots went where you went');
  a.foes = [];
  a.player.x = 320;
  a.player.y = 760;
  a.bossAttack(b, 'bloom', { n: 8, spd: 150 });
  assert.strictEqual(a.foes.length, 8);
  assert.ok(a.foes.every((f) => f.bloom));
  for (let i = 0; i < 18; i++) a.updateFoes(0.05);
  assert.ok(a.foes.every((f) => f.vx === 0 && f.vy === 0), 'stopped dead');
  for (let i = 0; i < 12; i++) a.updateFoes(0.05);
  for (const f of a.foes) {
    const toYou = Math.atan2(a.player.y - f.y, a.player.x - f.x);
    const going = Math.atan2(f.vy, f.vx);
    assert.ok(Math.abs(Math.atan2(Math.sin(toYou - going), Math.cos(toYou - going))) < 0.25, 'aimed at you');
  }
});

test('Nightmare: enemies aim at you, and spit a bullet back when they die (never from right next to you, never germs)', () => {
  const a = nightmareArena(67, 2, 2);
  a.player.x = 100;
  a.player.y = 760;
  const inv = a.spawn('invader', { x: 500, y: 200 });
  inv.row = 150;
  inv.shootT = 0;
  inv.leaveT = 99;
  a.update(1 / 60, { x: 100, y: 760 });
  const shot = a.foes[a.foes.length - 1];
  assert.ok(shot && shot.vx < 0 && shot.vy > 0, 'an invader shoots at you, not straight down');
  a.foes = [];
  a.enemies = [];
  a.kill(a.spawn('poo', { x: 500, y: 200 }));
  assert.strictEqual(a.foes.length, 1);
  assert.ok(a.foes[0].revenge && a.foes[0].vx < 0 && a.foes[0].vy > 0, 'a dying enemy spits back at you');
  a.foes = [];
  a.kill(a.spawn('poo', { x: 130, y: 700 }));
  assert.strictEqual(a.foes.length, 0, 'not from right next to you');
  a.kill(a.spawn('germ', { x: 500, y: 200 }));
  assert.strictEqual(a.foes.length, 0, 'germs just pop');
  const elite = a.spawn('poo', { x: 500, y: 200 });
  elite.elite = true;
  a.kill(elite);
  assert.strictEqual(a.foes.length, 8, 'an elite bursts into a ring');
  // Classic: none of that
  const c = classicArena(67, 2, 2);
  c.kill(c.spawn('poo', { x: 500, y: 200 }));
  assert.strictEqual(c.foes.length, 0);
});

test('Nightmare: the final Aubergine shows an arrow before each dash, its chasers are slower, and it has a little less health', () => {
  const a = nightmareArena(68, 5, 5);
  a.startBoss();
  const b = a.boss;
  b.entering = false;
  b.cd = b.cd.map(() => 99);
  a.player.inv = 99;
  a.updateBoss(1 / 60);
  assert.ok(b.dash && b.dash.go > b.t, 'it winds up first');
  assert.ok(Math.abs(b.dash.go - b.t - R.NIGHTMARE.dashTell) < 0.02);
  assert.ok(Number.isFinite(b.dash.ang), 'the way it will go (for the arrow)');
  const x0 = b.x;
  const y0 = b.y;
  for (let i = 0; i < 20; i++) a.updateBoss(1 / 60);
  assert.strictEqual(b.x, x0);
  assert.strictEqual(b.y, y0);
  for (let i = 0; i < 15; i++) a.updateBoss(1 / 60);
  assert.ok(b.x !== x0 || b.y !== y0, 'then off it goes');
  const c = classicArena(68, 5, 5);
  c.startBoss();
  c.boss.entering = false;
  c.updateBoss(1 / 60);
  assert.ok(Math.abs(c.boss.dash.go - c.boss.t - R.FINALE.dashTell) < 0.02, 'Classic winds up too');
  assert.ok(R.FINALE.dashTell < R.NIGHTMARE.dashTell, '(for a shorter moment)');
  assert.strictEqual(b.maxHp, Math.round(c.boss.maxHp * R.NIGHTMARE.finalHp));
  // chasers: a boss's helpers are slower in Nightmare
  const step = (ar) => {
    ar.player.x = 320;
    ar.player.y = 760;
    ar.player.inv = 99;
    const e = ar.spawn('aub', { x: 320, y: 100, minion: true, life: 9 });
    const y = e.y;
    ar.updateEnemies(0.1);
    return e.y - y;
  };
  assert.ok(step(nightmareArena(69, 5, 5)) < step(classicArena(69, 5, 5)));
});

test('Nightmare matches on the server: the mode, the view, robots in Nightmare, flawless bosses in the results', () => {
  const g = new EmojiGame('TEST', { random: seeded(70) });
  const h = g.addPlayer('Host', 'ninja');
  g.setSettings(h.id, { mode: 'nightmare', mutator: 'giants' });
  assert.strictEqual(g.settings.mode, 'nightmare');
  g.addBot(h.id);
  g.start(h.id, 0);
  assert.strictEqual(g.mutator, null);
  const view = g.viewFor(h.id);
  assert.strictEqual(view.nightmare, true);
  assert.strictEqual(view.classic, true, 'Nightmare plays by the Classic rules');
  assert.ok(view.players.every((p) => p.hero === 'classic'));
  const bot = g.players.find((p) => p.isBot);
  assert.ok(bot.arena.nightmare && bot.arena.classic);
  assert.strictEqual(bot.arena.hearts, R.NIGHTMARE.hearts);
  g.setPhase('break', g.breakTime(), 1000);
  assert.strictEqual(g.endsAt - 1000, 5000, 'short breaks');
  // a whole Nightmare match of robots plays out
  const m = new EmojiGame('TEST', { random: seeded(71) });
  m.settings.length = 'quick';
  m.settings.mode = 'nightmare';
  for (let i = 0; i < 4; i++) m.addBot(null);
  let now = 0;
  m.start(null, now);
  while (m.phase !== 'ended' && now < 15 * 60000) {
    now += 50;
    m.tick(now);
  }
  assert.strictEqual(m.phase, 'ended');
  assert.strictEqual(m.results.length, 4);
  assert.ok(m.results.every((r) => r.hero === 'classic' && Number.isFinite(r.flawless)));
  assert.ok(m.results.some((r) => r.flawless > 0), 'robots beat bosses without a scratch');
  for (const p of m.players) assert.ok(p.arena.nightmare && p.arena.maxHearts === R.NIGHTMARE.hearts);
  // a mode nobody knows is ignored
  m.toLobby(null);
  m.setSettings(m.players[0].id, { mode: 'hard' });
  assert.notStrictEqual(m.settings.mode, 'hard');
});

test('Nightmare on the page: its own button, its own best score, a wiki tab, and the arena knows', () => {
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const render = fs.readFileSync(path.join(ROOT, 'public/js/emoji/render.js'), 'utf8');
  assert.ok(main.includes("['nightmare', '💀', 'Nightmare'"), 'a mode button');
  assert.ok(main.includes("'best.nightmare'"), 'its own best score');
  assert.ok(main.includes("['nightmare', '💀', 'Nightmare'],") && main.includes("if (tab === 'nightmare')"), 'a wiki tab');
  assert.ok(game.includes('nightmare: !!st.nightmare'), 'the arena is told');
  assert.ok(game.includes("case 'flawless'") && game.includes("case 'grazeBomb'") && game.includes("case 'tell'"));
  assert.ok(render.includes('function drawHitDot') && render.includes('function drawDashArrow'));
});

// Fights every boss at 60 frames a second (swooping in, getting angry half way, Bugzilla's tractor beams) and returns
// its biggest move in one frame, leaving out a Blinking boss's deliberate jumps.
function bossJumps(mode, round, seed, mods = []) {
  const a = new R.Arena({ random: seeded(seed), hero: mode === 'party' ? 'knight' : 'classic', classic: mode !== 'party', nightmare: mode === 'nightmare' });
  const tier = R.ROUNDS[round].tier ?? round;
  const plan = mode === 'nightmare' ? R.nightmarePlan(round, tier) : mode === 'classic' ? R.classicPlan(round, tier) : R.planRound(seed, round, round, tier);
  plan.boss = { ...plan.boss, mods };
  a.startRound(round, tier, plan);
  a.enemies = [];
  a.startBoss();
  a.hurtPlayer = () => {};
  const b = a.boss;
  let [px, py] = [b.x, b.y];
  let most = 0;
  let blinks = 0;
  let held = false;
  for (let i = 0; i < 60 * 40 && a.boss; i++) {
    if (i === 60 * 14) a.hurtBoss(b.hp - b.maxHp * b.rageAt + 1);
    a.player.x = R.FIELD.w / 2 + Math.sin(i / 90) * 200;
    a.player.y = R.FIELD.h * 0.8;
    a.updateBoss(1 / 60);
    a.updateBeams(1 / 60);
    a.foes = [];
    a.enemies = [];
    held ||= !!b.hold;
    const blink = a.drain().find((e) => e.type === 'bossBlink');
    if (blink) {
      blinks++;
      assert.ok(Math.abs(blink.x - b.x) < 1e-6 && Math.abs(blink.y - b.y) < 1e-6, 'the blink says where it pops up');
    } else most = Math.max(most, Math.hypot(b.x - px, b.y - py));
    [px, py] = [b.x, b.y];
  }
  assert.ok(b.enraged, 'it got angry');
  return { most, blinks, held };
}

test('no boss ever jumps: smooth when it has swooped in, when it gets angry, after a tractor beam (every boss, every mode)', () => {
  for (const mode of ['party', 'classic', 'nightmare']) {
    for (let round = 0; round < R.ROUNDS.length; round++) {
      for (const seed of [3, 8]) {
        const { most, held } = bossJumps(mode, round, seed);
        // (the fastest anything legitimately goes: a hop or a dash at full tilt, about 1000 px a second)
        assert.ok(most < 20, `${mode} ${R.ROUNDS[round].boss} moved ${most.toFixed(1)} px in one frame`);
        if (R.ROUNDS[round].boss === 'bugzilla') assert.ok(held, 'Bugzilla held still for its tractor beam');
      }
    }
  }
  // Meownicide and the Sweaty Aubergine, by name
  assert.strictEqual(R.ROUNDS[0].boss, 'meownicide');
  assert.strictEqual(R.ROUNDS[5].boss, 'aubergine');
  // the Blinking twist still jumps, on purpose, for every way of moving (sway, hop, dash)
  for (const round of [0, 1, 5]) {
    const { most, blinks } = bossJumps('party', round, 5, ['blink']);
    assert.ok(blinks >= 3, 'it blinked');
    assert.ok(most < 20, 'and otherwise moves smoothly');
  }
  // the Aubergine turns round smoothly rather than flipping over in one frame
  const a = new R.Arena({ random: seeded(4), hero: 'knight' });
  a.startRound(5, 5, R.classicPlan(5, 5));
  a.startBoss();
  a.hurtPlayer = () => {};
  a.boss.entering = false;
  const faces = [];
  for (let i = 0; i < 600; i++) {
    a.updateBoss(1 / 60);
    faces.push(a.boss.face);
  }
  assert.ok(faces.some((f) => f < -0.9) && faces.some((f) => f > 0.9), 'it faces both ways');
  assert.ok(faces.some((f) => Math.abs(f) < 0.6), 'passing through the middle of a turn');
  for (let i = 1; i < faces.length; i++) assert.ok(Math.abs(faces[i] - faces[i - 1]) < 0.4, 'never a flip in one frame');
});

test('watching another arena: the pictures carry their clock, and everything glides from one picture to the next', () => {
  const a = new R.Arena({ random: seeded(9), hero: 'knight' });
  a.update(0.25, {});
  assert.strictEqual(a.snapshot().t, 250);
  assert.strictEqual(sanitizeSnap(a.snapshot()).t, 250, 'the server passes it on');
  assert.strictEqual(sanitizeSnap({ t: 'soon' }).t, 0);
  const p1 = { t: 0, x: 100, y: 500, e: [0, 100, 100, 1, 300, 300, 0, 400, 120], f: [10, 10, 200, 200], b: ['meownicide', 360, 170, 90], h: 3 };
  const p2 = { t: 120, x: 130, y: 520, e: [1, 310, 330, 0, 110, 110, 2, 50, 50], f: [205, 230, 12, 40, 600, 600], b: ['meownicide', 380, 160, 80], h: 2 };
  const pairs = R.pairSnaps(p1, p2);
  assert.deepStrictEqual([...pairs.e], [1, 0, -1], 'each enemy is paired with the same kind, nearest (a new one has no pair)');
  assert.deepStrictEqual([...pairs.f], [1, 0, -1], 'bullets too; one that appears from nowhere is new');
  const half = R.blendSnap(p1, p2, 0.5, pairs);
  assert.deepStrictEqual([half.x, half.y], [115, 510], 'you, half way');
  assert.deepStrictEqual(half.b, ['meownicide', 370, 165, 80], 'the boss, half way (its health is the newer one)');
  assert.deepStrictEqual(half.e, [1, 305, 315, 0, 105, 105, 2, 50, 50]);
  assert.deepStrictEqual(half.f, [202.5, 215, 11, 25, 600, 600]);
  assert.strictEqual(half.h, 2, 'everything else is the newer picture');
  assert.strictEqual(R.blendSnap(p1, p2, 1), p2);
  assert.strictEqual(R.blendSnap(null, p2, 0.3), p2);
  assert.deepStrictEqual(R.blendSnap(p1, { ...p2, b: ['clown', 50, 50, 100] }, 0.5).b, ['clown', 50, 50, 100], 'a different boss does not glide');
  // the page draws the other arenas from the smoothed pictures
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const net = fs.readFileSync(path.join(ROOT, 'public/js/emoji/net.js'), 'utf8');
  assert.ok(game.includes('smoothMini(w.id)') && game.includes('smoothMini(p.id)') && !game.includes('store.minis.get(w.id), t'));
  assert.ok(net.includes('export function smoothMini') && net.includes('R.blendSnap('));
});

test('a Nightmare practice match over the socket', async () => {
  const port = await listen();
  const sock = io(`http://localhost:${port}/emoji`, { transports: ['websocket'], forceNew: true });
  try {
    let latest = null;
    sock.on('state', (s) => (latest = s));
    const reply = await new Promise((resolve) => sock.emit('create', { name: 'Tester', hero: 'robo', practice: true, bots: 2, length: 'quick', mode: 'nightmare' }, resolve));
    assert.ok(reply.ok, reply.error);
    const end = Date.now() + 8000;
    while (!(latest && latest.phase === 'countdown')) {
      if (Date.now() > end) throw new Error('timed out');
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.strictEqual(latest.nightmare, true);
    assert.strictEqual(latest.classic, true);
    assert.strictEqual(latest.settings.mode, 'nightmare');
  } finally {
    sock.close();
  }
});

test.after(() => server.close());

// ---------------------------------------------------------------------------
// The lucky boxes: a box spins before it shows what you got, and the further behind you are, the luckier it is
// ---------------------------------------------------------------------------
test('lucky boxes: a box spins, then lands on what it showed; another box while it spins (or while you hold one) pays 2 coins', () => {
  const a = new R.Arena({ random: seeded(61), hero: 'knight' });
  a.startRound(1, 1);
  a.phase = 'cleared';
  a.enemies = [];
  const at = { kind: 'box', x: a.player.x, y: a.player.y };
  a.collect({ ...at });
  assert.ok(a.spin && R.POWERS[a.spin.item], 'it spins');
  assert.strictEqual(a.power, null, 'nothing to use yet');
  const item = a.spin.item;
  assert.ok(a.drain().some((e) => e.type === 'spin' && e.item === item && e.dur === R.LUCKY.spin && e.luck === a.luck()));
  const coins = a.coins;
  a.collect({ ...at });
  assert.strictEqual(a.coins, coins + 2, 'a second box pays coins');
  assert.strictEqual(a.spin.item, item, 'and does not change the spin');
  for (let i = 0; i < 80; i++) a.update(1 / 60, { fire: true }); // (1.33 s, pressing the button all along)
  assert.ok(a.spin && !a.power, 'still spinning');
  for (let i = 0; i < 12; i++) a.update(1 / 60, {});
  assert.strictEqual(a.spin, null);
  assert.strictEqual(a.power, item, 'it lands on what it showed');
  const won = a.drain().find((e) => e.type === 'power');
  assert.ok(won && won.kind === item && won.big === !!R.POWERS[item].big);
  a.collect({ ...at });
  assert.ok(!a.spin && a.power === item && a.coins === coins + 4, 'holding one: coins again');
});

test('lucky boxes: the further behind you are, the luckier; the leader never gets the big three, the back gets them a third of the time', () => {
  const big = (l) => ['burger', 'unicorn', 'thunder'].reduce((s, id) => s + (R.boxOdds(l)[id] || 0), 0);
  for (let l = 0; l < 4; l++) {
    const o = R.boxOdds(l);
    assert.ok(Math.abs(Object.values(o).reduce((s, p) => s + p, 0) - 1) < 1e-9, `luck ${l} adds up`);
    for (const id of Object.keys(o)) assert.ok(R.POWERS[id], id);
    if (l) assert.ok(big(l) > big(l - 1) && o.jackpot < R.boxOdds(l - 1).jackpot, `luck ${l} is luckier`);
  }
  assert.ok(!R.boxOdds(0).burger && !R.boxOdds(0).thunder && big(0) <= 0.02, 'the leader: next to no chance');
  assert.ok(big(3) >= 0.33, `the back: ${Math.round(big(3) * 100)}%`);
  for (const id of R.POWER_IDS) assert.ok(R.BOX_ODDS[id], `${id} can come out of a box`);
  for (const id of ['burger', 'unicorn', 'thunder', 'jackpot']) assert.ok(R.POWERS[id].lucky && !R.SHOP_SELF[id] && !R.SHOP_ATTACK[id], `${id}: never in the shop`);
  // where you stand: only those still in count; a lower place (or your last heart) is luckier
  assert.deepStrictEqual(Array.from({ length: 12 }, (_, i) => R.luckFor({ place: i + 1, of: 12 })), [0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3]);
  assert.strictEqual(R.luckFor({ place: 1, of: 1 }), 1, 'playing alone');
  assert.strictEqual(R.luckFor(null), 1);
  assert.strictEqual(R.luckFor({ place: 1, of: 6 }, 1), 1, 'last heart: one luckier');
  assert.strictEqual(R.luckFor({ place: 6, of: 6 }, 1), 3, '(three at most)');
  const ps = [{ id: 'a', score: 50, alive: true }, { id: 'b', score: 900, alive: false }, { id: 'c', score: 70, alive: true }];
  assert.deepStrictEqual(R.standingOf(ps, 'a'), { place: 2, of: 2, even: false });
  assert.strictEqual(R.standingOf(ps, 'nobody'), null);
  // everybody level (the start of a game): nobody is the leader yet, nobody is behind
  const level = ['a', 'b', 'c', 'd'].map((id) => ({ id, score: 0, alive: true }));
  assert.ok(['a', 'd'].every((id) => R.luckFor(R.standingOf(level, id)) === 1));
  // and the boxes really come out that way
  const rnd = seeded(7);
  for (const l of [0, 3]) {
    let n = 0;
    for (let i = 0; i < 4000; i++) if (R.POWERS[R.boxItem(l, rnd())].big) n++;
    assert.ok(Math.abs(n / 4000 - big(l)) < 0.03, `luck ${l}: ${n / 40}% big`);
  }
  const a = new R.Arena({ random: seeded(8) });
  a.startRound(1, 1);
  a.standing = { place: 1, of: 8 };
  assert.strictEqual(a.luck(), 0);
  a.standing = { place: 8, of: 8 };
  assert.strictEqual(a.luck(), 3);
  a.collect({ kind: 'box', x: a.player.x, y: a.player.y });
  assert.strictEqual(a.spin.luck, 3, 'the box knows how lucky you are');
});

test('🍔 Mega Burger: huge for 6 s, nothing hurts you, you squash what you touch, swallow bullets and stomp the boss', () => {
  const a = new R.Arena({ random: seeded(62), hero: 'knight' });
  a.startRound(2, 2);
  a.phase = 'cleared';
  a.enemies = [];
  a.power = 'burger';
  a.update(1 / 60, { fire: true });
  assert.ok(a.effects.burger > R.POWERS.burger.dur - 0.1 && a.unstoppable(), 'mega');
  assert.ok(a.drain().some((e) => e.type === 'mode' && e.kind === 'burger'));
  const hearts = a.hearts;
  const e = a.spawn('poo', { x: a.player.x + 55, y: a.player.y });
  for (let i = 0; i < 20; i++) a.update(1 / 60, {});
  assert.ok(e.hp <= 0, 'squashed (a giant reaches far)');
  assert.ok(a.drain().some((x) => x.type === 'crush'));
  a.foes.push({ x: a.player.x + 50, y: a.player.y - 30, vx: 0, vy: 0, r: 6, life: 3 });
  a.update(1 / 60, {});
  assert.strictEqual(a.foes.length, 0, 'bullets are swallowed');
  a.hurtPlayer('bullet');
  a.landAttack({ kind: 'fog', n: 1, dur: 8 });
  assert.ok(a.hearts === hearts && !a.effects.fog, 'nothing hurts, no sabotage sticks');
  a.startBoss();
  a.boss.entering = false;
  a.boss.x = a.player.x;
  a.boss.y = a.player.y - 80;
  const hp = a.boss.hp;
  a.crushT = 0;
  a.crushTick(1 / 60);
  assert.ok(a.boss.hp <= hp - a.boss.maxHp * R.LUCKY.stomp + 1e-6, 'the boss gets stomped');
  // it wears off
  a.effects.burger = 0.05;
  a.update(0.1, {});
  assert.ok(!a.unstoppable());
  a.player.inv = 0;
  a.hurtPlayer('bullet');
  assert.strictEqual(a.hearts, hearts - 1, 'and things hurt again');
});

test('🦄 Rainbow Rush: 6 s of nothing hurting you, guns almost twice as fast, quicker on your feet; one mode at a time', () => {
  const mk = () => {
    const a = new R.Arena({ random: seeded(63), hero: 'knight' });
    a.startRound(1, 1);
    a.phase = 'cleared';
    a.enemies = [];
    return a;
  };
  const a = mk();
  const b = mk();
  const rate = a.fireRate();
  a.activate('unicorn', 'power');
  assert.ok(a.unstoppable() && a.effects.unicorn === R.POWERS.unicorn.dur);
  assert.ok(Math.abs(a.fireRate() - rate * R.LUCKY.rushRate) < 1e-9, 'faster guns');
  const to = { x: a.player.x + 200, y: a.player.y };
  a.update(1 / 60, to);
  b.update(1 / 60, to);
  assert.ok(a.player.x > b.player.x + 3, 'quicker on your feet');
  const hearts = a.hearts;
  const e = a.spawn('poo', { x: to.x, y: to.y - 20 });
  for (let i = 0; i < 40; i++) a.update(1 / 60, to);
  assert.ok(e.hp <= 0 && a.hearts === hearts, 'it burns what it touches');
  a.activate('burger', 'power');
  assert.ok(a.effects.burger && !a.effects.unicorn, 'a Mega Burger takes over');
});

test('💰 Jackpot: coins burst out of you and fly back in', () => {
  const a = new R.Arena({ random: seeded(64), hero: 'knight' });
  a.startRound(0, 0);
  a.phase = 'cleared';
  a.enemies = [];
  a.activate('jackpot', 'power');
  const coins = a.pickups.filter((k) => k.kind === 'coin');
  assert.strictEqual(coins.length, R.LUCKY.coins);
  assert.ok(coins.every((k) => k.home && k.pop > 0));
  for (let i = 0; i < 240; i++) a.update(1 / 60, {});
  assert.ok(!a.pickups.some((k) => k.kind === 'coin'), 'all of them come back to you');
  assert.ok(a.coins >= R.LUCKY.coins, `${a.coins} coins`);
});

test('⚡ Thunderbolt: always sent at the leader; its mark follows you, stops, then strikes: move and it misses', () => {
  const g = new EmojiGame('TEST', { random: seeded(65) });
  const a = g.addPlayer('A');
  const b = g.addPlayer('B');
  const c = g.addPlayer('C');
  g.start(a.id, 0);
  g.roundIdx = 1;
  g.round = 1;
  g.setPhase('wave', 45, 6000);
  b.score = 500;
  c.score = 100;
  a.score = 900; // (the sender leads: it goes to the next best)
  g.setTarget(a.id, { target: c.id });
  assert.strictEqual(g.attack(a.id, { kind: 'thunder', n: 1 }, 6000), b.id, 'past your own target, to the leader');
  g.ko(b.id, 6500);
  assert.strictEqual(g.attack(a.id, { kind: 'thunder', n: 1 }, 7000), c.id);
  assert.strictEqual(g.attack(a.id, { kind: 'burger', n: 1 }, 7000), null, 'only attacks can be sent');
  // landing: stand still and it hits; move away once its mark has stopped and it misses
  const hit = (dodge) => {
    const t = new R.Arena({ random: seeded(66), hero: 'knight' });
    t.startRound(1, 1);
    t.phase = 'cleared';
    t.enemies = [];
    t.applyAttack('thunder', 1, 'x', 0);
    const x0 = t.player.x;
    for (let i = 0; i < 90; i++) t.update(1 / 60, { x: x0 + Math.sin(i / 10) * 60, y: t.player.y }); // (wiggling: its mark follows)
    const bolt = t.beams.find((bm) => bm.kind === 'bolt');
    assert.ok(bolt, 'the mark is up');
    for (let i = 0; i < 100; i++) t.update(1 / 60, { x: dodge && bolt.t > bolt.track ? bolt.x0 + 220 : bolt.x0, y: t.player.y });
    const strike = t.drain().find((e) => e.type === 'bolt');
    assert.ok(strike, 'it struck');
    return { strike, hearts: t.hearts, max: t.maxHearts };
  };
  const stay = hit(false);
  assert.ok(stay.strike.hit && stay.hearts === stay.max - 1, 'standing still: hit');
  const moved = hit(true);
  assert.ok(!moved.strike.hit && moved.hearts === moved.max, 'moved away: missed');
  // a Rainbow Rush or a Mega Burger shrugs it off
  const u = new R.Arena({ random: seeded(67), hero: 'knight' });
  u.startRound(1, 1);
  u.phase = 'cleared';
  u.enemies = [];
  u.activate('unicorn', 'power');
  u.landAttack({ kind: 'thunder', n: 1 });
  for (let i = 0; i < 120; i++) u.update(1 / 60, {});
  assert.strictEqual(u.hearts, u.maxHearts);
});

test('lucky boxes on the server and the page: robots know where they stand, dodge bolts, and the page has the reel, music and wiki', () => {
  const m = new EmojiGame('TEST', { random: seeded(68) });
  m.settings.length = 'quick';
  for (let i = 0; i < 4; i++) m.addBot(null);
  let now = 0;
  m.start(null, now);
  let spins = 0;
  const seen = new Set();
  while (m.phase !== 'ended' && now < 15 * 60000) {
    now += 50;
    m.tick(now);
    for (const p of m.players) {
      if (p.arena?.spin) spins++;
      if (p.arena?.standing) seen.add(p.arena.standing.of);
      for (const k of p.arena?.effects ? Object.keys(p.arena.effects) : []) seen.add(k);
    }
  }
  assert.strictEqual(m.phase, 'ended');
  assert.ok(spins > 0, 'boxes spun');
  assert.ok([...seen].some((x) => typeof x === 'number' && x > 1), 'robots know their place');
  // a robot gets out from under a Thunderbolt's mark once it stops following
  const t = new R.Arena({ random: seeded(70), hero: 'knight' });
  t.startRound(1, 1);
  t.enemies = [];
  t.beams.push({ kind: 'bolt', x0: t.player.x, y0: 0, w: R.LUCKY.boltW, warn: R.LUCKY.boltWarn, track: R.LUCKY.boltTrack, dur: 0.3, t: 1 });
  const go = botInput(t, newBrain(0.8, seeded(71)), 0.3);
  assert.ok(Math.abs(go.x - t.player.x) > R.LUCKY.boltW / 2 + 10, `the robot moves out of the lane (${Math.round(go.x - t.player.x)})`);
  // a snapshot carries the modes (to draw a giant or a rainbow on everybody else's screen)
  const a = new R.Arena({ random: seeded(69) });
  a.startRound(1, 1);
  a.activate('burger', 'power');
  assert.ok(sanitizeSnap(a.snapshot()).fx.includes('burger'));
  // the page
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const render = fs.readFileSync(path.join(ROOT, 'public/js/emoji/render.js'), 'utf8');
  const sound = fs.readFileSync(path.join(ROOT, 'public/js/emoji/sound.js'), 'utf8');
  const score = fs.readFileSync(path.join(ROOT, 'public/js/emoji/score.js'), 'utf8');
  assert.ok(main.includes("['luck', '🍀', 'Lucky boxes'],") && main.includes("if (tab === 'luck')"), 'a wiki tab');
  assert.ok(main.includes('Lucky boxes</b>'), 'How to play');
  for (const ev of ['spin', 'mode', 'jackpot', 'bolt', 'crush']) assert.ok(game.includes(`case '${ev}'`), ev);
  assert.ok(game.includes('function drawReelStrip') && game.includes('function drawSpinBubble') && game.includes('function drawLuck'));
  assert.ok(render.includes("bm.kind === 'bolt'") && render.includes('function giantScale'));
  assert.ok(sound.includes('export function overlay') && /\brush: \{ bpm/.test(score) && /\bmega: \{ bpm/.test(score), 'their own music');
  for (const s of ['reel', 'bigwin', 'jackpot', 'grow', 'shrink', 'stomp', 'boltwarn', 'thunder']) assert.ok(sound.includes(`  ${s}: () =>`), s);
});

// ---------------------------------------------------------------------------
// Danger colours: 🔴 a red outline on whatever can hurt you, 🟡 yellow for whatever is about to
// ---------------------------------------------------------------------------
test('danger colours: whatever can hurt you wears the red outline, warnings are yellow, and the words say so', () => {
  // what the outline promises, in the rules: a fizzing bomb (a yellow zone, no red outline) can't hurt you; its blast can
  const a = new R.Arena({ random: seeded(41), hero: 'classic' });
  a.startRound(0, 0);
  a.spawnT = { poo: 99, germ: 99 };
  a.handT = 99;
  a.enemies = [];
  const p = a.player;
  const hearts = a.hearts;
  const b = a.spawn('bomb');
  b.timer = 2;
  for (let i = 0; i < 30; i++) {
    b.x = p.x;
    b.y = p.y;
    a.update(1 / 60, { x: p.x, y: p.y });
  }
  assert.strictEqual(b.stage, 'fuse');
  assert.strictEqual(a.hearts, hearts, 'sitting on a fizzing bomb is safe');
  b.timer = 0.01;
  p.inv = 0;
  for (let i = 0; i < 10; i++) a.update(1 / 60, { x: p.x, y: p.y });
  assert.ok(a.hearts < hearts, 'its blast is not');

  const render = fs.readFileSync(path.join(ROOT, 'public/js/emoji/render.js'), 'utf8');
  const rules = fs.readFileSync(path.join(ROOT, 'public/js/emoji/rules.js'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  assert.ok(render.includes('function ringSprite') && render.includes("export const DANGER = '#ff2e3e'") && render.includes("export const WARN = '#ffbe28'"));
  // 🔴 on every enemy, every emoji bullet, the boss and a bomb's fire, and round every orb bullet
  for (const [what, re] of [
    // (all but a ❄️ snowflake, which doesn't hurt: it only chills you)
    ['enemies', /emo\(ctx, k, def\.icon, e\.x, e\.y, size, \{ rot, sx, sy, ring: e\.kind === 'flake' \? null : DANGER/],
    ['emoji bullets', /emo\(ctx, k, f\.icon, f\.x, f\.y, 30, \{[^}]*ring: DANGER/],
    ['the boss', /emo\(ctx, k, def\.icon, b\.x \+ shake, b\.y, size, \{[^}]*ring: DANGER/],
    ['fire', /emo\(ctx, k, '🔥'[^\n]*ring: DANGER/],
    ['orb bullets', /function orbSprite[\s\S]*?x\.strokeStyle = DANGER;[\s\S]*?orbSprite\(f\.r, rgb, k\)/],
  ])
    assert.ok(re.test(render), what);
  // 🟡 the warnings, and nothing friendly in red
  for (const warn of ['rgba(${WARN_RGB},${0.35 + 0.6 * f', "ctx.strokeStyle = f > 0.7 ? '#ffffff' : WARN;", "Math.floor(t * 14) % 2 ? '#ffffff' : WARN;"]) assert.ok(render.includes(warn), warn);
  assert.ok(!render.includes("ctx.shadowColor = '#ff6b81'") && !render.includes("ctx.shadowColor = '#ff2d55'"), 'hearts and the hit dot are not red');
  assert.ok(!/red line/i.test(rules) && !/red line/i.test(main), 'the words say yellow too');
  assert.ok(main.includes('<b>Danger colours</b>') && main.includes('🔴 A red glow means it hurts you'), 'How to play and the wiki');
});

// ---------------------------------------------------------------------------
// Loot boxes 📦: now and then one zips across your sky; catch it and a rare hat rolls at the side of the screen
// ---------------------------------------------------------------------------
test('loot boxes: rare hats only come from a box you catch; it zips past by itself, a dupe pays tickets, robots get none', () => {
  // the hats: the ticket ones are as they were, the loot ones are only in boxes
  assert.ok(R.LOOT_HAT_IDS.length >= 10);
  for (const id of R.LOOT_HAT_IDS) assert.ok(R.HATS[id].icon && R.HATS[id].name && R.LOOT_RARITY[R.HATS[id].rarity] && !R.HATS[id].tickets, id);
  assert.ok(!R.HAT_IDS.some((id) => R.HATS[id].loot), 'tickets never buy a loot hat');
  for (const r of Object.keys(R.LOOT_RARITY)) assert.ok(R.LOOT_HAT_IDS.some((id) => R.HATS[id].rarity === r), r);
  // the odds add up, and the rolls follow them
  assert.ok(Math.abs(Object.values(R.LOOT_RARITY).reduce((s, r) => s + r.odds, 0) - 1) < 1e-9);
  const rnd = seeded(5);
  const n = { rare: 0, epic: 0, legendary: 0 };
  for (let i = 0; i < 20000; i++) n[R.lootRoll(rnd(), rnd()).rarity]++;
  for (const [r, d] of Object.entries(R.LOOT_RARITY)) assert.ok(Math.abs(n[r] / 20000 - d.odds) < 0.015, `${r}: ${n[r]}`);
  assert.strictEqual(R.lootRoll(0, 0).rarity, 'rare');
  const legend = R.LOOT_HAT_IDS.filter((id) => R.HATS[id].rarity === 'legendary').pop();
  assert.deepStrictEqual(R.lootRoll(0.999, 0.999), { hat: legend, rarity: 'legendary', dupe: false, tickets: 0 });
  assert.deepStrictEqual(R.lootRoll(0.999, 0.999, [legend]), { hat: legend, rarity: 'legendary', dupe: true, tickets: R.LOOT_RARITY.legendary.tickets });
  // what a browser saved: anything odd is dropped, and nothing counts twice
  assert.deepStrictEqual(R.lootOwned('frog,__proto__,top,frog,fire,'), ['frog', 'fire']);
  assert.deepStrictEqual(R.lootOwned(null), []);

  // a round with a box in it: it comes by some seconds in
  const a = new R.Arena({ random: seeded(9), hero: 'classic', loot: 1 });
  a.startRound(1, 1);
  assert.ok(a.lootT >= R.LOOT.after[0] && a.lootT <= R.LOOT.after[1], 'it comes by in the middle of the round');
  a.enemies = [];
  a.spawnT = { poo: 99, germ: 99 };
  const p = a.player;
  p.x = R.FIELD.w / 2;
  p.y = R.FIELD.h - 60;
  a.lootT = 0.03;
  a.drain();
  for (let i = 0; i < 3; i++) a.update(1 / 60, { x: p.x, y: p.y });
  const box = a.pickups.find((k) => k.kind === 'loot');
  assert.ok(box && a.lootT === null, 'one box, once');
  assert.ok(a.drain().some((e) => e.type === 'lootIn'));
  // it zips across on a wavy line (no magnet pulls it in) and gets away if nobody catches it
  a.effects.magnet = 10;
  const x0 = box.x;
  a.updatePickups(1);
  assert.ok(Math.abs(box.x - x0 - box.vx * 1) < 1e-6 && Math.abs(box.y - box.y0) <= 60, 'it keeps to its own path');
  for (let i = 0; i < 60; i++) a.updatePickups(0.1);
  assert.ok(box.gone && !a.drain().some((e) => e.type === 'loot'), 'too slow: it got away');
  // fly into it and it's yours
  a.pickups = [];
  const b2 = a.spawnLoot();
  p.x = b2.x + 10;
  p.y = b2.y;
  a.drain();
  a.updatePickups(1 / 60);
  assert.ok(b2.gone);
  const ev = a.drain();
  assert.ok(ev.some((e) => e.type === 'loot') && ev.some((e) => e.type === 'sfx' && e.name === 'lootGrab'));
  // ... but not when you are out
  a.pickups = [];
  const b3 = a.spawnLoot();
  p.x = b3.x;
  p.y = b3.y;
  a.alive = false;
  a.updatePickups(1 / 60);
  assert.ok(!b3.gone);

  // no box at all unless the arena asks for them: the robots' arenas (on the server) don't
  const plain = new R.Arena({ random: seeded(9), hero: 'classic' });
  plain.startRound(1, 1);
  assert.strictEqual(plain.lootT, null);
  const g = new EmojiGame('LOOT', { random: seeded(71) });
  const h = g.addPlayer('Host', 'classic', 'top');
  g.addBot(h.id);
  g.start(h.id, 0);
  g.tick(8000);
  for (const bot of g.players.filter((q) => q.isBot)) assert.strictEqual(bot.arena.lootChance, 0);
  assert.ok(!g.players.some((q) => q.isBot && R.HATS[q.hat]?.loot), 'robots never wear a loot hat');
  // a new hat goes straight on, in the middle of a match, and everybody sees it (junk is turned away)
  g.setHat(h.id, 'fire');
  assert.strictEqual(g.viewFor(h.id).players.find((q) => q.id === h.id).hat, 'fire');
  g.setHat(h.id, '__proto__');
  assert.strictEqual(h.hat, null);

  // the page: the box's odds of coming by, the roll at the side, the wardrobe, the sounds and the words
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  const sound = fs.readFileSync(path.join(ROOT, 'public/js/emoji/sound.js'), 'utf8');
  const server = fs.readFileSync(path.join(ROOT, 'server/emoji/index.js'), 'utf8');
  assert.ok(game.includes('loot: lootChance()') && game.includes("case 'loot':") && game.includes('R.lootRoll(Math.random(), Math.random(), owned)'));
  assert.ok(game.includes("saved.set('lootHats'") && game.includes("send('hat', { hat: roll.hat })") && game.includes('function drawLoot'));
  assert.ok(main.includes('R.LOOT_HAT_IDS.map') && main.includes('<b>Loot boxes</b>') && /HATS\[id\]\.loot \? lootHats\(\)\.includes\(id\)/.test(main));
  for (const s of ['lootIn', 'lootGrab', 'lootTick', 'lootRare', 'lootEpic', 'lootLegend']) assert.ok(sound.includes(`  ${s}: () =>`), s);
  assert.ok(server.includes("on('hat', ({ hat }) => game().setHat(me, hat));"));
});

// ---------------------------------------------------------------------------
// The gun range: 🔫 Blaster, 🔭 Sniper Laser, 🌕 Moon Cannon, 🍿 Popcorn Gatling
// ---------------------------------------------------------------------------
test('the gun range: a shotgun that shoves, a sniper laser that locks on and pierces, a charge cannon, a minigun in bursts', () => {
  for (const id of ['blaster', 'scope', 'moon', 'popcorn']) {
    const w = R.WEAPONS[id];
    assert.ok(w && w.text.length === w.max && R.EVOLUTIONS[id] && R.PASSIVES[R.EVOLUTIONS[id].with] && R.DMG_SOURCES.includes(id), id);
  }
  // one weapon, and only the guns move (the enemies stay where they are put)
  const arm = (id, lv = 1, evo = false) => {
    const a = quiet(51);
    a.weapons = { [id]: lv };
    if (evo) a.evolved[id] = true;
    a.player.x = 320;
    a.player.y = 760;
    return a;
  };
  const run = (a, secs, each) => {
    for (let t = 0; t < secs - 1e-9; t += 1 / 60) {
      if (each) each();
      a.fire(1 / 60);
      a.updateShots(1 / 60);
    }
  };
  const tough = (a, x, y, hp) => {
    const e = a.spawn('germ', { x, y });
    e.hp = e.maxHp = hp;
    return e;
  };
  const sounds = (ev) => ev.filter((e) => e.type === 'sfx').map((e) => e.name);

  // 🔫 a blast of pellets that only reaches so far, and shoves what it hits back up the screen
  let a = arm('blaster');
  const near = tough(a, 320, 580, 99);
  const far = tough(a, 320, 200, 99);
  run(a, 1 / 60);
  assert.strictEqual(a.shots.filter((s) => s.kind === 'pellet').length, 5);
  let ev = a.drain();
  assert.ok(ev.some((e) => e.type === 'blasterFire') && sounds(ev).includes('blaster'));
  run(a, 0.5);
  assert.ok(near.hp < 99 && near.y < 580 - 5, 'hit and shoved back');
  assert.strictEqual(far.hp, 99, 'too far away for a shotgun');
  a = arm('blaster', 5);
  run(a, 1 / 60);
  assert.ok(a.shots.filter((s) => s.kind === 'pellet').length === 9 && a.shots.every((s) => s.pierce === 1));
  a = arm('blaster', 5, true);
  run(a, 1 / 60);
  assert.strictEqual(a.shots.filter((s) => s.kind === 'pellet').length, 14);

  // 🔭 the sight locks onto the toughest thing on screen, follows it, then one shot goes through everything in line
  a = arm('scope');
  const big = tough(a, 470, 330, 120);
  const dx = 470 - 320;
  const dy = 330 - 730;
  const len = Math.hypot(dx, dy);
  const behind = tough(a, 320 + (dx / len) * (len + 150), 730 + (dy / len) * (len + 150), 50);
  const aside = tough(a, 120, 330, 5);
  run(a, 1 / 60);
  assert.ok(a.snipe && a.snipe.marks.length === 1 && a.snipe.marks[0].q === big, 'locked onto the toughest');
  assert.ok(sounds(a.drain()).includes('scopeAim'));
  run(a, 0.3);
  assert.strictEqual(big.hp, 120, 'nothing yet: it is still aiming');
  run(a, 0.3);
  assert.ok(!a.snipe && big.hp < 120 && behind.hp < 50, 'one shot, through both');
  assert.strictEqual(aside.hp, 5, 'nothing off the line');
  ev = a.drain();
  const shot = ev.find((e) => e.type === 'snipe');
  assert.ok(shot && shot.hits === 2 && sounds(ev).includes('scopeFire') && a.snipes.length === 1);
  // the sight follows what it is locked onto
  a = arm('scope');
  const mover = tough(a, 200, 300, 80);
  run(a, 1 / 60);
  run(a, 0.6, () => (mover.x += 3));
  assert.ok(mover.hp < 80, 'it moved, and still got hit');
  // the boss comes first; the Hyper Scope locks onto three (doubling up when there are fewer)
  a = arm('scope', 5, true);
  a.startBoss();
  a.boss.entering = false;
  a.boss.y = 220; // (on screen: only the guns tick here)
  a.enemies = [];
  run(a, 1 / 60);
  assert.ok(a.snipe.marks.length === 3 && a.snipe.marks.every((m) => m.q === a.boss));
  const bossHp = a.boss.hp;
  run(a, 0.4);
  assert.ok(a.boss.hp <= bossHp - 3 * 2 * 12 * a.might() + 1e-6, 'three crits');

  // 🌕 the moon fills in as it charges (paused while docked), then rolls up through everything and bursts at the top
  a = arm('moon');
  run(a, 1);
  assert.ok(a.moonF > 0.38 && a.moonF < 0.45 && !a.shots.length);
  a.docked = true;
  run(a, 1);
  assert.ok(a.moonF < 0.45, 'no charging while docked');
  a.docked = false;
  const column = [600, 480, 360].map((y) => tough(a, 320, y, 99));
  const top = tough(a, 340, 70, 99);
  a.drain();
  run(a, 1.45);
  assert.ok(a.shots.some((s) => s.kind === 'moon') && a.moonF < 0.1);
  ev = a.drain();
  assert.ok(sounds(ev).includes('moonCharge') && sounds(ev).includes('moonFire') && ev.some((e) => e.type === 'moonFire'));
  run(a, 2);
  assert.ok(column.every((e) => e.hp < 99), 'through all three');
  ev = a.drain();
  assert.ok(ev.some((e) => e.type === 'moonBoom') && top.hp < 99, 'it burst at the top, and the blast caught the one there');

  // 🍿 bursts of popcorn: it spins up, fires, winds down and cools off, then again; the Corn Storm never stops
  a = arm('popcorn');
  const fired = [];
  run(a, 6, () => fired.push(a.shots.filter((s) => s.kind === 'corn').length));
  ev = sounds(a.drain());
  assert.ok(ev.filter((n) => n === 'cornSpin').length >= 2 && ev.filter((n) => n === 'cornStop').length >= 2 && ev.includes('corn'));
  a = arm('popcorn', 5);
  const target = tough(a, 320, 500, 999);
  run(a, 2.5, () => {
    target.x = 320;
    target.y = 500;
  });
  assert.ok(target.hp < 999 && a.shots.some((s) => s.kind === 'bit'), 'kernels pop into bits');
  a = arm('popcorn', 5, true);
  run(a, 6);
  assert.ok(!sounds(a.drain()).includes('cornStop'), 'the Corn Storm never stops');

  // the page draws them and the sound has them
  const render = fs.readFileSync(path.join(ROOT, 'public/js/emoji/render.js'), 'utf8');
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const sound = fs.readFileSync(path.join(ROOT, 'public/js/emoji/sound.js'), 'utf8');
  for (const k of ["s.kind === 'pellet'", "s.kind === 'corn'", "s.kind === 'moon'", 'a.snipe', 'a.snipes', 'a.moonF']) assert.ok(render.includes(k), k);
  for (const e of ['blasterFire', 'snipe', 'moonFire', 'moonBoom']) assert.ok(game.split(`case '${e}':`).length === 2, e); // (once each: a second case for an event never runs)
  for (const s of ['blaster', 'scopeAim', 'scopeFire', 'moonCharge', 'moonFire', 'moonBoom', 'corn', 'cornSpin', 'cornStop']) assert.ok(sound.includes(`  ${s}: () =>`), s);
});

// ---------------------------------------------------------------------------
// The gun heroes (🤠 Cowboy, 🧑‍🚀 Astronaut) and the gun synergies
// ---------------------------------------------------------------------------
test('the gun heroes: the Cowboy (High Noon: six sights, six shots) and the Astronaut (Moonrise: a giant moon); four gun synergies', () => {
  assert.strictEqual(R.HEROES.cowboy.weapon, 'blaster');
  assert.strictEqual(R.HEROES.astro.weapon, 'moon');
  const sounds = (ev) => ev.filter((e) => e.type === 'sfx').map((e) => e.name);
  const tough = (a, x, y, hp, kind = 'poo') => {
    const e = a.spawn(kind, { x, y });
    e.hp = e.maxHp = hp;
    return e;
  };

  // 🕛 High Noon: six sights go on the toughest things on screen (the two toughest get two when there are only four),
  // follow them while they close in, then six shots ring out one after another, counted as the special
  let a = quiet(61, 'cowboy');
  assert.deepStrictEqual(Object.keys(a.weapons), ['blaster']);
  a.weapons = {};
  a.specialCd = 0;
  const big = tough(a, 160, 300, 90);
  const mid = tough(a, 320, 260, 60);
  const lesser = [tough(a, 480, 320, 30), tough(a, 560, 200, 20)];
  assert.ok(a.useSpecial({}));
  assert.ok(a.noon && a.noon.marks.length === 6);
  assert.deepStrictEqual([big, mid, ...lesser].map((e) => a.noon.marks.filter((m) => m.q === e).length), [2, 2, 1, 1]);
  assert.ok(sounds(a.drain()).includes('noonDraw'));
  for (let i = 0; i < 20; i++) {
    big.x += 2;
    a.tickSpecial(1 / 60);
  }
  assert.strictEqual(big.hp, 90, 'still aiming');
  assert.strictEqual(a.noon.marks.find((m) => m.q === big && m.ox === 0).x, big.x, 'the sight follows');
  for (let i = 0; i < 60 && a.noon; i++) a.tickSpecial(1 / 60);
  assert.ok(!a.noon);
  let ev = a.drain();
  assert.strictEqual(ev.filter((e) => e.type === 'snipe' && e.noon).length, 6);
  assert.strictEqual(sounds(ev).filter((n) => n === 'noonShot').length, 6);
  assert.ok(big.hp <= 90 - 2 * R.NOON.dmg + 1e-6 && mid.hp <= 60 - 2 * R.NOON.dmg + 1e-6 && lesser.every((e) => e.hp < e.maxHp));
  assert.ok(a.dmg.special > 0 && !a.dmg.scope, 'it counts as the special');
  // with nothing on screen it still fires: a fan of six shots up the screen
  a = quiet(62, 'cowboy');
  a.weapons = {};
  a.specialCd = 0;
  a.useSpecial({});
  assert.ok(a.noon.marks.length === 6 && a.noon.marks.every((m) => !m.q));
  for (let i = 0; i < 80 && a.noon; i++) a.tickSpecial(1 / 60);
  assert.strictEqual(a.drain().filter((e) => e.type === 'snipe').length, 6);

  // 🌝 Moonrise: a giant moon rolls up the screen through everything in its way, wiping out the bullets in its path
  a = quiet(63, 'astro');
  assert.deepStrictEqual(Object.keys(a.weapons), ['moon']);
  a.weapons = {};
  a.specialCd = 0;
  const px = a.player.x;
  const inWay = [600, 450, 300].map((y) => tough(a, px + 50, y, 99));
  const beside = tough(a, px + 250, 450, 99);
  a.foes.push({ x: px - 40, y: 420, vx: 0, vy: 0, r: 8, life: 9 }, { x: px + 260, y: 300, vx: 0, vy: 0, r: 8, life: 9 });
  assert.ok(a.useSpecial({}));
  const giant = a.shots.find((s) => s.giant);
  assert.ok(giant && giant.r > 60 && giant.src === 'special');
  assert.ok(sounds(a.drain()).includes('moonrise'));
  for (let i = 0; i < 400 && a.shots.includes(giant); i++) a.updateShots(1 / 60);
  assert.ok(inWay.every((e) => e.hp < 99) && beside.hp === 99, 'through everything in its way, and nothing beside it');
  assert.strictEqual(a.foes.length, 1, 'the bullet in its way is gone, the other is not');
  ev = a.drain();
  assert.strictEqual(ev.filter((e) => e.type === 'moonBoom').length, 1, 'it bursts once');
  assert.ok(a.dmg.special > 0 && !a.dmg.moon);

  // ⚡🔭 Railgun: everything the Sniper Laser goes through zaps the nearest thing next to it
  for (const on of [false, true]) {
    a = quiet(64);
    a.syn.railgun = on;
    const lined = tough(a, 320, 400, 50, 'germ');
    const next = tough(a, 430, 410, 50, 'germ');
    a.snipeLine(320, 700, 320, 100, 10, 6);
    assert.ok(lined.hp < 50);
    assert.strictEqual(next.hp < 50, on, `railgun ${on}`);
    assert.strictEqual(a.zaps.length > 0, on);
  }
  // 🔫🛡️ Riot Shield: the Blaster's pellets knock enemy bullets out of the air
  for (const on of [false, true]) {
    a = quiet(65);
    a.syn.riot = on;
    a.shots.push({ x: 320, y: 500, vx: 0, vy: -900, dmg: 1, r: 6, pierce: 0, kind: 'pellet', hit: new Set(), life: 0.3 });
    a.foes.push({ x: 320, y: 470, vx: 0, vy: 0, r: 7, life: 9 });
    for (let i = 0; i < 5; i++) a.updateShots(1 / 60);
    assert.strictEqual(a.foes.length, on ? 0 : 1, `riot ${on}`);
  }
  // 🌕🪐 Eclipse: the moon pulls in the enemies around it as it passes
  for (const on of [false, true]) {
    a = quiet(66);
    a.syn.eclipse = on;
    const near = tough(a, 420, 500, 99, 'germ');
    a.shots.push({ x: 320, y: 560, vx: 0, vy: -360, dmg: 5, r: 18, pierce: 999, kind: 'moon', hit: new Set(), life: 3, blast: 80 });
    for (let i = 0; i < 12; i++) a.updateShots(1 / 60);
    assert.strictEqual(near.x < 400, on, `eclipse ${on}`);
  }
  // 🍿🪙 Caramel Corn: a popcorn kill drops a coin as well (and only a popcorn kill)
  const coins = (on, src) => {
    const c = quiet(67);
    c.syn.caramel = on;
    const g = tough(c, 320, 400, 1, 'germ');
    c.src = src;
    c.damage(g, 5, true);
    return c.pickups.filter((k) => k.kind === 'coin').length;
  };
  assert.strictEqual(coins(true, 'popcorn'), coins(false, 'popcorn') + 1);
  assert.strictEqual(coins(true, 'beam'), coins(false, 'beam'));
  // they are found like the others, the moment you have both
  a = quiet(68);
  a.take({ kind: 'weapon', id: 'popcorn', level: 1 });
  assert.ok(!a.syn.caramel);
  a.take({ kind: 'passive', id: 'greed', level: 1 });
  assert.ok(a.syn.caramel && a.drain().some((e) => e.type === 'synergy' && e.id === 'caramel'));

  // the page draws them and the sound has them
  const render = fs.readFileSync(path.join(ROOT, 'public/js/emoji/render.js'), 'utf8');
  const sound = fs.readFileSync(path.join(ROOT, 'public/js/emoji/sound.js'), 'utf8');
  for (const k of ['a.noon', "'🌝'", 'R.ECLIPSE_REACH', 'a.syn.caramel', 'z.noon']) assert.ok(render.includes(k), k);
  for (const k of ['noonDraw', 'noonShot', 'moonrise']) assert.ok(sound.includes(`  ${k}: () =>`), k);
});

test('⚡ the timing game: beat rings (strike as the circle closes), pink parries, and the super meter', () => {
  const B = R.BEAT;
  const sounds = (ev) => ev.filter((e) => e.type === 'sfx').map((e) => e.name);
  const grades = (ev) => ev.filter((e) => e.type === 'beat').map((e) => e.grade);

  // a chain of numbered rings rides on the boss, each closing a beat after the one before
  let a = quiet(71, 'classic', 2);
  a.weapons = {};
  a.startBoss();
  a.boss.entering = false;
  a.boss.y = 170;
  a.boss.shieldT = 0;
  a.beatT = 0;
  a.beatTick(0);
  const n = a.beats.length;
  assert.ok(n >= B.chain.boss[0] && n <= B.chain.boss[1], `${n} rings`);
  assert.deepStrictEqual(a.beats.map((r) => r.n), Array.from({ length: n }, (_, i) => i + 1));
  for (let i = 1; i < n; i++) assert.ok(Math.abs(a.beats[i].at - a.beats[i - 1].at - B.gap) < 1e-9);
  for (const r of a.beats) assert.ok(r.on === 'boss' && Math.hypot(r.x - a.boss.x, r.y - a.boss.y) < a.boss.r * 1.8);
  a.drain();

  // far too early: nothing happens, but the click is the ring's (no power-up goes off)
  const r1 = a.beats[0];
  a.t = r1.at - B.early - 0.1;
  assert.strictEqual(a.strike(), true);
  assert.strictEqual(a.beats[0], r1);
  // a PERFECT: a share of the boss's health, a card in the meter, points, a bright sound
  a.t = r1.at + 0.01;
  const hp0 = a.boss.hp;
  const score0 = a.score;
  assert.strictEqual(a.strike(), true);
  let ev = a.drain();
  assert.deepStrictEqual(grades(ev), ['perfect']);
  assert.ok(Math.abs(hp0 - a.boss.hp - a.boss.maxHp * B.bossDmg.perfect) < 1e-6);
  assert.strictEqual(a.meter, B.meter.perfect);
  assert.ok(a.score > score0);
  assert.ok(sounds(ev).includes('beatPerfect'));
  assert.strictEqual(a.dmg.perfect > 0, true, 'counted as timing damage in the run summary');
  // a GREAT a little off the beat: half a card
  const r2 = a.beats[0];
  a.t = r2.at + (B.perfect + B.great) / 2;
  a.strike();
  assert.deepStrictEqual(grades(a.drain()), ['great']);
  assert.strictEqual(a.meter, B.meter.perfect + B.meter.great);
  assert.strictEqual(a.beatCombo, 2);
  // a ring left open past its window is a MISS, and the combo is gone (no full combo for this chain)
  const r3 = a.beats[0];
  a.t = r3.at + B.ok + 0.01;
  a.beatTick(0);
  ev = a.drain();
  assert.deepStrictEqual(grades(ev), ['miss']);
  assert.strictEqual(a.beatCombo, 0);
  assert.ok(!ev.some((e) => e.type === 'fullCombo'));
  // a strike too early (but not far too early) breaks the ring
  if (a.beats.length) {
    a.t = a.beats[0].at - B.ok - 0.05;
    a.strike();
    assert.deepStrictEqual(grades(a.drain()), ['miss']);
  }

  // every ring of a chain PERFECT: a FULL COMBO, with a bonus card
  a = quiet(72, 'classic', 2);
  a.weapons = {};
  a.startBoss();
  a.boss.entering = false;
  a.boss.y = 170;
  a.beatT = 0;
  a.beatTick(0);
  a.drain();
  while (a.beats.length) {
    a.t = a.beats[0].at;
    a.strike();
  }
  ev = a.drain();
  assert.ok(grades(ev).every((g) => g === 'perfect'));
  assert.ok(ev.some((e) => e.type === 'fullCombo'));
  assert.ok(sounds(ev).includes('fullCombo'));
  assert.strictEqual(a.meter, Math.min(B.max, grades(ev).length * B.meter.perfect + B.meter.full));

  // in a wave, a chain sits on the toughest enemy: the rings before the last never kill it, the last PERFECT does
  for (let seed = 1; seed < 40; seed++) {
    a = quiet(seed, 'classic', 2);
    a.weapons = {};
    a.spawnT = { never: 0 };
    a.plan.spawns = {};
    const weak = a.spawn('poo', { x: 200, y: 300 });
    const tough = a.spawn('aub', { x: 400, y: 300 });
    a.beatT = 0;
    a.beatTick(0);
    if (a.beats.length < 2) continue;
    assert.ok(a.beats.every((r) => r.on === tough.id));
    while (a.beats.length > 1) {
      a.t = a.beats[0].at;
      a.strike();
      assert.ok(tough.hp > 0, 'still standing');
    }
    a.t = a.beats[0].at;
    a.strike();
    assert.ok(tough.hp <= 0, 'the last PERFECT finishes it');
    assert.ok(weak.hp > 0);
    break;
  }
  // a ring whose enemy is gone quietly goes too (it is not a miss)
  a = quiet(73, 'classic', 2);
  a.weapons = {};
  const host = a.spawn('aub', { x: 300, y: 300 });
  a.beatT = 0;
  a.beatTick(0);
  assert.ok(a.beats.length);
  host.hp = 0;
  a.beatTick(0);
  assert.strictEqual(a.beats.length, 0);
  assert.strictEqual(a.beatStats.miss, 0);

  // nothing to strike: the click fires your power-up as always; with a ring showing it does not
  a = quiet(74, 'classic', 2);
  a.power = 'shield';
  a.beatT = 99;
  a.update(1 / 60, { fire: true, strike: true, x: 320, y: 700 });
  assert.strictEqual(a.power, null, 'used');
  a.power = 'shield';
  a.spawn('aub', { x: 300, y: 300 });
  a.beatT = 0;
  a.beatTick(0);
  a.update(1 / 60, { fire: true, strike: true, x: 320, y: 700 });
  assert.strictEqual(a.power, 'shield', 'the click was the ring\'s');

  // 💗 a pink bullet: strike as it reaches you and it is PARRIED (knocked back, a card, a moment of safety)
  a = quiet(75, 'classic', 2);
  a.weapons = {};
  a.beatT = 99;
  const p = a.player;
  a.foes.push({ x: p.x, y: p.y - 40, vx: 0, vy: 200, r: 8, life: 5, pink: true });
  a.foes.push({ x: p.x + 200, y: p.y - 200, vx: 0, vy: 200, r: 8, life: 5, pink: true });
  assert.strictEqual(a.strike(), true);
  ev = a.drain();
  assert.strictEqual(a.parries, 1);
  assert.strictEqual(a.foes.filter((f) => f.life > 0).length, 1, 'only the close one');
  assert.ok(a.shots.some((s) => s.kind === 'parry'));
  assert.ok(ev.some((e) => e.type === 'parry') && sounds(ev).includes('parry'));
  assert.strictEqual(a.meter, B.meter.parry);
  assert.ok(p.inv > 0);
  // a strike a moment before one arrives still parries it; without one, a pink bullet hurts like any other
  a = quiet(76, 'classic', 2);
  a.beatT = 99;
  const hearts = a.hearts;
  a.strike();
  assert.ok(a.parryBuf > 0);
  a.foes.push({ x: a.player.x, y: a.player.y - 12, vx: 0, vy: 300, r: 8, life: 5, pink: true });
  a.updateFoes(1 / 60);
  assert.strictEqual(a.parries, 1);
  assert.strictEqual(a.hearts, hearts);
  a.parryBuf = 0;
  a.player.inv = 0;
  a.foes.push({ x: a.player.x, y: a.player.y - 12, vx: 0, vy: 300, r: 8, life: 5, pink: true });
  a.updateFoes(1 / 60);
  assert.strictEqual(a.hearts, hearts - 1);

  // bosses mix a few pink bullets into their volleys (enemies now and then); Classic never
  a = quiet(77, 'classic', 2);
  a.startBoss();
  for (let i = 0; i < 200; i++) a.bossAttack(a.boss, 'ring', { n: 10, spd: 100 });
  const pinks = a.foes.filter((f) => f.pink).length;
  assert.ok(pinks > 40 && pinks < 160, `${pinks} pink of ${a.foes.length}`);

  // a full meter: the next special is a SUPER, even while it is still charging (the charge is kept), twice as strong
  a = quiet(78, 'wizard', 2);
  a.startBoss();
  a.boss.entering = false;
  a.boss.y = 170;
  a.meter = B.max;
  a.specialCd = 9;
  const m0 = a.might();
  assert.ok(a.useSpecial({}));
  ev = a.drain();
  assert.strictEqual(a.meter, 0);
  assert.strictEqual(a.specialCd, 9);
  assert.strictEqual(a.superT, B.superT);
  assert.strictEqual(a.might(), m0 * 2);
  assert.ok(ev.some((e) => e.type === 'special' && e.super));
  assert.ok(sounds(ev).includes('super'));
  assert.strictEqual(a.useSpecial({}), false, 'and then it is charging again');

  // Classic and Nightmare have none of it
  a = new R.Arena({ random: seeded(79), classic: true });
  a.startRound(2, 2);
  a.spawn('aub', { x: 300, y: 300 });
  a.beatT = 0;
  a.beatTick(0);
  assert.strictEqual(a.beats.length, 0);
  a.startBoss();
  for (let i = 0; i < 50; i++) a.bossAttack(a.boss, 'ring', { n: 10, spd: 100 });
  assert.ok(!a.foes.some((f) => f.pink));
  assert.strictEqual(a.strike(), false);

  // robots play it too: a good one strikes close to the beat
  a = quiet(80, 'classic', 2);
  a.weapons = {};
  a.startBoss();
  a.boss.entering = false;
  a.boss.y = 170;
  a.beatT = 0;
  a.beatTick(0);
  const brain = newBrain(1, seeded(3));
  brain.beatSkip = false;
  const r = a.beats[0];
  let struck = null;
  for (let i = 0; i < 200 && struck == null; i++) {
    a.t += 1 / 60;
    const inp = botInput(a, brain, 1 / 60);
    if (brain.beatSkip) break;
    if (inp.strike) struck = a.t;
  }
  if (!brain.beatSkip) assert.ok(struck != null && Math.abs(struck - r.at) < 0.2, `struck ${struck} for ${r.at}`);

  const render = fs.readFileSync(path.join(ROOT, 'public/js/emoji/render.js'), 'utf8');
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const sound = fs.readFileSync(path.join(ROOT, 'public/js/emoji/sound.js'), 'utf8');
  for (const k of ['function drawBeats', 'function drawPink', "kind === 'parry'", 'PARRY_RGB']) assert.ok(render.includes(k), k);
  for (const k of ['BEAT_GRADES', 'wantStrike', "'KeyZ'", 'function drawMeter', "case 'parry'", "case 'fullCombo'", 'e.super']) assert.ok(game.includes(k), k);
  for (const k of ['beatPerfect', 'beatGreat', 'beatOk', 'parry', 'superReady', 'super', 'fullCombo']) assert.ok(sound.includes(`  ${k}: (`), k);
});

test('🌊 Deep Dive: puffers burst unless popped first, squids shock inside their ring, a serpent cut in two swims on as two, the shark lunges', () => {
  // it is in Party's shuffled middle (and Classic and Nightmare keep their fixed stages)
  assert.strictEqual(R.ROUNDS[9].boss, 'shark');
  let met = 0;
  for (let seed = 1; seed <= 60; seed++) if (R.stageOrder(seed, 9).includes(9)) met++;
  assert.ok(met > 30, `Deep Dive turns up (${met} of 60 long games)`);
  const fresh = () => {
    const a = new R.Arena({ random: seeded(21), hero: 'knight' });
    a.startRound(9, 3);
    a.spawner = () => {};
    a.spawnExtras = () => {};
    a.enemies = [];
    return a;
  };
  // 🐡 come close and it puffs up (a yellow ring), then bursts into ten spines...
  let a = fresh();
  const p = a.player;
  let fish = a.spawn('puffer', { x: p.x, y: p.y - 150 });
  fish.y = p.y - 150;
  a.update(1 / 60, {});
  assert.strictEqual(fish.stage, 'puff');
  for (let i = 0; i < 60 && !fish.gone; i++) a.update(1 / 60, {});
  assert.ok(fish.gone, 'it burst');
  assert.strictEqual(a.foes.filter((f) => f.spine).length, 10);
  // ...unless you pop it first
  a = fresh();
  fish = a.spawn('puffer', { x: a.player.x, y: a.player.y - 150 });
  a.update(1 / 60, {});
  a.kill(fish);
  for (let i = 0; i < 60; i++) a.update(1 / 60, {});
  assert.strictEqual(a.foes.filter((f) => f.spine).length, 0, 'popped first: no spines');
  // 🦑 a squid's shock hurts inside its ring and not outside it
  for (const [off, hurts] of [[60, true], [R.SQUID.reach + 60, false]]) {
    a = fresh();
    const sq = a.spawn('squid', { x: a.player.x, y: a.player.y - off });
    sq.zapT = R.SQUID.warn - 0.01;
    sq.y = a.player.y - off;
    let hurt = false;
    a.hurtPlayer = () => (hurt = true);
    for (let i = 0; i < 70; i++) {
      sq.x = a.player.x;
      sq.y = a.player.y - off;
      a.update(1 / 60, {});
    }
    assert.strictEqual(hurt, hurts, `a shock ${off} px away`);
    assert.ok(a.drain().some((e) => e.type === 'squidZap'));
  }
  // 🐍 a serpent comes in seven pieces; break one in the middle and the piece behind it leads a serpent of its own
  a = fresh();
  a.hurtPlayer = () => {};
  a.spawn('snake', { x: 300, y: 200 });
  const pieces = a.enemies.filter((e) => e.kind === 'snake');
  assert.strictEqual(pieces.length, 7);
  assert.ok(!pieces.some((e) => e.elite), 'no golden serpents');
  for (let i = 0; i < 60; i++) a.update(1 / 60, {});
  for (let i = 1; i < 7; i++) assert.ok(Math.hypot(pieces[i].x - pieces[i - 1].x, pieces[i].y - pieces[i - 1].y) < 24, 'each piece follows the one in front');
  a.kill(pieces[3]);
  a.update(1 / 60, {});
  const heads = a.enemies.filter((e) => e.kind === 'snake' && e.lead == null);
  assert.strictEqual(heads.length, 2, 'two serpents now');
  // 🦈 the shark: an angry one lunges along a fixed line (shown first), then swims back
  a = fresh();
  a.hurtPlayer = () => {};
  a.startBoss();
  const b = a.boss;
  assert.strictEqual(b.id, 'shark');
  b.entering = false;
  b.enraged = true;
  a.bossAttack(b, 'lunge', { warn: 0.8 });
  const L = b.lunge;
  assert.ok(L && Math.abs(L.x1 - Math.min(Math.max(a.player.x, b.r), R.FIELD.w - b.r)) < 1, 'aimed at you');
  let near = Infinity;
  for (let i = 0; i < 240 && b.lunge; i++) {
    a.updateBoss(1 / 60);
    near = Math.min(near, Math.hypot(b.x - L.x1, b.y - L.y1));
  }
  assert.ok(near < 2, 'it got there');
  assert.ok(!b.lunge, 'and came back');
  // its bubbles come up from the bottom after yellow arrows
  a.bossAttack(b, 'rise', { n: 7, spd: 230 });
  assert.ok(a.beams.some((bm) => bm.kind === 'rise'));
  for (let i = 0; i < 60; i++) a.updateBeams(1 / 60);
  assert.ok(a.foes.filter((f) => f.bubble).length >= 7 && a.foes.every((f) => !f.bubble || f.vy < 0), 'bubbles rising');
});

test('🌊 the deep\'s treasure: seven new relics, and the alarm clock that freezes everything', () => {
  const a = new R.Arena({ random: seeded(31), hero: 'knight' });
  a.startRound(9, 3);
  a.spawner = () => {};
  a.spawnExtras = () => {};
  a.enemies = [];
  // 🍩 a heart, and room for it
  const mh = a.maxHearts;
  a.gainRelic('donut');
  assert.strictEqual(a.maxHearts, mh + 1);
  // 🎯 crits triple; 🦷 hits harder the more hearts you are missing
  assert.strictEqual(a.critMult(), 2);
  a.gainRelic('bullseye');
  assert.strictEqual(a.critMult(), 3);
  const m = a.might();
  a.gainRelic('tooth');
  a.hearts = a.maxHearts - 2;
  assert.ok(Math.abs(a.might() - m * 1.3) < 1e-9);
  // 🦔 losing a heart shoots spines
  a.gainRelic('hedgehog');
  a.player.inv = 0;
  const shots = a.shots.length;
  a.hurtPlayer('poo');
  assert.strictEqual(a.shots.length - shots, 16);
  // 🎸 every 6 s a chord: the bullets near you vanish, what is near gets hit
  a.gainRelic('guitar');
  a.player.inv = 99;
  a.foes = [{ x: a.player.x + 50, y: a.player.y, vx: 0, vy: 0, r: 8, life: 9 }];
  const poo = a.spawn('poo', { x: a.player.x, y: a.player.y - 90 });
  const hp = poo.hp;
  for (let i = 0; i < 6.1 * 60; i++) a.update(1 / 60, {});
  assert.ok(a.drain().some((e) => e.type === 'chord'));
  assert.ok(poo.hp < hp, 'the chord hit it');
  // 🧊 every 15th kill freezes what is around it; ⏰ an alarm clock freezes everything
  a.gainRelic('ice');
  const near = a.spawn('germ', { x: 200, y: 200 });
  a.kills = 14;
  a.kill(a.spawn('germ', { x: 210, y: 200 }));
  assert.ok(near.frozen > 0, 'frozen by the Ice Cube');
  const far = a.spawn('germ', { x: 600, y: 200 });
  const y0 = far.y;
  a.collect({ kind: 'clock', x: 0, y: 0 });
  assert.ok(far.frozen >= 3 - 1e-9);
  for (let i = 0; i < 60; i++) a.update(1 / 60, {});
  assert.strictEqual(far.y, y0, 'it stays put while frozen');
  // 🧃 a boss you beat heals 2
  a.gainRelic('juice');
  a.startBoss();
  a.hearts = 2;
  a.boss.entering = false;
  a.bossDown();
  assert.strictEqual(a.hearts, 4);
});

test('❄️ Snow Day: a snowball hurts only where it lands, a penguin slides along its lane, a snowflake only chills, the mammoth', () => {
  // it is in Party's shuffled middle (Classic and Nightmare keep their fixed stages)
  assert.strictEqual(R.ROUNDS[10].boss, 'mammoth');
  let met = 0;
  for (let seed = 1; seed <= 60; seed++) if (R.stageOrder(seed, 9).includes(10)) met++;
  assert.ok(met > 30, `Snow Day turns up (${met} of 60 long games)`);
  // its blizzard is a surprise only Snow Day has
  let storms = 0;
  for (let seed = 1; seed <= 200; seed++) {
    if (R.planRound(seed, 2, 10, 2).happenings.some((h) => h.id === 'blizzard')) storms++;
    assert.ok(!R.planRound(seed, 2, 4, 2).happenings.some((h) => h.id === 'blizzard'));
  }
  assert.ok(storms > 10, `blizzards: ${storms}`);
  const fresh = () => {
    const a = new R.Arena({ random: seeded(23), hero: 'knight' });
    a.startRound(10, 3);
    a.spawner = () => {};
    a.spawnExtras = () => {};
    a.enemies = [];
    a.weapons = {};
    return a;
  };
  // ⛄ a snowman lobs a snowball at where you are: it flies over everything (it can't hurt you in the air)...
  let a = fresh();
  let p = a.player;
  const sm = a.spawn('snowman', { x: p.x, y: 100 });
  sm.y = sm.stopY = 100;
  sm.stage = 'stand';
  sm.lobT = 0.01;
  a.update(1 / 60, { x: p.x, y: p.y });
  const ball = a.foes.find((f) => f.lob);
  assert.ok(ball, 'a snowball');
  assert.ok(Math.abs(ball.lob.x1 - p.x) < 1 && Math.abs(ball.lob.y1 - p.y) < 1, 'aimed at where you were');
  // ...stand in its yellow circle and the splat hurts; step out and only the shards are left to dodge
  const hearts = a.hearts;
  for (let i = 0; i < 80 && a.foes.some((f) => f.lob); i++) a.update(1 / 60, { x: p.x, y: p.y });
  assert.ok(a.hearts < hearts, 'stayed in the circle: hit');
  a = fresh();
  p = a.player;
  a.lob(p.x, 80, p.x, p.y);
  const x0 = p.x;
  let shards = 0;
  for (let i = 0; i < 80; i++) {
    a.update(1 / 60, { x: x0 + 140, y: p.y });
    shards = Math.max(shards, a.foes.filter((f) => f.shard).length);
  }
  assert.strictEqual(a.hearts, hearts, 'stepped out: no harm');
  assert.strictEqual(shards, R.SNOW.shards, 'it burst into icy shards');
  // 🐧 a penguin comes from the side at your height, shows its lane, then slides across: in the lane, you're hit
  a = fresh();
  p = a.player;
  const pg = a.spawn('penguin');
  assert.ok(pg.x < 0 || pg.x > R.FIELD.w, 'from the side');
  assert.ok(Math.abs(pg.y - p.y) <= 50, 'about your height');
  pg.y = p.y;
  const stages = [];
  for (let i = 0; i < 180 && !pg.gone; i++) {
    a.update(1 / 60, { x: p.x, y: p.y });
    pg.y = p.y;
    if (stages[stages.length - 1] !== pg.stage) stages.push(pg.stage);
  }
  assert.deepStrictEqual(stages.slice(0, 3), ['in', 'aim', 'slide']);
  assert.ok(a.hearts < hearts, 'in its lane: hit');
  // ❄️ a snowflake doesn't hurt: it chills you (a bit slower), and Ice Skates shrug it off
  a = fresh();
  p = a.player;
  a.spawn('flake', { x: p.x, y: p.y });
  a.update(1 / 60, { x: p.x, y: p.y });
  assert.strictEqual(a.hearts, hearts);
  assert.ok(a.effects.chill > 0, 'chilled');
  assert.ok(!a.enemies.some((e) => e.kind === 'flake'), 'it melted');
  const speed = (arena) => {
    arena.player.x = arena.player.tx = 100;
    arena.update(1 / 60, { x: 500, y: arena.player.y });
    return arena.player.x - 100;
  };
  const cold = speed(a);
  const warm = speed(fresh());
  assert.ok(cold < warm, `slower when chilled (${cold.toFixed(1)} vs ${warm.toFixed(1)})`);
  a = fresh();
  a.gainRelic('skates');
  a.spawn('flake', { x: a.player.x, y: a.player.y });
  a.update(1 / 60, { x: a.player.x, y: a.player.y });
  assert.ok(!a.effects.chill, 'skates: not chilled');
  a.effects.slow = 3;
  assert.ok(speed(a) > warm, 'skates: not slowed by a 🐢 either, and quicker');
  // 🦣 the mammoth: lobs, avalanches (yellow arrows, then snowballs that grow as they roll), a blizzard when angry
  a = fresh();
  a.startBoss();
  assert.strictEqual(a.boss.id, 'mammoth');
  a.boss.entering = false;
  a.boss.hp = a.boss.maxHp * 0.3;
  a.hurtBoss(1);
  const seen = new Set();
  let blown = 0;
  let grew = 0;
  a.hurtPlayer = () => {};
  for (let i = 0; i < 60 * 25; i++) {
    a.update(1 / 60, { x: 320, y: 700 });
    for (const bm of a.beams) seen.add(bm.kind);
    for (const f of a.foes) {
      if (f.lob) seen.add('lob');
      if (f.roll) grew = Math.max(grew, f.r);
    }
    blown = Math.max(blown, Math.abs(a.windOff));
  }
  for (const k of ['lob', 'avalanche', 'gust']) assert.ok(seen.has(k), k);
  assert.ok(grew > 16, `avalanche snowballs grow (${grew.toFixed(1)})`);
  assert.ok(blown > 100 && blown <= R.SNOW.gustPush, `the blizzard blows you up to ${blown.toFixed(0)} px off your pointer`);
  // the wind blows you sideways, smoothly (never a jump), and a robot leans into it
  a = fresh();
  a.gust(2, 0.2);
  const xs = [];
  for (let i = 0; i < 90; i++) {
    a.update(1 / 60, { x: 320, y: 600 });
    xs.push(a.player.x);
  }
  const jump = Math.max(...xs.slice(1).map((x, i) => Math.abs(x - xs[i])));
  assert.ok(Math.abs(xs[xs.length - 1] - 320) > 60, 'blown off the pointer');
  assert.ok(jump < 12, `smoothly (${jump.toFixed(1)} px a frame at most)`);
  const brain = newBrain(1, seeded(3));
  a.windOff = 100;
  brain.think = 1;
  brain.goal = { x: 320, y: 600 };
  assert.ok(botInput(a, brain, 1 / 60).x < 230, 'a robot leans into the wind');
});

test('❄️ the snow\'s treasure: a scarf, a stocking, ice skates, a jingle bell, a snow buddy and a sleigh ride', () => {
  const fresh = (relics) => {
    const a = new R.Arena({ random: seeded(37), hero: 'knight' });
    for (const id of relics) a.gainRelic(id);
    a.startRound(10, 3);
    a.spawner = () => {};
    a.spawnExtras = () => {};
    a.enemies = [];
    return a;
  };
  for (const id of ['scarf', 'stocking', 'skates', 'bell', 'buddy', 'sleigh']) assert.ok(R.RELICS[id] && R.RELICS[id].desc, id);
  assert.strictEqual(R.RELIC_IDS.length, 30);
  // 🧣 a shield every round; 🧦 a lucky box spins for you every round
  let a = fresh(['scarf', 'stocking']);
  assert.strictEqual(a.shield, 1);
  assert.ok(a.spin, 'a box spins');
  // 🔔 every 20th kill: the bullets near you turn into coins
  a = fresh(['bell']);
  const p = a.player;
  for (let i = 0; i < 5; i++) a.foes.push({ x: p.x + 40, y: p.y - 30 - i * 12, vx: 0, vy: 0, r: 7, life: 5 });
  a.foes.push({ x: p.x, y: p.y - 400, vx: 0, vy: 0, r: 7, life: 5 });
  a.kills = 19;
  const coins = a.pickups.filter((k) => k.kind === 'coin').length;
  a.kill(a.spawn('poo', { x: 60, y: 60 }));
  assert.strictEqual(a.foes.length, 1, 'only the far one is left');
  assert.ok(a.pickups.filter((k) => k.kind === 'coin').length >= coins + 5);
  // ☃️ a buddy lobs snowballs at the nearest enemy; 🛷 a sleigh flies over dropping presents
  a = fresh(['buddy', 'sleigh']);
  a.weapons = {};
  const dummy = () => {
    const e = a.spawn('poo', { x: 320, y: 300 });
    e.hp = e.maxHp = 9999;
    e.from = e.to = { x: 320, y: 300 };
    return e;
  };
  dummy();
  let flew = false;
  for (let i = 0; i < 60 * 12; i++) {
    a.update(1 / 60, { x: 320, y: 700 });
    if (a.sleigh) flew = true;
  }
  assert.ok(flew, 'the sleigh came by');
  assert.ok(a.dmg.buddy > 0 && a.dmg.sleigh > 0, JSON.stringify(a.dmg));
  assert.ok(R.DMG_SOURCES.includes('buddy') && R.DMG_SOURCES.includes('sleigh'));
});

test('📒 the Sticker Book: goals to play for, a career that adds up as you play, a hat for every full page', () => {
  // 44 stickers on five pages, each with a picture, a name, a goal and a rarity; every boss has one
  assert.strictEqual(R.STICKER_IDS.length, 44);
  for (const id of R.STICKER_IDS) {
    const s = R.STICKERS[id];
    assert.ok(s.icon && s.name && s.goal && R.STICKER_PAGES[s.page] && R.STICKER_RARITY[s.rarity] && s.need >= 1, id);
  }
  for (const r of R.ROUNDS) assert.ok(R.STICKERS[`boss_${r.boss}`], r.boss);
  assert.deepStrictEqual(R.stickersEarned(R.newCareer()), []);
  // one game, counted as it goes: the arena's own counters, plus what its events say
  const a = new R.Arena({ random: seeded(41), hero: 'wizard' });
  const tally = new R.Tally();
  const play = (frames) => {
    for (let i = 0; i < frames; i++) {
      a.update(1 / 60, { x: 320 + Math.sin(i / 30) * 200, y: 700 });
      for (const e of a.drain()) tally.note(e, a);
    }
  };
  a.hurtPlayer = () => {};
  a.startRound(0, 0);
  play(60 * 20);
  let g = tally.of(a);
  assert.ok(g.kills > 0 && g.kills === a.kills, `kills ${g.kills}`);
  assert.strictEqual(g.best.chain, Math.max(a.bestChain, a.chain));
  assert.strictEqual(g.hero.wizard, 1);
  assert.strictEqual(g.games, 0, 'not over yet');
  // a boss beaten without losing a heart: its sticker, and Flawless
  a.startBoss();
  a.boss.entering = false;
  a.hurtBoss(a.boss.hp + 1);
  play(1);
  g = tally.of(a, { played: true, won: true });
  assert.strictEqual(g.boss.meownicide, 1);
  assert.ok(g.got.flawless);
  assert.strictEqual(g.games, 1);
  assert.strictEqual(g.wins, 1);
  let career = R.careerAdd(R.newCareer(), g);
  for (const id of ['boss_meownicide', 'win', 'flawless']) assert.ok(R.stickersEarned(career).includes(id), id);
  // the career keeps adding up (totals add, bests keep the best) and survives a trip through the browser's storage
  career = R.careerAdd(career, g);
  assert.strictEqual(career.games, 2);
  assert.strictEqual(career.kills, 2 * g.kills);
  assert.strictEqual(career.boss.meownicide, 2);
  assert.strictEqual(career.best.chain, g.best.chain);
  assert.deepStrictEqual(R.careerFrom(JSON.stringify(career)), career);
  // ...and anything odd in what was saved is dropped
  const odd = R.careerFrom('{"kills":"-5","wins":"x","boss":{"nope":3,"shark":2},"hero":{"__proto__":4},"got":{"cheat":1,"ascend":1}}');
  assert.strictEqual(odd.kills, 0);
  assert.strictEqual(odd.wins, 0);
  assert.deepStrictEqual(odd.boss, { shark: 2 });
  assert.deepStrictEqual(odd.hero, {});
  assert.deepStrictEqual(odd.got, { ascend: 1 });
  assert.deepStrictEqual(R.careerFrom('not json'), R.newCareer());
  // the long goals show how far along they are
  assert.strictEqual(R.stickerProgress('kills', { ...R.newCareer(), kills: 1200 }), 1200);
  assert.strictEqual(R.stickerProgress('kills', { ...R.newCareer(), kills: 9999 }), 5000);
  // Classic and Nightmare: everybody is Smiley (no hero counted), and an ascent there is a sticker of its own
  const cl = new R.Arena({ random: seeded(2), hero: 'ninja', classic: true });
  const t2 = new R.Tally();
  t2.note({ type: 'ascended' }, cl);
  const c2 = t2.of(cl);
  assert.deepStrictEqual(c2.hero, {});
  assert.ok(c2.got.ascend && c2.got.ascendClassic && !c2.got.ascendNightmare && !c2.got.ascendExtended);
  assert.ok(t2.of(cl, { extended: true }).got.ascendExtended, 'in a 9-stage game');
  // lucky boxes, shrines, knockouts and loot hats
  const t3 = new R.Tally();
  for (const kind of ['burger', 'unicorn', 'thunder', 'shield']) t3.note({ type: 'power', kind });
  t3.note({ type: 'shrine', gift: 'heal' });
  t3.knockout();
  t3.lootHat('epic');
  assert.deepStrictEqual(Object.keys(t3.of(null).got).sort(), ['burger', 'thunder', 'unicorn']);
  assert.strictEqual(t3.of(null).kos, 1);
  t3.note({ type: 'shrine', gift: 'relic' });
  t3.note({ type: 'smartbomb', cleared: Array(41).fill([0, 0]) });
  t3.lootHat('legendary');
  const c3 = R.careerAdd(R.newCareer(), t3.of(null));
  for (const id of ['shrine', 'legendary', 'bomb', 'ko', 'burger']) assert.ok(R.stickersEarned(c3).includes(id), id);
  // the ones a browser saved: unknown ones dropped, no repeats
  assert.deepStrictEqual(R.stickerOwned('win,win,nope,__proto__,boss_shark'), ['win', 'boss_shark']);
  // a full page wins its hat, the whole book the 🦚; those hats can't be bought with tickets (robots never wear them)
  const bosses = R.STICKER_IDS.filter((id) => R.STICKERS[id].page === 'bosses');
  assert.ok(!R.pageDone('bosses', bosses.slice(1)));
  assert.deepStrictEqual(R.bookHats(bosses), ['slayer']);
  assert.deepStrictEqual(R.bookHats(R.STICKER_IDS), R.BOOK_HAT_IDS);
  assert.strictEqual(R.BOOK_HAT_IDS.length, 6);
  for (const [page, p] of Object.entries(R.STICKER_PAGES)) assert.strictEqual(R.HATS[p.hat].book, page);
  for (const id of R.BOOK_HAT_IDS) assert.ok(!R.HAT_IDS.includes(id) && !R.LOOT_HAT_IDS.includes(id), id);
  // stuck in crooked, but always the same way
  for (const id of R.STICKER_IDS) assert.ok(Math.abs(R.stickerTilt(id)) <= 8 && R.stickerTilt(id) === R.stickerTilt(id), id);
  // the page: the game counts as it goes and goes into the career only once; the wiki shows all eleven bosses
  const book = fs.readFileSync(path.join(ROOT, 'public/js/emoji/book.js'), 'utf8');
  assert.match(book, /saved\.get\('careerFor'\) !== gameKey/);
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  const order = main.match(/return \[([\d, ]+)\]\s*\.map\(\(i\) => \{\s*const r = R\.ROUNDS\[i\]/);
  assert.ok(order, 'the wiki lists the bosses');
  assert.deepStrictEqual(order[1].split(',').map(Number).sort((x, y) => x - y), R.ROUNDS.map((_, i) => i));
});

test('📺 the Big view: the normal game look, your field as big as the screen allows, the scenery edge to edge, a scoreboard', async () => {
  globalThis.EmojiRules = R;
  const { layout } = await import(require('url').pathToFileURL(path.join(ROOT, 'public/js/emoji/render.js')).href);
  const inside = (L, r) => r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= L.vw + 0.5 && r.y + r.h <= L.vh + 0.5;
  // a big screen: the field taller than in the Party view, still on the screen, the panels either side of it
  for (const [w, h] of [[1920, 1080], [1600, 900], [1440, 1080], [2560, 1080]]) {
    const party = layout(w, h);
    const big = layout(w, h, true);
    assert.ok(big.big && !party.big);
    assert.strictEqual(party.arena.s, 1010 / R.AREA.h, 'the Party view is as it was');
    assert.ok(big.arena.s > party.arena.s, `${w}x${h}: a bigger field`);
    for (const r of [big.arena, big.hud, big.minis]) assert.ok(inside(big, r), `${w}x${h}: on the screen`);
    assert.ok(big.hud.x + big.hud.w <= big.arena.x && big.minis.x >= big.arena.x + big.arena.w, 'the panels beside the field');
  }
  // a phone held upright: the field as wide as it goes (20% bigger on today's tall phones), a strip for the others
  for (const [w, h] of [[360, 640], [412, 860], [390, 844], [430, 932]]) {
    const party = layout(w, h);
    const big = layout(w, h, true);
    assert.ok(big.portrait && big.arena.s > party.arena.s, `${w}x${h}: a bigger field`);
    assert.ok(big.arena.w <= big.vw, 'no wider than the screen');
    assert.ok(Math.abs(big.vw * big.scale - w) < 1 && big.vh * big.scale <= h + 1, `${w}x${h}: fits the phone`);
    for (const r of [big.arena, big.hud, big.minis]) assert.ok(inside(big, r), `${w}x${h}: on the screen`);
    assert.ok(big.minis.y >= big.arena.y + big.arena.h && big.minis.h >= 280, `${w}x${h}: room under the field for the others`);
    if (h / w > 1.9) assert.ok(big.arena.s >= party.arena.s * 1.19 && big.vh > 1920, `${w}x${h}: a tall phone's height used`);
  }
  // the switch: V or the 📺 button, remembered on the device; the scoreboard and the scenery are drawn in it
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const render = fs.readFileSync(path.join(ROOT, 'public/js/emoji/render.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public/emoji.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/css/emoji.css'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  assert.match(game, /let bigView = saved\.get\('view'\) === 'big'/);
  assert.match(game, /e\.code === 'KeyV'\) toggleView\(\)/);
  assert.match(game, /L = layout\(w, h, bigView \|\| wide, wide\)/);
  assert.match(game, /if \(L\.big\) return drawBoard\(t, k\)/);
  assert.match(game, /if \(L\.big && !L\.wide\) drawWideStage\(/);
  assert.match(game, /function liveScore\(p\)/, 'the scoreboard and your rank go by the scores right now');
  assert.match(render, /export function drawWideStage\(/);
  assert.match(render, /export function drawFieldEdges\(/);
  assert.match(html, /id="view"/);
  assert.match(css, /body\.big-view\[data-screen='game'\] \.game-buttons/);
  assert.match(main, /V 📺 Big view/);
});

test('⚖️ balance pass: the Zapper reaches a boss, the Angel heals or shields, the mutators in line with each other', () => {
  // the Wizard's Zapper: its lightning arcs up to a boss across the screen (it used to stop 300 px out, so the
  // Wizard's own weapon did nothing in a boss fight)
  const w = quiet(41, 'wizard', 1, 1);
  w.startBoss();
  w.player.inv = 999;
  const settle = () => {
    w.enemies = [];
    w.foes = [];
    w.player.inv = 999;
    w.update(0.05, { x: 320, y: 720 });
  };
  for (let i = 0; i < 200 && w.boss.entering; i++) settle();
  assert.ok(!w.boss.entering, 'the boss is in');
  const hp = w.boss.hp;
  for (let i = 0; i < 100; i++) settle();
  assert.ok(Math.hypot(w.boss.x - w.player.x, w.boss.y - w.player.y) > 300, 'the boss is across the screen');
  assert.ok(w.boss.hp < hp, `the lightning reached the boss (${hp} → ${w.boss.hp})`);
  // the Angel's Blessing: a heart back when hurt, a shield only when every heart is there
  const an = quiet(42, 'angel');
  an.hearts = an.maxHearts - 1;
  an.specialCd = 0;
  assert.ok(an.useSpecial({}));
  assert.strictEqual(an.hearts, an.maxHearts);
  assert.strictEqual(an.shield, 0, 'a heart, not a shield as well');
  an.specialCd = 0;
  assert.ok(an.useSpecial({}));
  assert.strictEqual(an.shield, 1, 'with every heart: a shield');
  for (let i = 0; i < 3; i++) {
    an.specialCd = 0;
    an.useSpecial({});
  }
  assert.strictEqual(an.shield, 1, 'one shield at a time from blessings');
  // Love Missiles never miss, so they come slower and softer than an aimed gun's shots
  assert.ok(R.LOVE.cd[0] > 1 && R.LOVE.dmg < 3);
  // the mutators (robot games: Glass Cannon and Turbo were the easiest games, Big Bosses the hardest: 1.2× health made
  // it far the hardest, 4.1 ascents of 8 against 5.3 with none; 1.1× is about 4.8)
  const make = (mutator, hero = 'classic') => new R.Arena({ random: seeded(43), hero, mutator });
  assert.ok(Math.abs(make('glass').might() / make(null).might() - 1.3) < 1e-9);
  assert.strictEqual(make('glass').hearts, make(null).hearts - 1);
  assert.ok(Math.abs(make('turbo').fireRate() / make(null).fireRate() - 1.2) < 1e-9);
  const bossHp = (mutator) => {
    const a = make(mutator);
    a.startRound(2, 2);
    a.startBoss();
    return a.boss.maxHp;
  };
  const ratio = bossHp('giants') / bossHp(null);
  assert.strictEqual(R.MUTATORS.giants.bossHp, 1.1);
  assert.ok(Math.abs(ratio - R.MUTATORS.giants.bossHp) < 0.03, `Big Bosses: ${ratio.toFixed(2)}× health`);
  assert.match(R.MUTATORS.glass.text, /\+30% damage/);
});

test('⚖️ balance pass 3: the last boss shows its dash in Party too; Smiley, the Ninja, the Archer and the Astronaut', () => {
  // the Sweaty Aubergine winds up each dash (the yellow arrow), in Party and on the Big Screen too
  for (const wide of [false, true]) {
    const a = new R.Arena({ random: seeded(71), hero: 'knight', wide });
    a.startRound(5, 5);
    a.startBoss();
    const b = a.boss;
    assert.strictEqual(b.id, 'aubergine');
    b.entering = false;
    b.cd = b.cd.map(() => 99);
    a.player.inv = 99;
    a.updateBoss(1 / 60);
    assert.ok(b.dash && b.dash.go > b.t, 'it winds up first');
    assert.strictEqual(b.dash.tell, R.FINALE.dashTell, '(the arrow fills up over this long)');
    const x0 = b.x;
    const y0 = b.y;
    for (let i = 0; i < 10; i++) a.updateBoss(1 / 60);
    assert.ok(b.x === x0 && b.y === y0, 'it holds still while the arrow shows');
    for (let i = 0; i < 20; i++) a.updateBoss(1 / 60);
    assert.ok(b.x !== x0 || b.y !== y0, 'then off it goes');
  }
  // Smiley (everybody's first hero) has a 5th heart; in Classic and Nightmare the hearts are the mode's own
  assert.strictEqual(R.HEROES.classic.hearts, 5);
  assert.strictEqual(new R.Arena({ random: seeded(1), hero: 'classic', classic: true }).maxHearts, R.CLASSIC.hearts);
  assert.strictEqual(new R.Arena({ random: seeded(1), hero: 'classic', nightmare: true }).maxHearts, R.NIGHTMARE.hearts);
  // the Ninja fires 15% faster than the other beam heroes
  const rate = (hero) => new R.Arena({ random: seeded(2), hero }).fireRate();
  assert.ok(Math.abs(rate('ninja') / rate('classic') - 1.15) < 1e-9);
  assert.strictEqual(rate('vampire'), rate('classic'));
  // the Archer fires 20% faster (was 15%), and the Astronaut's Moonrise comes round every 14 s (was 18)
  assert.ok(Math.abs(rate('archer') / rate('classic') - 1.2) < 1e-9);
  assert.strictEqual(R.HEROES.astro.special.cd, 14);
});

test('⚖️ balance pass 4: Garlic, Popcorn and Wingmen were the weakest weapons', () => {
  // (the numbers they had before: Garlic ticked every 0.5 s over 58 + 13 a level; a kernel 0.55; a wingman's shot 0.9)
  assert.ok(R.GARLIC.tick < 0.5 && R.GARLIC.r0 > 58 && R.GARLIC.rL > 13);
  assert.ok(R.CORN.dmg > 0.55 && R.CORN.edmg > 0.7);
  assert.ok(R.WING.dmg > 0.9 && R.WING.edmg > 1.3);
  const arm = (id) => {
    const a = quiet(52);
    a.weapons = { [id]: 1 };
    a.player.x = 320;
    a.player.y = 760;
    return a;
  };
  // 🧄 the aura reaches further and hurts more often
  let a = arm('garlic');
  assert.strictEqual(a.garlicRadius(), R.GARLIC.r0 + R.GARLIC.rL);
  const e = a.spawn('germ', { x: 320, y: 0 });
  a.enemies = [e];
  e.hp = e.maxHp = 999;
  let ticks = 0;
  for (let t = 0; t < 1.4; t += 1 / 60) {
    const hp = e.hp;
    e.x = 320;
    e.y = 760 - (58 + 13 + e.r) - 8; // (8 px outside the old aura at level 1)
    a.fire(1 / 60);
    if (e.hp < hp) ticks++;
  }
  assert.ok(ticks >= 4, `just outside the old aura it is hurt every ${R.GARLIC.tick} s (${ticks} times in 1.4 s)`);
  // 🍿 each kernel and 🛩️ each wingman's shot hits harder
  for (const [id, kind, want] of [['popcorn', 'corn', R.CORN.dmg], ['wingmen', 'option', R.WING.dmg]]) {
    a = arm(id);
    for (let t = 0; t < 3 && !a.shots.some((s) => s.kind === kind); t += 1 / 60) a.fire(1 / 60);
    const s = a.shots.find((x) => x.kind === kind);
    assert.ok(s, id + ' fires');
    assert.ok(Math.abs(s.dmg / want - a.might()) < 1e-9, `${id}: ${s.dmg} = ${want} × might`);
  }
});

test('🖥️ Big Screen: Party on a widescreen field, more of everything, the shop in the middle of the strip', () => {
  // the field and its strip are 16:9; the height is the usual one (bullets take as long to reach you)
  assert.strictEqual(R.WIDE_FIELD.h, R.FIELD.h);
  assert.ok(Math.abs(R.WIDE_AREA.w / R.WIDE_AREA.h - 16 / 9) < 0.01, 'a widescreen');
  const a = new R.Arena({ hero: 'knight', wide: true, random: seeded(5) });
  const n = new R.Arena({ hero: 'knight', random: seeded(5) });
  assert.ok(a.wide && a.F === R.WIDE_FIELD && a.A === R.WIDE_AREA);
  assert.ok(!n.wide && n.F === R.FIELD && n.A === R.AREA && n.wf === 1, 'the usual game is as it was');
  assert.ok(!new R.Arena({ classic: true, wide: true }).wide, "(Big Screen is Party's rules: Classic never goes wide)");
  assert.strictEqual(a.player.x, R.WIDE_FIELD.w / 2, 'you start in the middle');
  assert.ok(R.WIDE.hearts >= 1 && a.maxHearts === R.HEROES.knight.hearts + R.WIDE.hearts && a.hearts === a.maxHearts, 'a heart more to start with');
  assert.strictEqual(n.maxHearts, R.HEROES.knight.hearts, '(the usual game: as before)');
  // a squadron of butterflies forms up in the middle of the sky on the usual field; on the Big Screen, above you (but
  // never nearer the edge than the usual field's middle), and Lady Bugzilla's squadrons fly along with her. (Robot
  // runs: formed up in the middle of the wide sky, they dived on you from far off, and her fight knocked out 9%, against
  // 4% on the usual field; now 4%)
  const middleOf = (arena) => {
    const xs = arena.enemies.filter((e) => e.kind === 'butterfly').map((e) => e.slotX);
    return (Math.min(...xs) + Math.max(...xs)) / 2;
  };
  for (const px of [100, 900, 1300]) {
    const w = new R.Arena({ hero: 'knight', wide: true, random: seeded(4) });
    const u = new R.Arena({ hero: 'knight', random: seeded(4) });
    w.player.x = px;
    u.player.x = Math.min(px, u.F.w - 20);
    w.spawnFormation(5);
    u.spawnFormation(5);
    assert.ok(Math.abs(middleOf(u) - u.F.w / 2) < 1e-6, 'the usual field: the middle');
    const want = Math.min(Math.max(px, R.FIELD.w / 2), w.F.w - R.FIELD.w / 2);
    assert.ok(Math.abs(middleOf(w) - want) < 1e-6, `the Big Screen: above you (${px})`);
  }
  const bz = new R.Arena({ hero: 'knight', wide: true, random: seeded(4) });
  bz.startBoss();
  bz.boss.entering = false;
  bz.boss.x = 500;
  bz.spawnFormation(5);
  assert.ok(Math.abs(middleOf(bz) - 500) < 1e-6 && bz.enemies.every((e) => e.escort), "a boss's squadron forms up around it");
  bz.boss.x = 800;
  for (const e of bz.enemies) bz.moveButterfly(e, 1 / 60);
  assert.ok(Math.abs(middleOf(bz) - 800) < 1e-6, '...and flies along with it');
  // (and a diving butterfly swings sideways less fast there)
  assert.ok(R.WIDE.dive < 500);
  // more enemies at once; whatever covers the whole field (rain, meteors) as thick as usual; rows centred
  assert.strictEqual(a.many(6), Math.round(6 * R.WIDE.spawn));
  assert.ok(a.many(6) > 6);
  assert.strictEqual(n.many(6), 6);
  assert.strictEqual(a.fill(10), Math.round((10 * R.WIDE_FIELD.w) / R.FIELD.w));
  assert.strictEqual(n.fill(10), 10);
  assert.deepStrictEqual(n.rowXs(6, 92), [90, 182, 274, 366, 458, 550], "(the usual field's rows are where they were)");
  assert.ok(Math.abs(a.rowXs(3, 200)[1] - R.WIDE_FIELD.w / 2) < 1e-9);
  // a wave fills the width: more enemies than on the usual field, spread right across it
  const plan = R.planRound(3, 0, 0, 0);
  plan.boss = { ...plan.boss, mods: [] };
  const wave = (arena) => {
    arena.startRound(0, 0, plan);
    arena.player.inv = 1e9;
    let most = 0;
    let right = 0;
    for (let i = 0; i < 60 * 25; i++) {
      arena.update(1 / 60, { x: arena.F.w / 2, y: arena.F.h * 0.8 });
      most = Math.max(most, arena.enemies.length);
      for (const e of arena.enemies) right = Math.max(right, e.x);
      arena.drain();
    }
    return { most, right };
  };
  const ww = wave(new R.Arena({ hero: 'knight', wide: true, random: seeded(8) }));
  const nw = wave(new R.Arena({ hero: 'knight', random: seeded(8) }));
  assert.ok(ww.most > nw.most * 1.4, `more enemies at once (${ww.most} vs ${nw.most})`);
  assert.ok(ww.right > R.FIELD.w * 2, 'all the way across');
  // the shop: in the middle of the strip; your hearts and kit are either side of it, so you only dock under it
  a.startRound(0, 0, plan);
  a.enemies = [];
  a.player.inv = 1e9;
  const rects = a.shopRects();
  const left = rects[0].x;
  const right = R.WIDE_FIELD.w - (rects[rects.length - 1].x + rects[rects.length - 1].w);
  assert.ok(rects.every((r) => r.w === R.WIDE.shopW && r.y === R.WIDE_FIELD.h), 'items their own size, on the strip');
  assert.ok(Math.abs(left - right) < 1e-6 && left > 300, 'in the middle');
  const fly = (x) => {
    for (let i = 0; i < 90; i++) {
      a.update(1 / 60, { x, y: a.A.h - 10 });
      a.enemies = [];
      a.foes = [];
      a.drain();
    }
  };
  fly(40);
  assert.ok(!a.docked && a.player.y <= R.WIDE_FIELD.h - R.PLAYER.r, 'not over your hearts');
  fly(rects[1].x + rects[1].w / 2);
  assert.ok(a.docked, 'under the shop: docked');
  // a swaying boss keeps to the middle and glides (no whipping across the wide screen)
  const b = new R.Arena({ hero: 'knight', wide: true, random: seeded(12) });
  b.startRound(0, 0, plan);
  b.enemies = [];
  b.startBoss();
  b.player.inv = 1e9;
  let lo = Infinity;
  let hi = -Infinity;
  let jump = 0;
  let last = null;
  for (let i = 0; i < 60 * 30; i++) {
    b.update(1 / 60, { x: b.F.w / 2, y: b.F.h * 0.85 });
    b.drain();
    if (!b.boss) break;
    if (b.boss.entering) continue;
    if (last) jump = Math.max(jump, Math.hypot(b.boss.x - last.x, b.boss.y - last.y));
    last = { x: b.boss.x, y: b.boss.y };
    lo = Math.min(lo, b.boss.x);
    hi = Math.max(hi, b.boss.x);
  }
  assert.ok(hi - lo > 400 && hi - lo <= 2 * R.WIDE.sway + 1, `it sways (${Math.round(lo)}..${Math.round(hi)})`);
  assert.ok(jump < 12, `smoothly (${jump.toFixed(1)} px in a frame)`);
  // a hand to high-five turns up within reach (a normal field's width of you), not across the room
  for (const x of [100, R.WIDE_FIELD.w / 2, R.WIDE_FIELD.w - 60]) {
    b.player.x = x;
    for (let i = 0; i < 60; i++) {
      const hx = b.nearX(50);
      assert.ok(Math.abs(hx - x) <= R.FIELD.w && hx >= 50 && hx <= R.WIDE_FIELD.w - 50, `a hand at ${Math.round(hx)} for you at ${x}`);
    }
  }
  const spread = Array.from({ length: 200 }, () => n.nearX(50));
  assert.ok(Math.min(...spread) < 120 && Math.max(...spread) > R.FIELD.w - 120, '(on the usual field, anywhere, as before)');
  // ...and so do the gift boxes, and the hands and gifts of a surprise
  b.player.x = 120;
  b.pickups = [];
  b.boxT = 0;
  b.spawnExtras(0.01);
  b.runHappening('gifts');
  b.runHappening('hands');
  const boxes = b.pickups.filter((k) => k.kind === 'box');
  const hands = b.pickups.filter((k) => k.kind === 'hand');
  assert.ok(boxes.length === 4 && hands.length >= 6, `a box, three gifts and the hands (${boxes.length}, ${hands.length})`);
  assert.ok(b.pickups.every((k) => Math.abs(k.x - 120) <= R.FIELD.w), 'all within reach of you');
  assert.strictEqual(n.nearC(), R.FIELD.w / 2, '(the usual field: round the middle, as before)');
  // more of the enemies that fill the field, but no more of the ones that come for you: wherever they start, they all
  // end up where you are
  const most = (wide) => {
    const q = new R.Arena({ hero: 'knight', wide, random: seeded(33) });
    const qp = R.planRound(3, 0, 0, 2);
    q.startRound(0, 2, { ...qp, spawns: { ghost: [0.2, 3, 2], poo: [0.2, 3, 1] }, boss: { ...qp.boss, mods: [] } });
    q.enemies = [];
    q.happenings = [];
    const top = { ghost: 0, poo: 0 };
    for (let i = 0; i < 60 * 8; i++) {
      q.player.inv = 1e9;
      q.update(1 / 60, { x: q.F.w / 2, y: q.F.h * 0.85 });
      q.drain();
      for (const kind in top) top[kind] = Math.max(top[kind], q.enemies.filter((e) => e.kind === kind && !e.sent).length);
    }
    return top;
  };
  const mw = most(true);
  const mn = most(false);
  assert.ok(mw.poo > mn.poo, `more poos (${mw.poo} vs ${mn.poo})`);
  assert.ok(mw.ghost <= Math.round(3 * R.WIDE.hunt) && R.WIDE.hunt < R.WIDE.spawn, `not more ghosts than that (${mw.ghost} vs ${mn.ghost})`);
  assert.ok(['ghost', 'aub', 'bee', 'butterfly'].every((kind) => R.HUNTERS.has(kind)) && !R.HUNTERS.has('poo') && !R.HUNTERS.has('germ'));
  // poos wander and butterflies swoop in no faster than on the usual field (they used to cross the wide one in the same
  // time, so twice as fast), and the usual field's butterflies still come in from its edges
  const quickest = (wide, kind) => {
    const q = new R.Arena({ hero: 'knight', wide, random: seeded(21) });
    const qp = R.planRound(3, 0, 0, 2);
    q.startRound(0, 2, { ...qp, spawns: {}, boss: { ...qp.boss, mods: [] } });
    q.enemies = [];
    q.happenings = [];
    if (kind === 'poo') for (let i = 0; i < 6; i++) q.spawn('poo', { x: q.F.w * (0.1 + i * 0.15), y: 200 });
    else q.spawnFormation(5);
    const from = q.enemies.map((e) => ({ x: e.x, y: e.y }));
    const last = new Map(q.enemies.map((e) => [e.id, { x: e.x, y: e.y }]));
    let top = 0;
    for (let i = 0; i < 60 * 6; i++) {
      q.player.inv = 1e9;
      q.update(1 / 60, { x: 40, y: q.F.h - 30 });
      q.drain();
      for (const e of q.enemies) {
        const l = last.get(e.id);
        if (l && (kind === 'poo' || e.stage === 'enter')) top = Math.max(top, Math.hypot(e.x - l.x, e.y - l.y) * 60);
        last.set(e.id, { x: e.x, y: e.y });
      }
    }
    return { top, from };
  };
  for (const kind of ['poo', 'butterfly']) {
    const w = quickest(true, kind).top;
    const u = quickest(false, kind).top;
    assert.ok(w < u * 1.35, `${kind}s no faster (${Math.round(w)} vs ${Math.round(u)} px/s at most)`);
  }
  assert.ok(quickest(false, 'butterfly').from.every((p) => (p.x === -30 || p.x === R.FIELD.w + 30) && p.y === 40), '(the usual field: from its edges, as before)');
  // the Sweaty Aubergine doesn't wander off across the room: a way off from you, it comes back your way
  const fin = new R.Arena({ hero: 'knight', wide: true, random: seeded(7) });
  const fplan = R.planRound(3, 5, 5, 5);
  fplan.boss = { ...fplan.boss, mods: [] };
  fin.startRound(5, 5, fplan);
  fin.enemies = [];
  fin.startBoss();
  assert.strictEqual(fin.boss.id, 'aubergine');
  let far = 0;
  for (let i = 0; i < 60 * 30; i++) {
    fin.player.inv = 1e9;
    fin.update(1 / 60, { x: 150, y: fin.F.h * 0.85 });
    fin.drain();
    fin.enemies = [];
    if (fin.boss && !fin.boss.entering) far = Math.max(far, Math.abs(fin.boss.x - fin.player.x));
  }
  assert.ok(far > 300 && far < R.FIELD.w * 1.4, `it stays near you (at most ${Math.round(far)} px away)`);
  // ...and, as you can't keep under it as much on the wide field, it has a little less health (the other bosses don't)
  const bossHp = (wide, stage) => {
    const q = new R.Arena({ hero: 'knight', wide, random: seeded(9) });
    const qp = R.planRound(3, stage, stage, stage);
    q.startRound(stage, stage, { ...qp, boss: { ...qp.boss, mods: [] } });
    q.startBoss();
    return q.boss.maxHp;
  };
  assert.ok(R.WIDE.finalHp < 1 && Math.abs(bossHp(true, 5) - bossHp(false, 5) * R.WIDE.finalHp) <= 1, `the Aubergine: ${bossHp(true, 5)} vs ${bossHp(false, 5)}`);
  assert.strictEqual(bossHp(true, 4), bossHp(false, 4), '(another boss: as tough as on the usual field)');
  // the break's cards are bigger (there is the room), and still on the field
  b.cards = [{ kind: 'weapon', id: 'beam' }, { kind: 'weapon', id: 'zap' }, { kind: 'weapon', id: 'heart' }];
  b.phase = 'break';
  const cr = b.cardRects();
  assert.ok(cr.every((r) => r.big === R.WIDE.cards && r.w === 180 * R.WIDE.cards && r.x > 0 && r.x + r.w < b.F.w && r.y + r.h < b.F.h));
  // the pictures everybody else sees carry more of a wide arena, and the server lets them through
  const big = new R.Arena({ hero: 'knight', wide: true, random: seeded(3) });
  big.startRound(0, 0, plan);
  for (let i = 0; i < 60; i++) big.enemies.push({ kind: 'poo', x: 100 + i * 25, y: 300, r: 20, hp: 5 });
  const snap = big.snapshot();
  assert.strictEqual(snap.e.length / 3, big.many(26));
  assert.strictEqual(sanitizeSnap(snap).e.length, snap.e.length);
});

test('🖥️ Big Screen matches: the server mode, robots play it to the end, and the page lays it out on the whole screen', async () => {
  const g = new EmojiGame('WIDE', { random: seeded(90) });
  const h = g.addPlayer('Host', 'wizard');
  g.setSettings(h.id, { mode: 'wide', length: 'quick' });
  assert.strictEqual(g.settings.mode, 'wide');
  for (let i = 0; i < 3; i++) g.addBot(h.id);
  g.start(h.id, 0);
  const view = g.viewFor(h.id);
  assert.ok(view.wide && !view.classic, 'Party rules, wide');
  assert.strictEqual(view.players.find((p) => p.id === h.id).hero, 'wizard', 'heroes as in Party');
  const bots = g.players.filter((p) => p.isBot);
  assert.ok(bots.every((p) => p.arena.wide && p.arena.F === R.WIDE_FIELD));
  // a whole match of robots
  const m = new EmojiGame('WIDE', { random: seeded(91) });
  m.settings.length = 'quick';
  m.settings.mode = 'wide';
  for (let i = 0; i < 4; i++) m.addBot(null);
  let now = 0;
  m.start(null, now);
  while (m.phase !== 'ended' && now < 15 * 60000) {
    now += 50;
    m.tick(now);
  }
  assert.strictEqual(m.phase, 'ended');
  assert.strictEqual(m.results.length, 4);
  assert.ok(m.results.some((r) => r.score > 0));
  for (const p of m.players) assert.ok(p.arena.wide && p.arena.player.x >= 0 && p.arena.player.x <= R.WIDE_FIELD.w);
  // (back to a Party match: not wide)
  m.toLobby(null);
  m.settings.mode = 'party';
  m.start(null, 0);
  assert.ok(!m.viewFor(m.players[0].id).wide && !m.players[0].arena.wide);

  // the screen: the field and its strip ARE the screen on a widescreen; another shape still shows all of it
  globalThis.EmojiRules = R;
  const { layout, useField } = await import(require('url').pathToFileURL(path.join(ROOT, 'public/js/emoji/render.js')).href);
  useField(true);
  try {
    for (const [w, h2] of [[1920, 1080], [1600, 900], [1440, 900], [2560, 1080], [1366, 768]]) {
      const L = layout(w, h2, true, true);
      const A = L.arena;
      assert.ok(L.wide && !L.portrait, `${w}x${h2}`);
      assert.ok(A.x >= -0.5 && A.y >= -0.5 && A.x + A.w <= L.vw + 0.5 && A.y + A.h <= L.vh + 0.5, `${w}x${h2}: all of it on the screen`);
      assert.ok(A.w >= L.vw - 1 || A.h >= L.vh - 1, `${w}x${h2}: edge to edge`);
      assert.ok(Math.abs(A.w / A.h - R.WIDE_AREA.w / R.WIDE_AREA.h) < 0.01);
      if (Math.abs(w / h2 - 16 / 9) < 0.01) assert.ok(A.w >= L.vw - 1 && A.h >= L.vh - 2, `${w}x${h2}: the whole screen`);
    }
    // a phone held upright: drawn like the Big view (the field across the phone, everybody else under it)
    const P = layout(390, 844, true, true);
    assert.ok(P.portrait && P.big && !P.wide && P.arena.w <= P.vw + 0.5);
    assert.ok(Math.abs(P.arena.w / P.arena.h - R.WIDE_AREA.w / R.WIDE_AREA.h) < 0.01, 'the wide field, whole');
  } finally {
    useField(false);
  }
  // the page: a mode button, its own best score and wiki tab; the game draws its own HUD and scoreboard for it
  const main = fs.readFileSync(path.join(ROOT, 'public/js/emoji/main.js'), 'utf8');
  const game = fs.readFileSync(path.join(ROOT, 'public/js/emoji/game.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/css/emoji.css'), 'utf8');
  assert.ok(main.includes("['wide', '🖥️', 'Big Screen'"), 'a mode button');
  assert.ok(main.includes("'best.wide'") && main.includes("if (tab === 'wide')"), 'its own best score, a wiki tab');
  assert.ok(game.includes('wide: !!st.wide') && game.includes("setWide(ph !== 'lobby' && !!st.wide)"), 'the arena is told');
  assert.ok(game.includes('if (L.wide) return drawHudWide(t, k)') && game.includes('if (L.wide) return drawBoardWide(t, k)'));
  assert.match(css, /body\.wide #view/);
});
