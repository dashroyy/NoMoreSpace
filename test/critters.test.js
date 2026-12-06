// Star Critters: the critters and their numbers, fights (the same teams and seed always give the same fight),
// team bonuses, three-of-a-kind evolution, the shared pool, a whole match of robots, a live practice match over
// the socket, and the arcade page.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const D = require('../server/critters/data');
const { fight, synergies, hexDist, seeded } = require('../server/critters/combat');
const { CrittersGame } = require('../server/critters/engine');

const ROOT = path.join(__dirname, '..');

test('the critters: 24 of them, each with three evolved names, an element, a job and a power', () => {
  assert.strictEqual(D.CRITTERS.length, 24);
  for (const c of D.CRITTERS) {
    assert.strictEqual(c.evo.length, 3, c.id);
    assert.strictEqual(new Set(c.evo).size, 3, `${c.id}: three different names`);
    assert.ok(D.TYPES[c.type] && D.ROLES[c.role], c.id);
    assert.strictEqual(c.power.p.length, 3, c.id);
  }
  // every element and job has enough critters to reach its top bonus
  for (const k of [...D.TYPE_IDS, ...D.ROLE_IDS]) assert.ok(D.CRITTERS.filter((c) => c.type === k || c.role === k).length >= 4, k);
  // the elements go round in a circle
  const seen = new Set();
  let t = 'blaze';
  for (let i = 0; i < 5; i++) {
    seen.add(t);
    t = D.TYPES[t].beats;
  }
  assert.strictEqual(t, 'blaze');
  assert.strictEqual(seen.size, 5);
});

test('evolved critters are much stronger, and have their evolved names', () => {
  for (const c of D.CRITTERS) {
    const [a, b, s3] = [1, 2, 3].map((s) => D.statsOf(c.id, s));
    assert.ok(b.hp > a.hp * 1.7 && s3.hp > b.hp * 1.7, c.id);
    assert.ok(b.atk > a.atk * 1.7 && s3.atk > b.atk * 1.7, c.id);
    assert.ok(s3.power > b.power && b.power > a.power, c.id);
    assert.deepStrictEqual([a.name, b.name, s3.name], c.evo);
  }
});

const unit = (uid, id, star, c, r) => ({ uid, id, star, c, r });

test('a fight: the same teams and seed give the same fight, and a stronger team wins', () => {
  const A = { units: [unit(1, 'crab', 2, 3, 0), unit(2, 'chick', 2, 3, 3), unit(3, 'bunny', 2, 2, 0)], treats: [] };
  const B = { units: [unit(11, 'crab', 1, 3, 0), unit(12, 'chick', 1, 3, 3), unit(13, 'bunny', 1, 2, 0)], treats: [] };
  const f1 = fight(A, B, 42);
  const f2 = fight(A, B, 42);
  assert.deepStrictEqual(f1, f2);
  assert.strictEqual(f1.winner, 'a', 'evolved critters beat the same critters unevolved');
  assert.ok(f1.events.some((e) => e.k === 'at') && f1.events.some((e) => e.k === 'die'));
  assert.ok(f1.duration > 0 && f1.duration <= 30);
  // the two halves face each other: front rows are next to each other
  const [a0] = f1.start.filter((u) => u.uid === 1);
  const [b0] = f1.start.filter((u) => u.uid === 11);
  assert.ok(hexDist(a0, b0) <= 2);
});

test('powers fire: energy fills from attacks and each kind of power does its thing', () => {
  const kinds = new Set();
  for (const c of D.CRITTERS) {
    const A = { units: [unit(1, c.id, 2, 3, 0), unit(2, 'koala', 2, 2, 0)], treats: [] };
    const B = { units: [unit(11, 'crab', 2, 3, 0), unit(12, 'pig', 2, 4, 0), unit(13, 'chick', 1, 3, 3)], treats: [] };
    const f = fight(A, B, 7);
    const cast = f.events.find((e) => e.k === 'cast' && e.u === 1);
    if (cast) kinds.add(cast.kind);
  }
  for (const k of ['bolt', 'nova', 'heal', 'shield', 'rally', 'stun', 'chain', 'rain', 'leap']) assert.ok(kinds.has(k), `${k} was used`);
});

