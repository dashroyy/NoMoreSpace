// Round 10: the role card (R) as a playing card. A big face, a team pill with the goal as a pictogram, chips for when
// the role acts, notes as picture tiles, the evil team as player tokens in a fixed order, bluffs as icon tiles and the
// tips behind one button. Everything open or animating lives in rolecard.js module state (the card re-renders on
// every state). Hidden info: the card is drawn from the BELIEVED role and the player's own view, so the Method
// Actor's card is the Parasite's card and the Space Drunk's is the role they think they have. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Game } = require('../server/engine');
const { ROLES } = require('../server/roles');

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

function setup(deal, { seed = 1, script = 'classic', drunkAs } = {}) {
  const g = new Game('TEST', { random: seeded(seed) });
  g.script = script;
  const p = deal.map((_, i) => g.addPlayer(`P${i}`));
  g.start(p[0].id, 0, { deal, drunkAs });
  return { g, p };
}

// The rolecard.js myRole() source (with roleFace, the face it shares with the role flip), for source checks.
function myRoleSource() {
  const src = read('public/js/ui/rolecard.js');
  const start = src.indexOf('export function roleFace(');
  assert.ok(start > 0 && start < src.indexOf('function myRole()'), 'roleFace sits right before myRole');
  return src.slice(start, src.indexOf('function almanac()', start));
}

// The CSS section this round appended.
function cardCss() {
  const css = read('public/css/report.css');
  const start = css.indexOf('the role card as a playing card');
  assert.ok(start > 0, 'report.css has the role card section');
  const next = css.indexOf('/* ----------', start);
  return css.slice(start, next < 0 ? undefined : next);
}

// ---------------------------------------------------------------------------
// glyphs.js: the pure pieces
// ---------------------------------------------------------------------------

test('wakeChip: one chip per wake pattern (and never "🌙1", which means Night 1 on a note)', async () => {
  const { wakeChip } = await glyphs();
  assert.strictEqual(wakeChip(ROLES.comms), '🌙 1st');
  assert.strictEqual(wakeChip(ROLES.engineer), '🌙 🔁');
  assert.strictEqual(wakeChip(ROLES.cuckoo), '🌙 2+');
  assert.strictEqual(wakeChip(ROLES.gunner), '☀️');
  assert.strictEqual(wakeChip({ tags: [], night: { onDeath: true, first: true, other: true } }), '💀🌙');
  assert.strictEqual(wakeChip({ tags: [] }), '🛡️');
  for (const r of Object.values(ROLES)) assert.doesNotMatch(wakeChip(r), /🌙\d/, `${r.id}: no bare night number`);
});

test('wakeChip follows the same branches as wakeText (rolecard.js), role by role', async () => {
  const { wakeChip } = await glyphs();
  // wakeText's first glyph per branch, from the source (rolecard.js imports the browser store, so not loaded here)
  const words = (r) => {
    const n = r.night;
    if (n?.onDeath) return 'death';
    if (n?.first && n?.other) return 'every';
    if (n?.first) return 'first';
    if (n?.other) return 'later';
    if (r.tags.includes('action')) return 'day';
    return 'always';
  };
  const chip = { death: '💀🌙', every: '🌙 🔁', first: '🌙 1st', later: '🌙 2+', day: '☀️', always: '🛡️' };
  for (const r of Object.values(ROLES)) assert.strictEqual(wakeChip(r), chip[words(r)], r.id);
  const src = read('public/js/ui/rolecard.js');
  for (const line of ['Wakes only if you die at night.', 'Wakes on the first night only.', 'Wakes every night except the first', '☀️ Used during the day.', '🛡️ Always on: you never need to wake up.']) {
    assert.ok(src.includes(line), `wakeText still says "${line}" (wiki.js uses it too)`);
  }
});

test('isOnce: night.once roles and the once-per-game day roles get the 1× chip', async () => {
  const { isOnce } = await glyphs();
  for (const id of ['gunner', 'seer', 'jammer', 'cuckoo']) assert.ok(isOnce(ROLES[id]), `${id} is once per game`);
  for (const id of ['comms', 'engineer', 'scanner']) assert.ok(!isOnce(ROLES[id]), `${id} is not`);
  for (const r of Object.values(ROLES)) if (r.night?.once) assert.ok(isOnce(r), r.id);
});

