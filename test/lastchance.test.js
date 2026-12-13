// Round 12: the last-chance cards (Clown / Stargazer pie, black envelope, Jackpot wheel) and the ghosts' bet
// draw pictures: a draining ring, equation rows and tap-to-read chips (public/js/ui/lastchance.js). Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const lc = () => import(pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'ui', 'lastchance.js')).href);

test('LAST_CHANCE_S mirrors the server durations', async () => {
  const { LAST_CHANCE_S } = await lc();
  const engine = read('server/engine.js');
  for (const kind of ['wish', 'offer', 'jackpot']) {
    const m = engine.match(new RegExp(`\\n\\s*${kind}: (\\d+),`));
    assert.ok(m, kind);
    assert.strictEqual(LAST_CHANCE_S[kind], Number(m[1]), kind);
  }
});

test('lcClock: null before the server starts the clock, full at the start, clamped, empty when past, pace, low', async () => {
  const { lcClock } = await lc();
  const now = 1_000_000;
  assert.strictEqual(lcClock('wish', null, now), null);
  assert.strictEqual(lcClock('wish', undefined, now), null);
  const full = lcClock('wish', now + 40000, now, 1);
  assert.strictEqual(full.p, 1);
  assert.strictEqual(full.secs, 40);
  assert.strictEqual(full.low, false);
  const over = lcClock('wish', now + 50000, now, 1);
  assert.strictEqual(over.total, 50000);
  assert.ok(over.p <= 1);
  const past = lcClock('offer', now - 5, now, 1);
  assert.strictEqual(past.left, 0);
  assert.strictEqual(past.p, 0);
  assert.strictEqual(past.secs, 0);
  assert.strictEqual(lcClock('wish', now + 1000, now, 1.3).total, 52000);
  assert.strictEqual(lcClock('jackpot', now + 9999, now).low, true);
  assert.strictEqual(lcClock('jackpot', now + 10000, now).low, false);
  // what the card has already shown never shrinks the ring's whole
  assert.strictEqual(lcClock('wish', now + 1000, now, 1, 60000).total, 60000);
  // three decimals
  assert.strictEqual(lcClock('wish', now + 12345, now, 1).p, 0.309);
});

test('betChange: first bet free, then one change a day', async () => {
  const { betChange } = await lc();
  assert.deepStrictEqual([betChange(null, 3).label, betChange(null, 3).used], ['0/1', false]);
  assert.deepStrictEqual([betChange({ id: 'a', changedDay: 3 }, 3).label, betChange({ id: 'a', changedDay: 3 }, 3).used], ['1/1', true]);
  assert.deepStrictEqual([betChange({ id: 'a', changedDay: 2 }, 3).label, betChange({ id: 'a', changedDay: 2 }, 3).used], ['0/1', false]);
  for (const b of [betChange(null, 1), betChange({ changedDay: 1 }, 1), betChange({}, 1)]) assert.ok(b.tip.length > 10);
});

test('lastchance.js stays pure: no imports, no game state, no hidden info', () => {
  const src = read('public/js/ui/lastchance.js');
  assert.ok(!/^\s*import\b/m.test(src), 'no import');
  assert.ok(!/import\(/.test(src), 'no dynamic import');
  assert.ok(!/store\b|\.you\b|truthful|bluffs|\.team\b/.test(src));
  for (const name of ['lcClock', 'betChange', 'eqRow', 'lcDial', 'paintDial', 'sayChips']) assert.ok(src.includes(`export function ${name}(`), name);
});

test('the bet modal is themed pictures: no "Parasite" words, demonGlyph + demonWho, chips, tokens', () => {
  const party = read('public/js/ui/party.js');
  assert.ok(!party.includes('Bet on the Parasite'));
  assert.ok(!party.includes('is the Parasite'));
  const bet = party.slice(party.indexOf('export function openBet()'), party.indexOf('function renderHauntMenu()'));
  assert.ok(bet.includes('demonGlyph(') && bet.includes('demonWho('));
  assert.ok(bet.includes('sayChips(el,') && bet.includes('betChange(current, state.day)'));
  assert.ok(bet.includes('playerToken(p, {'));
  assert.ok(!/you\.(role|bluffs|team|believed)|bluffs|\.team\b/.test(bet), 'the bet reads only public data and the ghost\'s own bet');
  assert.ok(read('public/js/store.js').includes('export const demonWho = '));
  assert.ok(!read('public/nms.html').includes('Bet on the Parasite'));
});

test('wish, offer and jackpot draw the ring, not a sentence timer', () => {
  for (const f of ['wish', 'offer', 'jackpot']) {
    const src = read(`public/js/ui/${f}.js`);
    assert.ok(src.includes('lcDial(el,'), f);
    assert.ok(src.includes('paintDial('), f);
    assert.ok(src.includes(`lcClock('${f === 'jackpot' ? 'jackpot' : f}'`), f);
    assert.ok(!src.includes('formatTime(left)'), f);
    assert.ok(!/you\.(role|team|believed)|bluffs|\.team\b/.test(src), f);
  }
  const wish = read('public/js/ui/wish.js');
  assert.ok(wish.includes('eqRow(el,') && wish.includes('playerToken('));
  assert.ok(/let whyOpen = /.test(wish), 'the ❔ sentence survives a rebuild');
  assert.ok(wish.includes("'🤷'"), 'an evil target does nothing to the Stargazer');
  const offer = read('public/js/ui/offer.js');
  assert.ok((offer.match(/offer-btn/g) || []).length >= 2);
});

test('the round-12 last-chance CSS section: lc-pulse is defined, no outer glows on buttons, reduced motion', () => {
  const css = read('public/css/report.css');
  const start = css.indexOf('/* ---------- Round 12: bet chips + last-chance');
  assert.ok(start > 0);
  const next = css.indexOf('/* ----------', start + 10);
  const sec = css.slice(start, next > 0 ? next : undefined);
  assert.ok(sec.includes('@keyframes lc-pulse'));
  assert.ok(sec.includes('.lc-dial.low'));
  assert.ok(sec.includes('prefers-reduced-motion'));
  assert.ok(sec.includes('text-transform: none'));
  assert.ok(sec.includes(':focus-visible'));
  for (const m of sec.matchAll(/box-shadow:([^;]+);/g)) assert.ok(m[1].includes('inset'), m[0]);
});
