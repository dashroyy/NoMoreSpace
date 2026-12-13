// Round 10: dawn info notes draw as icon tiles. The server copies a whitelist of display fields onto each note
// (`info`), never whether it was true; a false note carries the same fields as a true one; a Captain's night (or
// any edited night) stays words-only for EVERY note. Plus the shared pieces: el() custom properties, tokens.js,
// demonGlyph and the pure note table in glyphs.js. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Game, ROOM_NAMES } = require('../server/engine');
const { ROLES } = require('../server/roles');
const { SCRIPTS } = require('../server/scripts');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const glyphs = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'ui', 'glyphs.js')).href);

function seeded(seed = 1) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setup(deal, { seed = 1, drunkAs, mode = 'autopilot', script = 'classic' } = {}) {
  const g = new Game('TEST', { mode, random: seeded(seed) });
  g.script = script;
  let captain = null;
  if (mode === 'captain') captain = g.addCaptain('Cap');
  const p = deal.map((_, i) => g.addPlayer(`P${i}`));
  g.start(captain ? captain.id : p[0].id, 0, { deal, drunkAs });
  const role = (r) => g.players.find((x) => x.role === r);
  return { g, p, role, captain };
}

// Resolve the night (anyone not told what to do is filled in at random), answer a Black Box, and keep the draft.
function resolve(g, choices = {}, now = 1000) {
  for (const [pid, targets] of Object.entries(choices)) g.submitChoice(pid, targets, now);
  g.resolveNight(now);
  if (g.blackbox && !g.blackbox.target) g.submitChoice(g.blackbox.id, [g.players.find((o) => o.id !== g.blackbox.id).id], now);
  return g.draft;
}

// Dawn: returns, per message, the note it became.
function dawn(g, now = 2000) {
  const before = new Map(g.players.map((p) => [p.id, p.notes.length]));
  const msgs = g.draft.messages.slice();
  g.applyDraft(now);
  const fresh = new Map(g.players.map((p) => [p.id, p.notes.slice(before.get(p.id))]));
  return msgs.map((m) => ({ m, note: fresh.get(m.to).find((n) => n.text === m.text && n.kind === m.role) }));
}

// From dawn to the next night: everybody walks into a couple of rooms (for the Pathfinder), maybe an airlocking.
function nextNight(g, { airlock = null, now = 3000 } = {}) {
  g.beginRoam(now);
  const rooms = Object.keys(ROOM_NAMES);
  g.players.forEach((p, i) => {
    if (!p.alive) return;
    g.recordVisit(p.id, rooms[(i * 3) % rooms.length], now);
    g.recordVisit(p.id, rooms[(i * 5 + 1) % rooms.length], now);
  });
  g.beginMeeting(now);
  g.beginNominations(now);
  if (airlock) g.block = { id: airlock, votes: 9 };
  g.beginDusk(now);
  if (g.phase === 'lastwords') g.finishLastWords(now);
  if (g.winner) return false;
  if (g.phase !== 'night') g.beginNight(now + 1);
  return g.phase === 'night';
}

// The shapes each kind of note may have (oneOfTwo can honestly say "zero"; a false Archivist can too).
const SHAPES = {
  comms: ['learned,players', 'zero'], archivist: ['learned,players', 'zero'], security: ['learned,players', 'zero'],
  mentor: ['learned,players'], coroner: ['learned,players'], blackbox: ['learned,players'],
  scanner: ['players,value'], quartermaster: ['players,value'], seer: ['players,value'], tracer: ['players,value'],
  stagehand: ['players,value'], cupbearer: ['players,value'], engineer: ['players,value'], sniffer: ['players,value'],
  navigator: ['value'], diagnostics: ['value'], tickettaker: ['value'], barker: ['value'], sensor: ['value'],
  palmreader: ['players,shown'], pathfinder: ['players,rooms'], conspiracy: ['players,tip'],
  pickpocket: ['players'], pathologist: ['players'],
};
const VALUE_TYPE = {
  scanner: 'boolean', quartermaster: 'boolean', seer: 'boolean', tickettaker: 'boolean', barker: 'boolean', sensor: 'boolean',
  tracer: 'number', stagehand: 'number', cupbearer: 'number', engineer: 'number', sniffer: 'number', navigator: 'number', diagnostics: 'number',
};
const FIXED_LEN = { scanner: 2, quartermaster: 2, tracer: 2, stagehand: 2, palmreader: 1, pathfinder: 1, seer: 1, coroner: 1, blackbox: 1, mentor: 1, conspiracy: 1, pathologist: 2 };
const shape = (info) => Object.keys(info).sort().join(',');