test('teamBanner / goalGlyphs / goalLine: GOOD or EVIL (FAITHFUL / TRAITOR on Traitors), and the goal as a picture', async () => {
  const { teamBanner, goalGlyphs, goalLine, EVIL } = await glyphs();
  assert.strictEqual(EVIL, '😈');
  assert.strictEqual(teamBanner('crew', 'classic'), '🛡️ GOOD');
  assert.strictEqual(teamBanner('infiltrators', 'classic'), '😈 EVIL');
  assert.strictEqual(teamBanner('crew', 'traitors'), '🛡️ FAITHFUL');
  assert.strictEqual(teamBanner('infiltrators', 'traitors'), '🗡️ TRAITOR');
  assert.strictEqual(goalGlyphs('crew', '🦠'), '🎯 🦠 ➜ ☠️');
  assert.strictEqual(goalGlyphs('infiltrators', '🦑'), '🛡️ 🦑 ➜ 🧑‍🚀×2');
  assert.strictEqual(goalLine('crew', 'the Parasite'), 'You are GOOD. Find and airlock the Parasite.');
  assert.strictEqual(goalLine('infiltrators', 'the Parasite'), 'You are EVIL. Keep the Parasite alive until only 2 remain.');
});

test('sortTeam: the demon first, then seat order; unknown seats last; the input is not changed', async () => {
  const { sortTeam } = await glyphs();
  const seats = ['a', 'b', 'c', 'd'];
  const seatOf = (id) => seats.indexOf(id);
  const list = [{ id: 'd', parasite: false }, { id: 'x', parasite: false }, { id: 'c', parasite: true }, { id: 'a', parasite: false }];
  const copy = JSON.stringify(list);
  assert.deepStrictEqual(sortTeam(list, seatOf).map((m) => m.id), ['c', 'a', 'd', 'x']);
  assert.strictEqual(JSON.stringify(list), copy);
  assert.deepStrictEqual(sortTeam(null, seatOf), []);
});

// ---------------------------------------------------------------------------
// The engine: what the card is drawn from
// ---------------------------------------------------------------------------

const seatsOf = (g) => (id) => g.players.findIndex((p) => p.id === id);

test("Method Actor vs the real demon: sorted teams have the same shape, you first, and only you are the demon", async () => {
  const { sortTeam } = await glyphs();
  for (const demon of ['parasite', 'reflection', 'fireeater', 'jackpot']) {
    for (let seed = 1; seed <= 6; seed++) {
      const deal = [demon, 'hexer', 'liontamer', 'acrobat', 'palmreader', 'tickettaker', 'stagehand', 'actor'];
      const { g, p } = setup(deal, { seed, script: 'carnival' });
      const actor = p[7];
      const real = p[0];
      const av = g.viewFor(actor.id).you;
      const rv = g.viewFor(real.id).you;
      const inPlay = deal.find((r) => ROLES[r].type === 'parasite');
      assert.strictEqual(av.role, inPlay, `${demon}/${seed}: the Actor's card is the demon in play`);
      assert.strictEqual(rv.role, inPlay);
      assert.strictEqual(ROLES[av.role].type, ROLES[rv.role].type, 'so the same team pill and goal');
      const a = sortTeam(av.evilTeam, seatsOf(g));
      const r = sortTeam(rv.evilTeam, seatsOf(g));
      assert.strictEqual(a.length, r.length, `${demon}/${seed}: same team size`);
      for (const [list, self] of [[a, actor], [r, real]]) {
        assert.strictEqual(list[0].id, self.id, 'you are first');
        assert.deepStrictEqual(list.map((m) => m.parasite), list.map((_, i) => i === 0), 'and the only demon');
        for (const m of list) assert.deepStrictEqual(Object.keys(m).sort(), ['id', 'name', 'parasite'], 'the same fields');
        const rest = list.slice(1).map((m) => g.players.findIndex((o) => o.id === m.id));
        assert.deepStrictEqual(rest, [...rest].sort((x, y) => x - y), 'then seat order');
      }
      assert.strictEqual(av.bluffs.length, rv.bluffs.length, 'bluffs like a real demon');
    }
  }
});

