// Round 10, step 4: the role flip. At the start of each game your role card drops in face down, flips to the same
// face as the role card (R), then shrinks into the 📜 button. It replaces the day-1 "You are the X" toast. Once per
// game per player, keyed on the server's new gameId. Hidden info: it reads only your own believed role, the card is
// neutral, and every role gets the same timing and sounds. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Game } = require('../server/engine');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const glyphs = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'ui', 'glyphs.js')).href);
const flip = read('public/js/ui/roleflip.js');
const main = read('public/js/main.js');

function flipCss() {
  const css = read('public/css/report.css');
  const start = css.indexOf('the role flip (roleflip.js)');
  assert.ok(start > 0, 'report.css has the role flip section');
  const next = css.indexOf('/* ----------', start);
  return css.slice(start, next > 0 ? next : undefined);
}

const state = (you = {}, extra = {}) => ({ code: 'ABCD', gameId: 1000, phase: 'night', you: { id: 'p1', role: 'engineer', alive: true, ...you }, ...extra });

test('flipPlan: once per game per player, keyed on code#gameId#you.id', async () => {
  const { flipPlan, remember } = await glyphs();
  const s = state();
  const plan = flipPlan({}, s);
  assert.deepStrictEqual(plan, { key: 'ABCD#1000#p1', role: 'engineer' });
  assert.deepStrictEqual(flipPlan(undefined, s), plan, 'no store yet');
  const seen = remember({}, plan.key, plan.role);
  assert.strictEqual(flipPlan(seen, s), null, 'seen: never again this game (a refresh, a reconnect)');
  assert.strictEqual(flipPlan(seen, state({ role: 'recruit' })), null, 'a role change mid-game is a note, not a flip');
  assert.ok(flipPlan(seen, state({}, { gameId: 2000 })), 'a rematch or a ♻️ reset is a new game');
  assert.ok(flipPlan(seen, state({}, { code: 'WXYZ' })), 'another ship');
  assert.ok(flipPlan(seen, state({ id: 'p2' })), 'two tabs in one browser do not share a flip');
});

test('flipPlan: nothing for the Captain, spectators, replays, the lobby, the end, the dead or no role', async () => {
  const { flipPlan } = await glyphs();
  assert.strictEqual(flipPlan({}, null), null);
  assert.strictEqual(flipPlan({}, { code: 'ABCD', phase: 'night' }), null);
  assert.strictEqual(flipPlan({}, state({ isCaptain: true, role: undefined })), null);
  assert.strictEqual(flipPlan({}, state({ isSpectator: true, role: undefined })), null);
  assert.strictEqual(flipPlan({}, state({ role: null })), null);
  assert.strictEqual(flipPlan({}, state({ alive: false })), null, 'a dead player gets the ghost card instead');
  assert.strictEqual(flipPlan({}, state({}, { phase: 'lobby' })), null);
  assert.strictEqual(flipPlan({}, state({}, { phase: 'ended' })), null);
  assert.strictEqual(flipPlan({}, state({}, { isReplay: true })), null);
  for (const phase of ['night', 'dawn', 'roam', 'meeting', 'nominations', 'dusk']) assert.ok(flipPlan({}, state({}, { phase })), phase);
});

test('remember keeps the newest 12 and does not change the store it was given', async () => {
  const { remember } = await glyphs();
  let seen = {};
  for (let i = 0; i < 20; i++) seen = remember(seen, `S#${i}#p`, 'medic');
  assert.deepStrictEqual(Object.keys(seen), Array.from({ length: 12 }, (_, i) => `S#${i + 8}#p`));
  const before = JSON.stringify(seen);
  const again = remember(seen, 'S#8#p', 'medic');
  assert.strictEqual(JSON.stringify(seen), before);
  assert.strictEqual(Object.keys(again).at(-1), 'S#8#p', 'seen again: it is the newest');
});

test("hidden info: flipPlan reads only you.id, role, isCaptain, isSpectator and alive", async () => {
  const { flipPlan } = await glyphs();
  const allowed = new Set(['id', 'role', 'isCaptain', 'isSpectator', 'alive']);
  const you = new Proxy({ id: 'p1', role: 'drunk', alive: true, isCaptain: false, isSpectator: false, evilTeam: [], notes: [], manifest: [] }, {
    get(t, k) {
      if (typeof k === 'symbol' || !allowed.has(k)) throw new Error(`flipPlan read you.${String(k)}`);
      return t[k];
    },
  });
  assert.doesNotThrow(() => flipPlan({}, { code: 'ABCD', gameId: 1, phase: 'night', you }));
});

test('server: every view carries a public gameId, new for each game, the same for everyone', () => {
  const g = new Game('TEST');
  const p = ['parasite', 'comms', 'drunk', 'engineer', 'medic', 'hacker', 'archivist', 'security'].map((_, i) => g.addPlayer(`P${i}`));
  assert.strictEqual(g.baseView().gameId, null, 'the lobby has no game yet');
  g.start(p[0].id, 1000, { deal: ['parasite', 'comms', 'drunk', 'engineer', 'medic', 'hacker', 'archivist', 'security'], drunkAs: 'gunner' });
  for (const q of p) assert.strictEqual(g.viewFor(q.id).gameId, 1000);
  // the Space Drunk's flip is the role they believe in
  const dv = g.viewFor(p[2].id);
  assert.strictEqual(dv.you.role, 'gunner');
  assert.strictEqual(dv.gameId, g.viewFor(p[0].id).gameId, 'nothing per-player in it');
  g.reset(p[0].id);
  assert.strictEqual(g.phase, 'lobby');
  assert.strictEqual(g.baseView().gameId, null);
  g.start(p[0].id, 2000);
  assert.strictEqual(g.viewFor(p[3].id).gameId, 2000, 'a ♻️ reset then start is a new game (round does not change)');
});