// Deals that between them wake every kind of info role, with a Hacker (glitches) and a Space Drunk (lies).
const DEALS = [
  ['classic', ['parasite', 'hacker', 'mimic', 'framer', 'comms', 'archivist', 'security', 'navigator', 'engineer', 'scanner', 'quartermaster', 'diagnostics', 'mentor', 'conspiracy', 'drunk'], 'coroner'],
  ['classic', ['parasite', 'hacker', 'framer', 'jammer', 'comms', 'engineer', 'scanner', 'coroner', 'blackbox', 'quartermaster', 'diagnostics', 'pathfinder', 'medic', 'drunk'], 'archivist'],
  ['carnival', ['parasite', 'hacker', 'pickpocket', 'hexer', 'engineer', 'scanner', 'coroner', 'tickettaker', 'stagehand', 'barker', 'pathfinder', 'blackbox', 'medic', 'drunk'], 'palmreader'],
  ['carnival', ['parasite', 'hacker', 'palmreader', 'stagehand', 'engineer', 'scanner', 'barker'], null],
  ['outbreak', ['carrier', 'hacker', 'pickpocket', 'quack', 'engineer', 'scanner', 'comms', 'security', 'sensor', 'sniffer', 'quartermaster', 'pathologist', 'vaccinator', 'drunk'], 'tracer'],
  ['outbreak', ['carrier', 'hacker', 'tracer', 'sniffer', 'engineer', 'comms', 'scanner'], null],
  ['traitors', ['headtraitor', 'hacker', 'framer', 'mole', 'comms', 'archivist', 'security', 'navigator', 'engineer', 'seer', 'quartermaster', 'pathfinder', 'coroner', 'drunk'], 'cupbearer'],
  ['traitors', ['headtraitor', 'hacker', 'cupbearer', 'seer', 'engineer', 'comms', 'archivist'], null],
];

// Up to three nights of a deal; every (message, note) pair.
function sweep(script, deal, drunkAs, seed) {
  const { g } = setup(deal, { seed, drunkAs, script });
  const pairs = [];
  for (let night = 0; night < 3; night++) {
    resolve(g, {}, 1000 + night * 10000);
    pairs.push(...dawn(g, 2000 + night * 10000).map((x) => ({ ...x, g })));
    const target = g.players.find((p) => p.alive && ['coroner', 'blackbox'].every((r) => p.role !== r) && !['saboteur', 'parasite'].includes(ROLES[p.role].type));
    if (!nextNight(g, { airlock: target?.id, now: 3000 + night * 10000 })) break;
  }
  return { g, pairs };
}

test('info reaches the notes: the Scanner gets its two players and the answer, the Comms Officer its pair and role', () => {
  const { g, role } = setup(['parasite', 'hacker', 'comms', 'engineer', 'scanner']);
  const [a, b] = [role('comms').id, role('engineer').id];
  resolve(g, { [role('hacker').id]: [role('hacker').id], [role('scanner').id]: [a, b] });
  dawn(g);
  const scan = g.viewFor(role('scanner').id).you.notes.at(-1);
  assert.strictEqual(scan.kind, 'scanner');
  assert.deepStrictEqual(Object.keys(scan.info).sort(), ['players', 'value']);
  assert.deepStrictEqual(scan.info.players, [a, b]);
  assert.strictEqual(typeof scan.info.value, 'boolean');
  const comms = g.viewFor(role('comms').id).you.notes.find((n) => n.kind === 'comms');
  assert.ok(comms.info.zero === true || (comms.info.players.length === 2 && ROLES[comms.info.learned]), 'a pair and a real role, or zero');
});

