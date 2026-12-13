// Round 10, step 3: the ghost moment. When you die a big 👻 card rises with what the dead can still do as tiles
// (🗳️ vote, 🔮 bet, 👻 haunt, 🔧 tasks, 🎨 paint), and at night the dead get the same tiles (+ 💬) instead of a
// paragraph. The ghost-task toast, the ghost coach tip and the night bet row are gone. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { Game } = require('../server/engine');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ghost = read('public/js/ui/ghost.js');
const night = read('public/js/ui/night.js');
const main = read('public/js/main.js');
const coach = read('public/js/ui/coach.js');
const extras = read('public/js/ui/extras.js');
const party = read('public/js/ui/party.js');
const html = read('public/nms.html');
const partyCss = read('public/css/party.css');

function ghostCss() {
  const css = read('public/css/report.css');
  const start = css.indexOf('the ghost moment (ghost.js)');
  assert.ok(start > 0, 'report.css has the ghost section');
  const next = css.indexOf('/* ----------', start);
  return css.slice(start, next > 0 ? next : undefined);
}

function seeded(seed = 1) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('ghost.js exports the tiles, the death card and the night card, all as pictures', () => {
  for (const fn of ['ghostTiles', 'renderGhost', 'ghostNight', 'hideCard']) assert.match(ghost, new RegExp(`export function ${fn}\\(`), fn);
  for (const icon of ['🗳️', '🔮', '👻', '🔧', '🎨', '💬']) assert.ok(ghost.includes(icon), icon);
  assert.ok(ghost.includes("'You are a ghost'"));
  assert.ok(ghost.includes("sfx('ghost')"), 'the wail plays when the card rises');
  assert.ok(ghost.includes('playerToken(bp'), 'the bet shows as a player token');
  assert.ok(ghost.includes('demonGlyph()'), 'no bet yet: the demon glyph and a question mark');
  // every tile stays tappable so its sentence can be read (retro greys disabled buttons)
  assert.ok(!/disabled/.test(ghost.slice(ghost.indexOf('export function ghostTiles'), ghost.indexOf('// The death card'))));
  assert.match(ghost, /title: tip, 'aria-label': tip/);
  assert.match(ghost, /say\.textContent = tip/, 'a tap shows the sentence');
  // the class names never use `ghost` alone (button.ghost is a see-through button)
  assert.ok(!/className: '(?:[^']* )?ghost(?: [^']*)?'/.test(ghost));
});

test('hidden info: ghost.js reads only your own vote, bet and haunts, never a card, team or cause', () => {
  assert.ok(!/\brole\(|\.role\b|evilTeam|\.team\b|types\[|teamOf|\.cause\b|\.believed\b/.test(ghost));
  assert.ok(!/from '\.\/rolecard\.js'/.test(ghost));
  for (const field of ['ghostVote', 'prediction', 'haunts']) assert.ok(ghost.includes(`you.${field}`), field);
});

test('timing: 3.4 s after a phase change, 1.8 s mid-phase, 12 s auto-hide, no fanfare on reconnect', () => {
  assert.match(ghost, /state\.phase !== prev\.phase \? 3400 : 1800/);
  assert.match(ghost, /setTimeout\(hideCard, 12000\)/);
  assert.match(ghost, /if \(!prev \|\| prev\.code !== state\.code \|\| !you\?\.id \|\| you\.isCaptain \|\| you\.isSpectator\) return;/);
  assert.match(ghost, /state\.phase !== shownPhase \|\| you\?\.alive !== false \|\| you\?\.wish\) hideCard\(\)/, 'any phase change, a revive or a last pick closes it');
  assert.match(ghost, /\['lobby', 'ended'\]\.includes\(s\.phase\)/, 'the end-of-game reveal takes over');
});

test('night.js hands ghosts to ghostNight; the sentence lives only in a tooltip', () => {
  assert.ok(!night.includes('The dead do not wake at night'));
  assert.ok(night.includes('ghostNight(box, state)'));
  assert.ok(night.includes("import { ghostNight } from './ghost.js'"));
  // the sentence is a constant used only as a title (and a tap-to-read line)
  assert.ok(ghost.includes('The dead do not wake at night'));
  assert.match(ghost, /title: NIGHT_TIP/);
  // rebuild only when something shown changed, so the glow does not restart on every broadcast
  assert.match(ghost, /box\.firstChild\?\.dataset\?\.key === key\) return/);
});