test("a Saboteur's sorted team starts with the demon, then seats (themselves included)", async () => {
  const { sortTeam } = await glyphs();
  const { g, p } = setup(['scanner', 'comms', 'hacker', 'engineer', 'medic', 'parasite', 'archivist'], { seed: 3 });
  const sab = p[2];
  const team = sortTeam(g.viewFor(sab.id).you.evilTeam, seatsOf(g));
  assert.deepStrictEqual(team.map((m) => m.id), [p[5].id, p[2].id]);
  assert.deepStrictEqual(team.map((m) => m.parasite), [true, false]);
});

test("the Space Drunk's card is the role they believe in, with nothing that gives it away", () => {
  for (let seed = 1; seed <= 5; seed++) {
    const { g, p } = setup(['parasite', 'comms', 'drunk', 'engineer', 'medic', 'hacker', 'archivist', 'security'], { seed, drunkAs: 'scanner' });
    const drunk = p[2];
    const v = g.viewFor(drunk.id).you;
    assert.strictEqual(v.role, drunk.believed);
    assert.strictEqual(v.role, 'scanner');
    assert.notStrictEqual(v.role, 'drunk');
    assert.strictEqual(v.evilTeam, null);
    assert.ok(!v.bluffs?.length);
    assert.ok(!JSON.stringify(v).includes('"drunk"'), 'the word drunk is nowhere in their view');
    assert.ok(!JSON.stringify(v.notes).includes('truthful'));
  }
});

// ---------------------------------------------------------------------------
// rolecard.js and report.css
// ---------------------------------------------------------------------------

test('the card is built from the shared pieces: glyphs, player tokens, note tiles and the demon glyph', () => {
  const src = read('public/js/ui/rolecard.js');
  assert.match(src, /import \{[^}]*\bplayerToken\b[^}]*\} from '\.\/tokens\.js'/);
  assert.match(src, /import \{[^}]*\binfoTile\b[^}]*\} from '\.\/infotile\.js'/);
  for (const f of ['teamBanner', 'goalGlyphs', 'goalLine', 'wakeChip', 'isOnce', 'sortTeam', 'EVIL']) assert.match(src, new RegExp(`import \\{[^}]*\\b${f}\\b[^}]*\\} from '\\./glyphs\\.js'`), f);
  assert.match(src, /demonGlyph/);
  const my = myRoleSource();
  for (const s of ['rc-card', 'rc-banner', 'rc-pill', 'rc-goal', 'rc-chips', 'rc-ability', 'rc-note', 'infoTile(n)', 'rc-team', 'sortTeam(', 'rc-mate', 'rc-bluff', 'rc-tips-btn', '💡 Tips (', 'wakeChip(r)', 'wakeText(r)', 'systemBox(r, you)', 'goalGlyphs(team', 'teamBanner(team']) {
    assert.ok(my.includes(s), `myRole uses ${s}`);
  }
  assert.match(src, /export function wakeText\(/, 'wakeText stays exported');
  assert.match(read('public/js/ui/wiki.js'), /wakeText/, 'for wiki.js');
});