test('team bonuses count different critters, and charms count as one more', () => {
  const units = [unit(1, 'chick', 1, 0, 0), unit(2, 'chick', 1, 1, 0), unit(3, 'cat', 1, 2, 0)];
  const s = synergies(units, []);
  assert.strictEqual(s.count.blaze, 2, 'two chicks are one critter');
  assert.strictEqual(s.level.blaze, 1);
  assert.strictEqual(synergies(units, ['charm_blaze']).count.blaze, 3);
  assert.strictEqual(synergies([...units, unit(4, 'fox', 1, 3, 0), unit(5, 'tiger', 1, 4, 0)], []).level.blaze, 2);
});

test('burning: a hit with charcoal sets the target alight once, and again only after the burn has run out', () => {
  const A = { units: [{ ...unit(1, 'chick', 1, 3, 3), items: ['charcoal'] }], treats: [] };
  const B = { units: [unit(11, 'crab', 3, 3, 3)], treats: [] };
  const burns = fight(A, B, 5).events.filter((e) => e.k === 'burn');
  assert.ok(burns.length >= 1, 'the crab caught fire');
  for (const e of burns) assert.deepStrictEqual([e.u, e.d], [11, 3]);
  for (let i = 1; i < burns.length; i++) assert.ok(burns[i].t - burns[i - 1].t >= 2.9, 'a burning critter is not set alight again');
  const calm = fight({ units: [unit(1, 'chick', 1, 3, 3)], treats: [] }, B, 5).events;
  assert.ok(!calm.some((e) => e.k === 'burn'), 'no charcoal, no burn');
});

// ---------------------------------------------------------------------------
// How they look: the critters are built in code (public/js/critters/), so the designs and their animation can be
// checked here in Node, without a browser.
// ---------------------------------------------------------------------------
const loadClient = (file) => import(require('url').pathToFileURL(path.join(ROOT, 'public/js/critters', file)).href);

test('every critter has three built designs, and each evolution is a new, bigger body', async () => {
  const { DESIGNS } = await loadClient('designs.js');
  const { GAITS, ATTACKS } = await loadClient('creature.js');
  const THREE = await import('three');
  const looks = new Map();
  for (const c of D.CRITTERS) {
    assert.ok(DESIGNS[c.id], `${c.id} has a design`);
    const sizes = [1, 2, 3].map((stage) => {
      const rig = DESIGNS[c.id].build(stage);
      const who = `${c.id} (stage ${stage})`;
      for (const part of ['hips', 'squash', 'head']) assert.ok(rig.parts[part], `${who} has a ${part} to animate`);
      const meshes = rig.pieces; // (when it is done they are baked into a few skinned meshes: see Kit.skinUp)
      assert.ok(meshes >= 12, `${who} is built from ${meshes} pieces`);
      assert.ok(rig.height > 0.5 && rig.height < 8 && rig.radius > 0.3 && rig.radius < 4, `${who} is a sensible size`);
      assert.ok(GAITS.includes(rig.params.gait), `${who} walks in a way that exists: ${rig.params.gait}`);
      assert.ok(ATTACKS.includes(rig.params.attack), `${who} attacks in a way that exists: ${rig.params.attack}`);
      const d = new THREE.Box3().setFromObject(rig.root).getSize(new THREE.Vector3());
      const look = [meshes, Object.keys(rig.parts).length, d.x, d.y, d.z].map((n) => Number(n).toFixed(2)).join('|');
      assert.ok(!looks.has(look), `${who} looks just like ${looks.get(look)}`);
      looks.set(look, who);
      return d.x * d.y * d.z;
    });
    assert.ok(sizes[1] > sizes[0] && sizes[2] > sizes[1], `${c.id} grows with every evolution`);
  }
  assert.strictEqual(looks.size, 72);
});