test('no note ever carries `truthful`, `to` or a stray text field, on any script, over 15 seeds', () => {
  let lies = 0;
  let drawn = 0;
  for (const [script, deal, drunkAs] of DEALS) {
    for (let seed = 1; seed <= 15; seed++) {
      const { g, pairs } = sweep(script, deal, drunkAs, seed);
      for (const p of g.players) {
        const json = JSON.stringify(g.viewFor(p.id).you.notes);
        assert.ok(!json.includes('truthful'), `${script} seed ${seed}: ${p.role}'s notes`);
      }
      for (const { m, note } of pairs) {
        assert.ok(note, `${script} seed ${seed}: the ${m.role} message became a note`);
        if (m.truthful === false) lies++;
        if (!note.info) continue;
        drawn++;
        for (const k of Object.keys(note.info)) assert.ok(['players', 'learned', 'shown', 'value', 'rooms', 'zero', 'tip'].includes(k), k);
      }
    }
  }
  assert.ok(lies > 30, `the sweep exercised false info (${lies} lies)`);
  assert.ok(drawn > 200, `and plenty of drawn notes (${drawn})`);
});

test('false info has exactly the same fields and types as true info, for every kind', () => {
  const seen = {}; // kind -> { true: Set(shape), false: Set(shape), lenT, lenF }
  for (const [script, deal, drunkAs] of DEALS) {
    for (let seed = 1; seed <= 15; seed++) {
      for (const { m, note } of sweep(script, deal, drunkAs, seed).pairs) {
        if (!SHAPES[m.role]) continue; // (no drawing: hazmat, acrobat, actor...)
        assert.ok(note.info, `${m.role} note has info`);
        const s = shape(note.info);
        assert.ok(SHAPES[m.role].includes(s), `${script} seed ${seed}: ${m.role} shape ${s}`);
        if (VALUE_TYPE[m.role]) assert.strictEqual(typeof note.info.value, VALUE_TYPE[m.role], `${m.role} value type`);
        if (FIXED_LEN[m.role]) assert.strictEqual(note.info.players.length, FIXED_LEN[m.role], `${m.role} players`);
        if (note.info.learned) assert.ok(ROLES[note.info.learned], 'the learned role resolves');
        if (note.info.shown) assert.ok(note.info.shown.length === 2 && note.info.shown.every((r) => ROLES[r]));
        if (note.info.rooms) assert.ok(note.info.rooms.every((r) => ROOM_NAMES[r]));
        const k = (seen[m.role] ||= { true: new Set(), false: new Set() });
        k[m.truthful !== false].add(s);
      }
    }
  }
  // Wherever both a true and a false note of a kind turned up, false never used a shape true could not have.
  for (const [kind, k] of Object.entries(seen)) {
    for (const s of k.false) assert.ok(SHAPES[kind].includes(s), `${kind}: false shape ${s}`);
  }
  for (const kind of ['scanner', 'engineer', 'comms', 'pathfinder', 'tracer', 'palmreader', 'navigator', 'cupbearer']) assert.ok(seen[kind]?.false.size, `${kind} lied at least once in the sweep`);
});