test('roleflip.js: only your own role, the shared face, no team colour, the same sounds and timing for all', () => {
  for (const bad of ['drunk', 'believed', 'manifest', 'evilTeam', '.notes', 'bluffs', 'speak(', 'tts', 'addChat', 'systemLine', 'truthful', 'teamOf']) {
    assert.ok(!flip.includes(bad), `roleflip.js never touches ${bad}`);
  }
  assert.match(flip, /import \{ roleFace \} from '\.\/rolecard\.js'/, 'the same face as the role card');
  assert.match(flip, /import \{ flipPlan, remember \} from '\.\/glyphs\.js'/);
  assert.match(flip, /const \{ goal, banner, face \} = roleFace\(r, team\)/);
  // sounds: literal names only, never chosen by team or role
  const sounds = flip.match(/sfx\([^)]*\)/g) || [];
  assert.deepStrictEqual(sounds.sort(), ["sfx('chime')", "sfx('whoosh')"]);
  assert.ok(!/buzz\(/.test(flip));
  // the timeline is literals
  for (const c of ['FLIP_AT = 700', 'LEAVE_AT = 3600', 'LEAVE_MS = 700']) assert.ok(flip.includes(`const ${c};`), c);
  // no class or colour from the team: the team only reaches roleFace
  for (const line of flip.split('\n').filter((l) => /className|classList|style/.test(l))) assert.ok(!/team|crew|infiltrators|evil/.test(line), line);
  // saved when it starts; waits for the title card; tap or Escape skips; reduced motion
  assert.ok(flip.indexOf('save(remember(') < flip.indexOf('playing = play('));
  assert.match(flip, /\$\('title-card'\)\.hidden/);
  assert.match(flip, /addEventListener\('pointerdown'/);
  assert.match(flip, /e\.key !== 'Escape'/);
  assert.match(flip, /prefers-reduced-motion: reduce/);
  assert.match(flip, /classList\.add\('got-card'\)/);
  assert.match(flip, /localStorage/);
});

test('main.js: the flip replaces the day-1 toast; opening the card clears the button glow; the coach tip is short', () => {
  assert.ok(!main.includes('Press R for your role card and tips'), 'no "You are the X" toast');
  assert.match(main, /import \{ renderRoleFlip \} from '\.\/ui\/roleflip\.js'/);
  const hud = main.indexOf('    renderHud(state);');
  const call = main.indexOf('renderRoleFlip(state)');
  assert.ok(hud > 0 && call > hud && call - hud < 200, 'right after renderHud');
  assert.match(main, /onRoleCard: \(tab\) => \{\s*\$\('btn-role'\)\.classList\.remove\('got-card'\);/);
  const coach = read('public/js/ui/coach.js');
  const tip = coach.match(/\{ id: 'role'[^\n]*text: '([^']*)'/);
  assert.ok(tip && tip[1].length < 45, `short coach tip: ${tip?.[1]}`);
  const rc = read('public/js/ui/rolecard.js');
  assert.match(rc, /export function roleFace\(r, team, \{ dead = false \} = \{\}\)/);
  assert.match(rc, /roleFace\(r, team, \{ dead: !you\.alive \}\)/, 'the card uses it too');
});

test('report.css: the flip is neutral, flips in 3D, sits under the title card and has a reduced-motion rule', () => {
  const css = flipCss();
  for (const sel of ['.role-flip', '.rf-card', '.rf-inner', '.rf-front', '.rf-back', '.role-flip.out', '#btn-role.got-card', '.role-flip.calm']) assert.ok(css.includes(sel), sel);
  assert.match(css, /backface-visibility: hidden/);
  assert.match(css, /\.role-flip \{[^}]*z-index: 26/);
  assert.ok(!/\.rf-[a-z]+\.(crew|infiltrators|evil|good)/.test(css), 'no team-coloured card');
  assert.ok(!/infinite/.test(css), 'nothing loops for ever');
  const rm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.ok(rm.includes('.rf-inner') && rm.includes('transition: none'), 'reduced motion: no spin');
});

test('docs: one section 9j after 9i, with the four features and the hidden-info audit', () => {
  const doc = read('docs/GAME_DESIGN.md');
  const at = doc.indexOf('## 9j. What only you know, as pictures');
  assert.ok(at > doc.indexOf('## 9i.') && doc.indexOf('## 9i.') > 0);
  assert.strictEqual(doc.split('## 9j.').length, 2, 'only one 9j');
  const sec = doc.slice(at, doc.indexOf('\n## ', at + 5));
  for (const h of ['The role flip', 'The role card as a playing card', 'Night info as icon tiles', 'The ghost moment', 'Hidden-info audit']) assert.ok(sec.includes(`### `) && sec.includes(h), h);
  for (const k of ['Believed role only', 'False info looks like true info', 'Captain or edited nights are words only', 'Team order is normalised', 'One demon glyph']) assert.ok(sec.includes(k), k);
});
