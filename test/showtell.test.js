// "Show, don't tell" at the bridge table: claims as badges over heads, YES votes as raised
// hands, a glow under the nominee, and liars caught on the reveal. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const avatar = read('public/js/world/avatar.js');
const world = read('public/js/world/world.js');
const main = read('public/js/main.js');
const reveal = read('public/js/ui/reveal.js');
const { Game } = require('../server/engine');

test('avatars can wear a claim badge and raise a hand, stacked above the name', () => {
  for (const fn of ['setClaim(icon, name)', 'setHand(up)', 'stackSigns()']) assert.ok(avatar.includes(fn), fn);
  // speech bubbles and badges use the bold face and skip tone mapping, so they stay crisp
  assert.ok(avatar.includes('toneMapped: false'));
  assert.ok(/say\(text\)[\s\S]{0,300}bold: true/.test(avatar), 'speech bubbles are bold');
});

test('a disguised player shows the claim of the person they look like', () => {
  assert.ok(world.includes('state.claims?.[shown.id]'), 'claim follows the shown identity, so a disguise does not give itself away');
});

test('hands only show votes the player is allowed to see', () => {
  const body = world.slice(world.indexOf('syncHands(state) {'), world.indexOf('setSpotlight(id'));
  assert.ok(body.includes('nom.locked?.[id] || id === this.myId'), 'during a vote: only revealed hands, and your own');
  assert.ok(body.includes('last.voters'), 'after the count: the YES voters');
});

test('the nominee gets the trial glow (no cone to hide them); last words keep the cone', () => {
  assert.ok(main.includes("world.setSpotlight(state.nomination?.nominee || null, 'trial')"));
  assert.ok(main.includes("world.setSpotlight(state.lastWords?.id || null, 'words')"));
});

test('the reveal says who lied about their role', () => {
  assert.ok(reveal.includes('They claimed'));
  assert.ok(reveal.includes('LIAR'));
});

test('claims are public: every player and spectator sees everyone\'s claim', () => {
  assert.ok(Game, 'engine exports Game');
  const engine = read('server/engine.js');
  assert.ok(/claims: this\.claims/.test(engine), 'the state sent to players carries the claims');
});