test('glitched vs clean (and Space Drunk vs real): the same keys, value type and number of players', () => {
  const deal = ['parasite', 'hacker', 'engineer', 'scanner', 'comms', 'quartermaster', 'navigator'];
  for (let seed = 1; seed <= 15; seed++) {
    for (const victim of ['engineer', 'scanner', 'comms', 'quartermaster', 'navigator']) {
      const runs = [true, false].map((glitch) => {
        const { g, role } = setup(deal, { seed });
        const hacker = role('hacker').id;
        resolve(g, {
          [hacker]: [glitch ? role(victim).id : hacker],
          [role('scanner').id]: [role('navigator').id, role('comms').id],
          [role('quartermaster').id]: [role('navigator').id, role('parasite').id],
        });
        const pair = dawn(g).find((x) => x.m.role === victim);
        return { truthful: pair.m.truthful, info: pair.note.info };
      });
      assert.strictEqual(runs[0].truthful, false, `${victim} glitched lies`);
      assert.strictEqual(runs[1].truthful, true, `${victim} clean tells the truth`);
      for (const r of runs) assert.ok(SHAPES[victim].includes(shape(r.info)), `${victim}: ${shape(r.info)}`);
      if (victim !== 'comms') assert.strictEqual(shape(runs[0].info), shape(runs[1].info), `${victim} seed ${seed}`);
      assert.strictEqual(typeof runs[0].info.value, typeof runs[1].info.value);
      assert.strictEqual(runs[0].info.players?.length, runs[1].info.players?.length, `${victim} seed ${seed} players`);
    }
    // a Space Drunk who believes they are the Scanner vs the real Scanner
    const drunk = setup(['parasite', 'hacker', 'drunk', 'engineer', 'comms', 'medic', 'marine', 'gunner'], { seed, drunkAs: 'scanner' });
    const real = setup(['parasite', 'hacker', 'scanner', 'engineer', 'comms', 'medic', 'marine', 'stowaway'], { seed });
    const notes = [drunk, real].map(({ g, p }) => {
      resolve(g, { [p[1].id]: [p[1].id], [p[2].id]: [p[3].id, p[4].id] });
      const pair = dawn(g).find((x) => x.m.to === p[2].id && x.m.role === 'scanner');
      return { ...pair, names: pair.note.info.players.map((id) => g.get(id).name) };
    });
    assert.strictEqual(notes[0].m.truthful, false);
    assert.strictEqual(notes[0].note.kind, notes[1].note.kind);
    assert.strictEqual(shape(notes[0].note.info), shape(notes[1].note.info));
    assert.strictEqual(typeof notes[0].note.info.value, typeof notes[1].note.info.value);
    assert.deepStrictEqual(notes[0].names, notes[1].names, 'the same two seats');
  }
});

test('a Captain game is words only: no note has pictures', () => {
  const { g, captain, role } = setup(['parasite', 'hacker', 'comms', 'engineer', 'scanner'], { mode: 'captain' });
  g.submitChoice(role('hacker').id, [role('comms').id], 100);
  g.submitChoice(role('scanner').id, [role('comms').id, role('engineer').id], 100);
  assert.ok(g.draft);
  assert.strictEqual(g.draft.pictures, false);
  g.advance(captain.id, 200);
  assert.strictEqual(g.phase, 'dawn');
  const notes = g.players.flatMap((p) => p.notes);
  assert.ok(notes.some((n) => n.kind === 'scanner') && notes.some((n) => n.kind === 'comms'));
  assert.ok(notes.every((n) => !n.info));
});

test('a Captain who edits a line and then hands over: that WHOLE night is words only', () => {
  const { g, captain, role } = setup(['parasite', 'hacker', 'comms', 'engineer', 'scanner'], { mode: 'captain' });
  g.submitChoice(role('hacker').id, [role('comms').id], 100);
  g.submitChoice(role('scanner').id, [role('comms').id, role('engineer').id], 100);
  g.editDraft(captain.id, { messageIndex: g.draft.messages.findIndex((m) => m.role === 'comms'), text: 'One of P0 or P4 is the Medic.' });
  g.handToAutopilot(captain.id);
  assert.strictEqual(g.mode, 'autopilot');
  const pairs = dawn(g);
  assert.ok(pairs.length >= 3);
  assert.ok(pairs.every(({ note }) => !note.info), 'not just the edited line: every line');
});