test('learned info comes before the tips; the tips and the wake sentence hide behind a tap', () => {
  const my = myRoleSource();
  assert.ok(my.indexOf('What you have learned') > 0 && my.indexOf('What you have learned') < my.indexOf('rc-tips-btn'));
  assert.ok(!my.includes("el('h3', {}, '💡 Tips')"), 'no always-open tips heading');
  assert.ok(!my.includes("className: 'wake' }"), 'no always-on wake sentence');
  assert.ok(!/className: 'hint' \}, '👻 You are dead/.test(my), 'the ghost hint is a chip now');
  assert.ok(!/className: 'hint' \}, `🤖 Your master/.test(my), 'and so is the droid master');
  assert.match(my, /if \(tipsOpen\)/);
});

test('hidden info: no truth, no note kind beyond evil, no auto flag, no other players\' teams, team colour only on the pill', () => {
  const my = myRoleSource();
  assert.ok(!my.includes('truthful'));
  assert.ok(!/n\.auto\b/.test(my), 'n.auto is never drawn');
  const kinds = my.match(/n\.kind[^)\n]*/g) || [];
  assert.ok(kinds.length >= 1);
  for (const k of kinds) assert.match(k, /^n\.kind === 'evil'/, `only the existing evil border: ${k}`);
  assert.ok(!my.includes('teamOf'), 'never works out anyone else\'s team');
  const cardLine = my.split('\n').find((l) => l.includes('className: `rc-card'));
  assert.ok(cardLine && !cardLine.includes('team'), 'the card itself is neutral');
  assert.match(my, /className: `rc-pill \$\{team\}`/, 'the pill carries the team');
  const css = cardCss();
  assert.ok(!/\.rc-card\.(crew|infiltrators)/.test(css), 'no team-coloured card');
  assert.match(css, /\.rc-pill\.crew/);
  assert.match(css, /\.rc-pill\.infiltrators/);
});

test('open/closed and animation state live in module variables, not the DOM (the card re-renders every state)', () => {
  const src = read('public/js/ui/rolecard.js');
  for (const v of ['dealAt', 'tipsOpen', 'sayKey', 'openNote', 'seenNotes', 'lastRole']) assert.match(src, new RegExp(`^let ${v} = `, 'm'), v);
  assert.match(src, /const freshAt = new Map\(\)/);
  assert.match(src, /function resetCard\(\)/);
  const reset = src.slice(src.indexOf('function resetCard()'), src.indexOf('}', src.indexOf('function resetCard()')));
  for (const v of ['tipsOpen', 'sayKey', 'openNote', 'seenNotes', 'freshAt']) assert.ok(reset.includes(v), `resetCard resets ${v}`);
  const my = myRoleSource();
  assert.match(my, /you\.role !== lastRole/, 'a new role is a new card');
  assert.ok(!my.includes('classList.toggle'), 'no DOM-only toggles');
  assert.match(my, /openNote = openNote === i \? null : i/);
  const open = src.slice(src.indexOf('export function openRoleCard'), src.indexOf('export function refreshRoleCard'));
  assert.match(open, /dealAt = Date\.now\(\)/, 'openRoleCard deals the card');
  assert.ok(!src.slice(src.indexOf('export function refreshRoleCard'), src.indexOf('function render()')).includes('dealAt'), 'a refresh never re-deals');
});

test('report.css: the card section is big, has no endless animation, continues animations by --age and respects reduced motion', () => {
  const css = cardCss();
  for (const sel of ['.rc-card', '.rc-card.deal', 'button.rc-chip', '.rc-say', '.rc-note.fresh', '.rc-mate.me::before', '.rc-mate.dead', '.rc-bluffs', 'button.rc-tips-btn', '.rc-card.dead .rc-ico']) {
    assert.ok(css.includes(sel), sel);
  }
  assert.ok(!/infinite/.test(css), 'no floating icon');
  assert.match(css, /var\(--age, 0s\)/);
  assert.match(css, /\.rc-ico \{[^}]*font-size: 5rem/);
  const rm = css.slice(css.indexOf('prefers-reduced-motion'));
  assert.ok(rm.includes('.rc-card.deal') && rm.includes('.rc-note.fresh'), 'reduced motion turns the deal and the pop off');
});

// review fixes
test('a rematch with the same role is a new card (reset on the gameId, not the note count)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/ui/rolecard.js'), 'utf8');
  assert.ok(src.includes('game !== lastGame'));
  assert.ok(src.includes('store.state?.gameId'));
});

test("a dead player's 👻 stays bright: only the role glyph is greyed", () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/ui/rolecard.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public/css/report.css'), 'utf8');
  assert.ok(src.includes("el('span', { className: 'rc-glyph' }, r.icon)"));
  assert.ok(css.includes('.rc-card.dead .rc-ico .rc-glyph { filter: grayscale(1)'));
  assert.ok(!/\.rc-card\.dead \.rc-ico \{ filter/.test(css), 'the whole icon box (with the 👻) is not greyed');
});