// A phone pays for every mesh it draws, so a built critter is baked into a few skinned meshes (Kit.skinUp). This builds
// each one both ways, bends every joint the same way, and checks no piece of the baked one is anywhere else.
test('baking a critter into a few skinned meshes puts every piece exactly where the plain one has it', async () => {
  const { DESIGNS } = await loadClient('designs.js');
  const { SKIN } = await loadClient('kit.js');
  const THREE = await import('three');
  // every vertex of a rig, where it is in the world (a skinned one is turned by its bone, as the graphics card would)
  const cloud = (rig) => {
    rig.root.updateMatrixWorld(true);
    const out = [];
    rig.root.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position;
      let toWorld = () => o.matrixWorld;
      if (o.isSkinnedMesh) {
        const sk = o.skeleton;
        const per = sk.bones.map((b, i) => {
          const m = new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]);
          return new THREE.Matrix4().multiplyMatrices(o.matrixWorld, new THREE.Matrix4().multiplyMatrices(o.bindMatrixInverse, m.multiply(o.bindMatrix)));
        });
        const idx = o.geometry.attributes.skinIndex;
        toWorld = (i) => per[idx.getX(i)];
      }
      for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(toWorld(i)));
    });
    return out;
  };
  const cell = (p) => `${Math.floor(p.x / 0.02)},${Math.floor(p.y / 0.02)},${Math.floor(p.z / 0.02)}`;
  // how far the worst of every fifth vertex of a is from its nearest vertex in b
  const furthest = (a, b) => {
    const grid = new Map();
    for (const p of b) {
      const k = cell(p);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(p);
    }
    const nearest = (p) => {
      let best = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const near = grid.get(`${Math.floor(p.x / 0.02) + dx},${Math.floor(p.y / 0.02) + dy},${Math.floor(p.z / 0.02) + dz}`);
        if (!near) continue;
        for (const q of near) {
          best = Math.min(best, p.distanceTo(q));
          if (best < 1e-4) return best;
        }
      }
      return best;
    };
    let worst = 0;
    for (let i = 0; i < a.length; i += 5) worst = Math.max(worst, nearest(a[i]));
    return worst;
  };
  try {
    for (const [id, stage] of [['chick', 1], ['dog', 2], ['caterpillar', 2], ['polar', 3]]) {
      const rigs = [false, true].map((on) => {
        SKIN.on = on;
        const rig = DESIGNS[id].build(stage);
        // the same bend for the same joint in both (squashes included, so lighting and normals get tested elsewhere)
        Object.keys(rig.parts).sort().forEach((name, i) => {
          const o = rig.parts[name];
          o.rotation.x += 0.5 * Math.sin(i * 1.7);
          o.rotation.z += 0.4 * Math.cos(i * 2.3);
          o.scale.multiplyScalar(1 + 0.2 * Math.sin(i * 0.9));
          o.position.y += 0.05 * Math.sin(i);
        });
        return rig;
      });
      const [plain, baked] = rigs;
      assert.strictEqual(plain.skinned.length, 0, `${id}: the plain build has no skinned meshes`);
      assert.ok(baked.skinned.length >= 3 && baked.skeleton.bones.length >= 8, `${id}: baked into skinned meshes on a skeleton`);
      let meshes = [0, 0];
      plain.root.traverse((o) => o.isMesh && meshes[0]++);
      baked.root.traverse((o) => o.isMesh && meshes[1]++);
      assert.ok(meshes[1] * 2 < meshes[0], `${id}: ${meshes[0]} meshes became ${meshes[1]}`);
      const a = cloud(plain);
      const b = cloud(baked);
      assert.strictEqual(a.length, b.length, `${id}: the same number of vertices`);
      const gap = Math.max(furthest(a, b), furthest(b, a));
      assert.ok(gap < 0.003, `${id}: a baked piece is ${gap.toFixed(4)} away from where it should be`);
    }
  } finally {
    SKIN.on = true;
  }
});