test('autopilot + an edited line: no pictures that night, pictures again the next', () => {
  const { g, p, role } = setup(['parasite', 'hacker', 'comms', 'engineer', 'scanner']);
  resolve(g, { [role('hacker').id]: [role('hacker').id], [role('scanner').id]: [role('comms').id, role('engineer').id] });
  assert.strictEqual(g.draft.pictures, true);
  g.editDraft(p[0].id, { messageIndex: 0, text: 'x' });
  assert.strictEqual(g.draft.pictures, false);
  assert.ok(dawn(g).every(({ note }) => !note.info));
  assert.ok(nextNight(g));
  resolve(g, { [role('parasite').id]: [role('engineer').id], [role('hacker').id]: [role('hacker').id], [role('scanner').id]: [role('comms').id, role('hacker').id] }, 5000);
  const pairs = dawn(g, 6000);
  assert.ok(pairs.find((x) => x.m.role === 'scanner').note.info, 'the next night draws again');
});

test('Pathfinder: the rooms come in ship order, true or false', () => {
  const order = Object.keys(ROOM_NAMES);
  let lies = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { g, role } = setup(['parasite', 'hacker', 'pathfinder', 'comms', 'engineer', 'scanner', 'coroner'], { seed });
    resolve(g, { [role('hacker').id]: [role('hacker').id] });
    dawn(g);
    nextNight(g);
    const glitch = seed % 2 === 0;
    resolve(g, { [role('hacker').id]: [glitch ? role('pathfinder').id : role('hacker').id], [role('pathfinder').id]: [role('comms').id] }, 5000);
    const pair = dawn(g, 6000).find((x) => x.m.role === 'pathfinder');
    if (!pair) continue; // (the Pathfinder died tonight)
    if (pair.m.truthful === false) lies++;
    const rooms = pair.note.info.rooms;
    assert.deepStrictEqual(rooms, [...rooms].sort((a, b) => order.indexOf(a) - order.indexOf(b)), `seed ${seed}`);
    for (const r of rooms) assert.ok(pair.note.text.includes(ROOM_NAMES[r]), 'the text names the same rooms');
  }
  assert.ok(lies >= 5, 'false answers were checked too');
});

test("the Method Actor's made-up team note lists players in seat order, like the real Parasite's", () => {
  const deal = ['parasite', 'hexer', 'jammer', 'liontamer', 'acrobat', 'palmreader', 'tickettaker', 'stagehand', 'magician', 'barker', 'actor'];
  for (let seed = 1; seed <= 15; seed++) {
    const { g, role } = setup(deal, { seed, script: 'carnival' });
    const seatOf = (name) => g.players.findIndex((o) => o.name === name);
    for (const who of [role('actor'), role('parasite')]) {
      const n = who.notes.find((x) => x.text.startsWith('Your Saboteurs: '));
      assert.ok(n, `${who.role} gets a team note`);
      const names = n.text.slice('Your Saboteurs: '.length, -1).split(', ');
      assert.strictEqual(names.length, 2);
      const seats = names.map(seatOf);
      assert.deepStrictEqual(seats, [...seats].sort((a, b) => a - b), `seed ${seed} ${who.role}: ${names}`);
    }
  }
});