test('main.js: no ghost-task toast; renderGhost runs on every state', () => {
  assert.ok(!main.includes('ghostTaskTip'));
  assert.ok(!main.includes('Ghosts can still do tasks'));
  assert.ok(main.includes('renderGhost(state, prev)'));
  assert.ok(main.includes("import { renderGhost } from './ui/ghost.js'"));
});

test('coach, extras and party: the ghost tip, the old wail and the night bet row are gone', () => {
  assert.ok(!coach.includes("id: 'ghost'"));
  assert.ok(!extras.includes("sfx('ghost')"), 'the wail moved into ghost.js (it plays once)');
  assert.match(party, /export function openBet\(/);
  assert.ok(!party.includes("$('ghost-bet-btn')"));
  assert.ok(!party.includes("$('ghost-bet')"));
  assert.ok(!/\.night-ghost \.row/.test(partyCss));
  // party.js must never import ghost.js or night.js (ghost.js imports party.js)
  assert.ok(!/from '\.\/(?:ghost|night)\.js'/.test(party));
});

test('nms.html: the bet row is gone, and every id ghost.js uses exists', () => {
  assert.ok(!html.includes('ghost-bet-btn'));
  assert.ok(!html.includes('id="ghost-bet"'));
  // the ghost channel card keeps what chat.js needs
  for (const id of ['night-ghost', 'ghost-log', 'ghost-form', 'ghost-input']) assert.ok(html.includes(`id="${id}"`), id);
  const ids = [...ghost.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]);
  assert.ok(ids.length > 0);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
});

test('report.css: big ghost tiles, a glow for what you can do now, and reduced motion', () => {
  const css = ghostCss();
  for (const sel of ['.ghost-card', '.ghost-card.on', '.ghost-card.out', '.gc-ghost', '.gc-title', '.gtiles', 'button.gtile', '.gtile.now', '.gtile.later', '.gtile.off', '.gt-say', '.ghost-card.settled .gtile', '.ghost-night .gn-head']) {
    assert.ok(css.includes(sel), sel);
  }
  assert.match(css, /\.gtile \.gt-ico \{[^}]*font-size: 2\.6rem/);
  assert.match(css, /\.gc-ghost \{[^}]*font-size: 5rem/);
  assert.match(css, /\.ghost-card \{[^}]*z-index: 12/);
  const rm = css.slice(css.indexOf('prefers-reduced-motion'));
  assert.ok(rm.includes('.gc-ghost') && rm.includes('.ghost-card.on') && rm.includes('.gtile.now'));
  assert.ok(!/\.ghost\b(?!-)/.test(css.replace(/button\.ghost is/, '')), 'no bare .ghost class');
});

test('engine view: a ghost sees only their own vote, haunts and private bet', () => {
  const deal = ['parasite', 'hacker', 'engineer', 'comms', 'scanner'];
  const g = new Game('TEST', { random: seeded(3) });
  const p = deal.map((_, i) => g.addPlayer(`P${i}`));
  g.start(p[0].id, 0, { deal });
  const dead = p[2];
  const other = p[1];
  const alive = g.viewFor(other.id).you;
  assert.strictEqual(alive.haunts, null, 'the living have no haunts');
  g.kill(g.players.find((x) => x.id === dead.id), 'test');
  const you = g.viewFor(dead.id).you;
  assert.strictEqual(you.alive, false);
  assert.strictEqual(you.ghostVote, true);
  assert.strictEqual(you.haunts.left, 3);
  assert.strictEqual(you.prediction, null);
  g.predict(dead.id, other.id);
  assert.strictEqual(g.viewFor(dead.id).you.prediction.id, other.id);
  assert.strictEqual(g.viewFor(other.id).you.prediction, null, 'the bet stays private');
  assert.strictEqual(g.viewFor(p[3].id).predictions, null, 'nobody sees bets before the end');
  // everyone else's view of the dead player says nothing more than "dead"
  const seen = g.viewFor(other.id).players.find((x) => x.id === dead.id);
  assert.strictEqual(seen.alive, false);
  assert.ok(!('role' in seen) || seen.role == null);
});

// review fixes
test("the ghost card waits for a Clown's / Stargazer's last pick, the dawn story and a dawn note toast", () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/ui/ghost.js'), 'utf8');
  assert.ok(/function busy\(s\)[\s\S]*s\.you\?\.wish[\s\S]*\$\('story'\)\?\.hidden === false[\s\S]*note-toast/.test(src));
  assert.ok(src.includes('|| you?.wish) hideCard()'), 'a wish that opens while the card is up closes it');
  assert.ok(src.includes('if (s.phase !== diedIn) return;'), 'skipped if the phase moves on while it waits');
});