test('the animation keeps every critter in one piece: walking, attacking, powers, hits, dancing and slumping', async () => {
  const { Creature, TIMING } = await loadClient('creature.js');
  const THREE = await import('three');
  for (const c of D.CRITTERS) {
    for (const stage of [1, 2, 3]) {
      const cr = new Creature(c.id, stage);
      const fired = [];
      cr.onFire = (kind) => fired.push(kind);
      const run = (secs) => {
        for (let i = 0; i < Math.round(secs / 0.02); i++) {
          cr.update(0.02);
          for (const o of cr.rest) {
            const all = [o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z, o.scale.x, o.scale.y, o.scale.z];
            assert.ok(all.every(Number.isFinite), `${c.id} ${stage}: ${o.name || 'a part'} went wrong`);
            assert.ok(o.scale.x > 0 && o.scale.y > 0 && o.scale.z > 0, `${c.id} ${stage}: ${o.name || 'a part'} vanished`);
          }
        }
      };
      run(1);
      cr.startMove(0.5);
      run(0.7);
      cr.stopMove();
      run(0.3);
      cr.attack(undefined, { ranged: false });
      run(TIMING.attack.dur + 0.2);
      cr.attack(undefined, { ranged: true });
      run(TIMING.attack.dur + 0.2);
      cr.cast();
      run(TIMING.cast.dur + 0.2);
      cr.hit(1, 0);
      run(0.5);
      cr.setStun(0.5);
      run(0.7);
      cr.setMood('happy');
      run(1.5);
      cr.setMood('sad');
      run(1.5);
      cr.setMood('');
      cr.pop();
      run(0.7);
      cr.taunt();
      run(1.2);
      assert.deepStrictEqual(fired, ['attack', 'attack', 'cast'], `${c.id} ${stage}: each move lets go exactly once`);
      assert.ok(cr.muzzle(new THREE.Vector3()).toArray().every(Number.isFinite), `${c.id}: a muzzle to fire from`);
      cr.dispose();
    }
  }
});

test('the Critterdex is on the home screen and every critter is in it', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/critters.html'), 'utf8');
  assert.match(html, /id="screen-dex"/);
  const main = fs.readFileSync(path.join(ROOT, 'public/js/critters/main.js'), 'utf8');
  assert.match(main, /dexbtn/);
  assert.match(main, /initDex\(/);
  const dex = fs.readFileSync(path.join(ROOT, 'public/js/critters/dex.js'), 'utf8');
  for (const move of ['attack', 'power', 'walk', 'win', 'hit', 'evolve']) assert.ok(dex.includes(`data-do="${move}"`), move);
  assert.ok(dex.includes('D.critters'), 'it lists every critter in the data');
});

// a match with two people, in the shop, with money to spend
function shopGame(seed = 3) {
  const g = new CrittersGame('TEST', { random: seeded(seed) });
  const a = g.addPlayer('A');
  const b = g.addPlayer('B');
  g.start(a.id, 0);
  g.pickTrainer(a.id, a.trainerOffer[0]);
  g.pickTrainer(b.id, b.trainerOffer[0]);
  g.tick(100);
  assert.strictEqual(g.phase, 'shop');
  a.gold = 100;
  return { g, a, b };
}

test('three of a kind evolve into a ⭐⭐, and three ⭐⭐ into a ⭐⭐⭐ (on the field if one was there)', () => {
  const { g, a } = shopGame();
  const buy = (id) => {
    a.shop[0] = id;
    g.act(a.id, { type: 'buy', slot: 0 });
  };
  buy('chick');
  g.act(a.id, { type: 'move', from: { bench: 0 }, to: { c: 3, r: 2 } });
  buy('chick');
  buy('chick');
  const all = () => [...a.board, ...a.bench.filter(Boolean)];
  assert.strictEqual(all().length, 1);
  assert.strictEqual(a.board[0].star, 2, 'merged into the one on the field');
  for (let i = 0; i < 6; i++) buy('chick');
  assert.strictEqual(all().length, 1);
  assert.strictEqual(all()[0].star, 3);
  assert.strictEqual(a.bestStar, 3);
  assert.strictEqual(a.evolutions, 4);
});