test('the new fields match the words: Engineer, Sniffer, Coroner, Mentor and Black Box', () => {
  // Engineer + Mentor + Black Box (classic)
  const { g, role } = setup(['parasite', 'hacker', 'engineer', 'mentor', 'blackbox', 'coroner', 'comms']);
  resolve(g, { [role('hacker').id]: [role('hacker').id] });
  let pairs = dawn(g);
  const eng = pairs.find((x) => x.m.role === 'engineer');
  assert.deepStrictEqual(eng.note.info.players, g.aliveNeighbours(role('engineer')).map((o) => o.id));
  for (const id of eng.note.info.players) assert.ok(eng.note.text.includes(g.get(id).name));
  assert.ok(eng.note.text.startsWith(`${eng.note.info.value} `));
  const mentor = pairs.find((x) => x.m.role === 'mentor');
  assert.ok(mentor.note.text.includes(g.get(mentor.note.info.players[0]).name));
  assert.ok(mentor.note.text.includes(ROLES[mentor.note.info.learned].name));
  // the Black Box dies tonight and reads someone
  assert.ok(nextNight(g, { airlock: role('comms').id }));
  g.submitChoice(role('hacker').id, [role('hacker').id], 5000);
  g.submitChoice(role('parasite').id, [role('blackbox').id], 5000);
  g.resolveNight(5000);
  assert.ok(g.blackbox, 'the Black Box wakes');
  g.submitChoice(role('blackbox').id, [role('engineer').id], 5100);
  pairs = dawn(g, 6000);
  const bb = pairs.find((x) => x.m.role === 'blackbox');
  assert.deepStrictEqual(bb.note.info.players, [role('engineer').id]);
  assert.ok(bb.note.text.includes(`the ${ROLES[bb.note.info.learned].name}.`));
  const cor = pairs.find((x) => x.m.role === 'coroner');
  assert.ok(cor, 'the Coroner reads the airlocked Comms Officer');
  assert.deepStrictEqual(cor.note.info.players, [role('comms').id]);
  assert.ok(cor.note.text.includes(`was the ${ROLES[cor.note.info.learned].name}.`));
  // Sniffer (outbreak)
  const o = setup(['carrier', 'hacker', 'sniffer', 'engineer', 'comms'], { script: 'outbreak' });
  resolve(o.g, { [o.role('hacker').id]: [o.role('hacker').id] });
  const sn = dawn(o.g).find((x) => x.m.role === 'sniffer');
  assert.ok(sn, 'the Sniffer sniffs');
  assert.deepStrictEqual(sn.note.info.players, o.g.aliveNeighbours(o.role('sniffer')).map((x) => x.id));
  for (const id of sn.note.info.players) assert.ok(sn.note.text.includes(o.g.get(id).name));
});

// ---------------------------------------------------------------------------
// The pure note table (glyphs.js noteParts), as the client draws it
// ---------------------------------------------------------------------------

const PLAYERS = { a: { id: 'a', name: 'Ann' }, b: { id: 'b', name: 'Bo' }, c: { id: 'c', name: 'Cy' } };
const L = { player: (id) => PLAYERS[id] || null, role: (id) => ROLES[id]?.icon, room: (id) => ({ galley: '🍜', reactor: '☢️' })[id], demon: '🦑' };

test('noteParts: every drawn kind turns its info into chips and a big answer', async () => {
  const { noteParts, DRAWN_KINDS } = await glyphs();
  const info = {
    comms: { players: ['a', 'b'], learned: 'medic' }, archivist: { zero: true }, security: { players: ['a', 'b'], learned: 'hacker' },
    mentor: { players: ['a'], learned: 'engineer' }, coroner: { players: ['c'], learned: 'parasite' }, blackbox: { players: ['b'], learned: 'comms' },
    palmreader: { players: ['a'], shown: ['medic', 'hacker'] }, scanner: { players: ['a', 'b'], value: true }, quartermaster: { players: ['a', 'b'], value: false },
    seer: { players: ['c'], value: true }, tracer: { players: ['a', 'b'], value: 1 }, sniffer: { players: ['a', 'b'], value: 0 },
    stagehand: { players: ['a', 'b'], value: 2 }, cupbearer: { players: ['a', 'b', 'c'], value: 1 }, engineer: { players: ['a', 'c'], value: 0 },
    navigator: { value: 1 }, diagnostics: { value: 3 }, tickettaker: { value: false }, barker: { value: true }, sensor: { value: false },
    pathfinder: { players: ['a'], rooms: ['galley', 'reactor'] }, conspiracy: { players: ['b'], tip: true }, pathologist: { players: ['a', 'c'] }, pickpocket: { players: ['b'] },
  };
  assert.deepStrictEqual(Object.keys(info).sort(), [...DRAWN_KINDS].sort(), 'the test covers every drawn kind');
  for (const [kind, i] of Object.entries(info)) {
    const parts = noteParts({ kind, info: i, text: 'x' }, L);
    assert.ok(parts, kind);
    assert.deepStrictEqual(parts.players, i.players && kind !== 'archivist' ? i.players : [], kind);
    assert.ok(parts.result.length && parts.result.every((g) => typeof g === 'string' && g && !g.includes('undefined')), kind);
  }
  assert.deepStrictEqual(noteParts({ kind: 'scanner', info: info.scanner }, L).result, ['🦑', '✅']);
  assert.deepStrictEqual(noteParts({ kind: 'comms', info: info.comms }, L).result, [ROLES.medic.icon]);
  assert.deepStrictEqual(noteParts({ kind: 'pathfinder', info: { players: ['a'], rooms: [] } }, L).result, ['🚫']);
  assert.strictEqual(noteParts({ kind: 'pickpocket', info: info.pickpocket }, L).keepText, true);
});