test('the shared pool: buying takes a copy out, selling puts every copy back; levels limit the field', () => {
  const { g, a } = shopGame();
  const before = g.pool.bee;
  a.shop[0] = 'bee';
  g.act(a.id, { type: 'buy', slot: 0 });
  assert.strictEqual(g.pool.bee, before - 1);
  const gold = a.gold;
  g.act(a.id, { type: 'sell', from: { bench: 0 } });
  assert.strictEqual(g.pool.bee, before);
  assert.strictEqual(a.gold, gold + 1);
  // level 1: one critter on the field
  a.shop[0] = 'crab';
  a.shop[1] = 'fish';
  g.act(a.id, { type: 'buy', slot: 0 });
  g.act(a.id, { type: 'buy', slot: 1 });
  g.act(a.id, { type: 'move', from: { bench: 0 }, to: { c: 3, r: 0 } });
  assert.throws(() => g.act(a.id, { type: 'move', from: { bench: 1 }, to: { c: 2, r: 0 } }), /Only 1/);
  g.act(a.id, { type: 'xp' });
  assert.ok(a.level >= 2);
  g.act(a.id, { type: 'move', from: { bench: 1 }, to: { c: 2, r: 0 } });
  assert.strictEqual(a.board.length, 2);
});

test('items: equip from the bag (two each), they come back when sold, an evolution keeps two, and they work in a fight', () => {
  const { g, a } = shopGame();
  a.items = ['berry', 'apple', 'scarf'];
  a.shop[0] = 'crab';
  g.act(a.id, { type: 'buy', slot: 0 });
  g.act(a.id, { type: 'equip', item: 0, to: { bench: 0 } });
  g.act(a.id, { type: 'equip', item: 0, to: { bench: 0 } });
  assert.deepStrictEqual(a.bench[0].items, ['berry', 'apple']);
  assert.throws(() => g.act(a.id, { type: 'equip', item: 0, to: { bench: 0 } }), /2 items/);
  g.act(a.id, { type: 'sell', from: { bench: 0 } });
  assert.deepStrictEqual(a.items.sort(), ['apple', 'berry', 'scarf']);
  // three crabs with items: the evolved one keeps two, the rest go back in the bag
  a.items = ['berry', 'apple', 'scarf'];
  for (let i = 0; i < 3; i++) {
    a.shop[0] = 'crab';
    g.act(a.id, { type: 'buy', slot: 0 });
    const at = a.bench.findIndex((u) => u && u.star === 1 && !u.items.length);
    if (a.items.length && at >= 0) g.act(a.id, { type: 'equip', item: 0, to: { bench: at } });
  }
  const crab = [...a.board, ...a.bench.filter(Boolean)].find((u) => u.id === 'crab');
  assert.strictEqual(crab.star, 2);
  assert.strictEqual(crab.items.length, 2);
  assert.ok(a.items.length >= 1);
  // a berry makes a critter hit harder
  const plain = fight({ units: [unit(1, 'cat', 1, 3, 0)] }, { units: [unit(11, 'koala', 2, 3, 0)] }, 1);
  const fed = fight({ units: [{ ...unit(1, 'cat', 1, 3, 0), items: ['berry', 'berry'] }] }, { units: [unit(11, 'koala', 2, 3, 0)] }, 1);
  const hit = (f) => f.events.find((e) => e.k === 'at' && e.u === 1).d;
  assert.ok(hit(fed) > hit(plain) * 1.4);
});

test('wild rounds always drop an item', () => {
  const { g, a, b } = shopGame(5);
  a.items = [];
  b.items = [];
  g.startFights(1000);
  g.finishFights(2000);
  assert.strictEqual(a.items.length + b.items.length >= 2, true);
});

test('a whole match of eight robots: rounds, fights, treats, knockouts and a winner', () => {
  const g = new CrittersGame('TEST', { random: seeded(9) });
  const events = [];
  g.onEvent = (e, d, to) => events.push([e, d, to]);
  for (let i = 0; i < 8; i++) g.addBot(null);
  let now = 0;
  g.start(null, now);
  while (g.phase !== 'ended' && now < 4 * 3600e3) {
    now += 250;
    g.tick(now);
  }
  assert.strictEqual(g.phase, 'ended');
  assert.ok(g.round >= 10, `went ${g.round} rounds`);
  assert.strictEqual(g.results.length, 8);
  assert.deepStrictEqual(g.results.map((r) => r.place), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.ok(events.some(([e]) => e === 'fight'));
  assert.ok(events.some(([e]) => e === 'evolve'));
  assert.ok(g.players.some((p) => p.treats.length), 'treats were picked');
  // every copy is accounted for: the pool plus what the survivors hold
  for (const c of D.CRITTERS) {
    let held = 0;
    for (const p of g.players.filter((x) => x.alive)) for (const u of [...p.board, ...p.bench.filter(Boolean)]) if (u.id === c.id) held += Math.pow(3, u.star - 1);
    assert.strictEqual(g.pool[c.id] + held, D.POOL[c.tier], c.id);
  }
});

// ---------------------------------------------------------------------------
// Live, over the socket
// ---------------------------------------------------------------------------
process.env.PORT = '0';
process.env.NMS_DATA_DIR = fs.mkdtempSync(path.join(require('os').tmpdir(), 'scr-test-'));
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

test('the page, the data, and a live practice match: pick a trainer, buy a critter', async () => {
  const port = await listen();
  assert.strictEqual((await get(port, '/critters')).status, 200);
  const data = JSON.parse((await get(port, '/critters-data.json')).body);
  assert.strictEqual(data.critters.length, 24);
  assert.strictEqual(data.critters[0].stats.length, 3);
  const sock = io(`http://localhost:${port}/critters`, { transports: ['websocket'], forceNew: true });
  try {
    let st = null;
    sock.on('state', (s) => (st = s));
    const emit = (e, d) => new Promise((resolve) => sock.emit(e, d, resolve));
    const until = async (fn, ms = 8000) => {
      const end = Date.now() + ms;
      while (!fn()) {
        if (Date.now() > end) throw new Error('timed out');
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    assert.ok((await emit('create', { name: 'Ash-not', practice: true, bots: 3 })).ok);
    await until(() => st && st.phase === 'pick');
    assert.strictEqual(st.players.length, 4);
    const trainer = st.you.trainerOffer[1];
    assert.ok((await emit('trainer', { id: trainer })).ok);
    await until(() => st.phase === 'shop', 20000);
    assert.strictEqual(st.you.gold, trainer === 'comet' ? 4 : 3, 'round 1 pays 3 (Captain Comet adds 1)');
    const slot = st.you.shop.findIndex(Boolean);
    assert.ok((await emit('act', { type: 'buy', slot })).ok);
    await until(() => st.you.bench.some(Boolean));
    assert.strictEqual(JSON.parse((await get(port, `/api/code?code=${st.code}`)).body).game, 'critters');
    const bad = await emit('act', { type: 'buy', slot: 9 });
    assert.strictEqual(bad.ok, false);
  } finally {
    sock.close();
  }
});

test('the arcade page lists Star Critters, counts its matches and takes you back to your seat', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.match(html, /href="\/critters"/);
  assert.match(html, /data-live="critters"/);
  const hub = fs.readFileSync(path.join(ROOT, 'public/js/hub.js'), 'utf8');
  assert.match(hub, /stats\.critters/);
  const net = fs.readFileSync(path.join(ROOT, 'public/js/critters/net.js'), 'utf8');
  const key = /SEAT_KEY = '([\w-]+)'/.exec(net)[1];
  assert.ok(hub.includes(`'${key}'`));
  // the meadow is KayKit's (CC0) and its licence sits beside it; the critters themselves are built in code
  assert.ok(fs.existsSync(path.join(ROOT, 'public/assets/critters/hex/LICENSE-KayKit.txt')));
  assert.deepStrictEqual(fs.readdirSync(path.join(ROOT, 'public/assets/critters')), ['hex'], 'no model files left over');
});

test.after(() => server.close());