test('noteParts falls back to words only for no info, an unknown kind or a player/role that does not resolve', async () => {
  const { noteParts } = await glyphs();
  assert.strictEqual(noteParts({ kind: 'scanner', text: 'x' }, L), null, 'no info (a Captain night)');
  assert.strictEqual(noteParts({ kind: 'hazmat', info: { value: true } }, L), null, 'a kind that is not drawn');
  assert.strictEqual(noteParts({ kind: 'toString', info: { value: true } }, L), null, 'not fooled by prototype names');
  assert.strictEqual(noteParts({ kind: 'scanner', info: { players: ['a', 'zz'], value: true } }, L), null, 'a player who left');
  assert.strictEqual(noteParts({ kind: 'comms', info: { players: ['a', 'b'], learned: 'nobody' } }, L), null, 'a role that does not resolve');
  assert.strictEqual(noteParts({ kind: 'tracer', info: { players: ['a', 'b'], value: 'two' } }, L), null, 'a value of the wrong type');
  assert.strictEqual(noteParts({ kind: 'palmreader', info: { players: ['a'], shown: ['medic'] } }, L), null);
  // a true and a false note with the same fields draw the same way: only the answer glyph changes
  const t = noteParts({ kind: 'scanner', info: { players: ['a', 'b'], value: true } }, L);
  const f = noteParts({ kind: 'scanner', info: { players: ['a', 'b'], value: false } }, L);
  assert.deepStrictEqual(Object.keys(t), Object.keys(f));
  assert.deepStrictEqual([t.players, t.sep, t.result.length, t.keepText], [f.players, f.sep, f.result.length, f.keepText]);
});

test('noteKindIcon / noteNight: the role icon or a fallback, and 🌙N or ⭐', async () => {
  const { noteKindIcon, noteNight, EVIL } = await glyphs();
  assert.strictEqual(noteKindIcon('scanner', '🔍'), '🔍');
  assert.strictEqual(noteKindIcon('evil', undefined), EVIL);
  assert.strictEqual(noteKindIcon('whatever', undefined), '📜');
  assert.strictEqual(noteNight({ night: 2 }), '🌙2');
  assert.strictEqual(noteNight({ night: 0 }), '⭐');
});

test('the client never looks at truth: infotile.js and glyphs.js have no `truthful`', () => {
  for (const f of ['public/js/ui/infotile.js', 'public/js/ui/glyphs.js', 'public/js/ui/tokens.js', 'public/js/ui/lastchance.js']) assert.ok(!/truthful/.test(read(f)), f);
  // and the server copies a whitelist, not the message
  const engine = read('server/engine.js');
  assert.ok(engine.includes("const NOTE_INFO_KEYS = ['players', 'learned', 'shown', 'value', 'rooms', 'zero', 'tip'];"));
  assert.ok(engine.includes('const info = d.pictures ? noteInfo(m) : null;'));
});

test('the dawn toast is the picture tile, styled in report.css', () => {
  const main = read('public/js/main.js');
  const tile = read('public/js/ui/infotile.js');
  const css = read('public/css/report.css');
  assert.ok(main.includes("import { infoTile } from './ui/infotile.js';"));
  assert.ok(main.includes('toast(infoTile(n, { inToast: true })'));
  assert.ok(!main.includes('toast(`📜 ${n.text}`'), 'no sentence toast');
  assert.ok(tile.includes('export function infoTile('));
  assert.ok(tile.includes('title: n.text'), 'the sentence is the tooltip');
  assert.ok(tile.includes('demonGlyph()') && tile.includes('playerToken(') && tile.includes('ROOM_ICONS'));
  assert.ok(css.includes('/* ---------- info notes as icon tiles'));
  for (const c of ['.info-tile', '.it-res', '.it-who', '.info-tile.text-only .it-text', '@keyframes it-stamp']) assert.ok(css.includes(c), c);
  assert.ok(/prefers-reduced-motion[^\n]*\.it-who/.test(css), 'no pop for reduced motion');
  // pop and stamp only in a toast or a fresh note, never on every re-render of the role card
  for (const rule of css.match(/[^\n}]*animation: it-(pop|stamp)[^\n]*/g)) assert.ok(/^\.toast .it-|^\.toast .it-(who|res), \.note\.fresh/.test(rule.trim()), rule);
});

// ---------------------------------------------------------------------------
// Shared pieces: el() custom properties, tokens.js, demonGlyph
// ---------------------------------------------------------------------------

test('el() sends CSS custom properties through setProperty', async () => {
  const set = [];
  const fake = () => ({ style: { setProperty: (k, v) => set.push([k, v]) }, dataset: {}, setAttribute() {}, append() {} });
  const had = globalThis.document;
  globalThis.document = { createElement: fake };
  try {
    const { el } = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'util.js')).href);
    const n = el('div', { style: { '--i': 3, '--c': '#fff', color: 'red', '--skip': null } });
    assert.deepStrictEqual(set, [['--i', '3'], ['--c', '#fff']]);
    assert.strictEqual(n.style.color, 'red');
    assert.strictEqual(n.style['--i'], undefined, 'not a JS expando');
  } finally {
    globalThis.document = had;
  }
});

test('tokens.js holds initial / inkFor / playerToken, hud.js imports them back; demonGlyph is the namesake demon', () => {
  const tokens = read('public/js/ui/tokens.js');
  const hud = read('public/js/ui/hud.js');
  const store = read('public/js/store.js');
  for (const f of ['export function initial(', 'export function inkFor(', 'export function playerToken(']) assert.ok(tokens.includes(f), f);
  assert.ok(tokens.includes("className: `ptok"));
  assert.ok(hud.includes("import { initial, inkFor } from './tokens.js';"));
  assert.ok(!hud.includes('function inkFor(') && !hud.includes('function initial('), 'defined once');
  assert.ok(store.includes('export function demonGlyph('));
  assert.ok(store.includes('scriptInfo(id).demons?.[0]'));
  // every script's namesake demon has an icon, so the glyph is never the 🦑 fallback by accident
  for (const s of Object.values(SCRIPTS)) assert.ok(ROLES[s.demons[0]]?.icon, s.id);
  assert.ok(read('public/css/report.css').includes('.ptok i {'));
});

// review fix: a glitched Black Box names a role this script can deal (like the Coroner), never one from another
// script, which would show up as a stranger icon than any true answer
test('a false Black Box result only names roles from this script', () => {
  const { scriptOf } = require('../server/scripts');
  const allowed = new Set(scriptOf('classic').roles);
  let lies = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { g, role } = setup(['parasite', 'hacker', 'engineer', 'mentor', 'blackbox', 'coroner', 'comms'], { seed });
    resolve(g, { [role('hacker').id]: [role('hacker').id] });
    dawn(g);
    if (!nextNight(g, { airlock: role('comms').id })) continue;
    g.submitChoice(role('hacker').id, [role('hacker').id], 5000);
    g.submitChoice(role('parasite').id, [role('blackbox').id], 5000);
    g.resolveNight(5000);
    if (!g.blackbox) continue;
    g.lies = () => true; // the Black Box's reading is false this time
    g.submitChoice(role('blackbox').id, [role('engineer').id], 5100);
    const m = g.draft.messages.find((x) => x.role === 'blackbox');
    assert.strictEqual(m.truthful, false);
    assert.ok(allowed.has(m.learned), `seed ${seed}: ${m.learned} is not in the classic script`);
    lies++;
  }
  assert.ok(lies >= 5, `enough false readings checked (${lies})`);
});
