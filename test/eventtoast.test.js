// Round 12: door / lock / whisper notices are picture toasts (doors.js eventToast): icon chips, a room or name
// chip and the K keycap; the sentence only rides along for screen readers. Short chat-log evidence lines.
// The knock and whisper-invite cards show player tokens. Plus the round-12 docs section. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('doors.js exports eventToast and the chips; social.js and main.js onBlocked use it', () => {
  const doors = read('public/js/ui/doors.js');
  for (const x of ['export function eventToast(', 'export const roomChip', 'export const nameChip', 'export const roomName']) assert.ok(doors.includes(x), x);
  assert.ok(doors.includes("import { playerToken } from './tokens.js';"));
  assert.ok(!/from '\.\/rooms\.js'/.test(doors), 'no import cycle through rooms.js');
  const social = read('public/js/ui/social.js');
  assert.ok(social.includes("from './doors.js';"));
  assert.ok((social.match(/eventToast\(/g) || []).length >= 3);
  assert.ok(!social.includes('ROOMS'), 'the stray ROOMS import is gone');
  const main = read('public/js/main.js');
  const at = main.indexOf('onBlocked:');
  const blocked = main.slice(at, main.indexOf('\n    on', at + 10)); // up to the next callback
  assert.ok(blocked.includes('eventToast('));
  assert.ok(!/\btoast\(/.test(blocked.replace(/eventToast\(/g, '')));
});

test('no plain toast() carries a "Press K" sentence any more', () => {
  for (const f of ['public/js/ui/doors.js', 'public/js/ui/social.js', 'public/js/main.js']) {
    const src = read(f);
    for (const m of src.matchAll(/(?<![A-Za-z])toast\(([^\n]*)/g)) assert.ok(!m[1].includes('Press K'), `${f}: ${m[0]}`);
  }
});

test('the chat-log door lines are short evidence (under 40 characters without the ${} parts)', () => {
  const doors = read('public/js/ui/doors.js');
  const lines = [...doors.matchAll(/systemLine\(`([^`]*)`\)/g)].map((m) => m[1]);
  assert.ok(lines.length >= 4, lines.join(' | '));
  for (const l of lines) assert.ok(l.replace(/\$\{[^}]*\}/g, '').length < 40, l);
  const social = read('public/js/ui/social.js');
  for (const m of social.matchAll(/systemLine\(`([^`]*)`\)/g)) assert.ok(m[1].replace(/\$\{[^}]*\}/g, '').length < 40, m[1]);
});

test('eventToast takes no viewer or role data; the knock card is a picture row', () => {
  const doors = read('public/js/ui/doors.js');
  const body = doors.slice(doors.indexOf('export function eventToast('), doors.indexOf('// The nearest private door'));
  assert.ok(body.length > 50);
  assert.ok(!/store|\.you\b|role|team/.test(body), body);
  assert.ok(body.includes("'ev-sr'"), 'the sentence for screen readers');
  assert.ok(body.includes('isTouch()'), '👆 on phones');
  const card = doors.slice(doors.indexOf('function renderKnocks()'), doors.indexOf('function pruneKnocks()'));
  assert.ok(card.includes('playerToken(') && card.includes("'✔ 🚪'") && card.includes("'aria-label': 'Let in'"));
  const social = read('public/js/ui/social.js');
  const invite = social.slice(social.indexOf('function showInvite('), social.indexOf('// Claims'));
  assert.ok(invite.includes('playerToken(') && invite.includes("'✔ 💬'"));
});

test('the round-12 door toast CSS section', () => {
  const css = read('public/css/report.css');
  const start = css.indexOf('/* ---------- Round 12: door / lock / whisper toasts');
  assert.ok(start > 0);
  const sec = css.slice(start);
  for (const x of ['.ev-toast', 'kbd.ev-key', '.ev-sr', '.knock-row > .ptok', 'prefers-reduced-motion', 'text-transform: none']) assert.ok(sec.includes(x), x);
  assert.ok(!sec.includes('infinite'));
});

test('docs: one section 9l after 9k and before 9b, with the four round-12 features and the hidden-info audit', () => {
  const doc = read('docs/GAME_DESIGN.md');
  assert.strictEqual(doc.split('## 9l.').length, 2, 'only one 9l');
  const at = doc.indexOf('## 9l. Menus and dialogs');
  assert.ok(at > doc.indexOf('## 9k.') && doc.indexOf('## 9k.') > 0);
  assert.ok(at < doc.indexOf('## 9b.'));
  const sec = doc.slice(at, doc.indexOf('\n## ', at + 5));
  for (const h of ['### 🗒️ The notebook', '### 📜 The role card tabs', '### 🔮 Bet and last chances', '### 🔒 Doors and whispers', '### 🔒 Hidden-info audit']) assert.ok(sec.includes(h), h);
  for (const k of ['roletiles.js', 'lastchance.js', 'eventToast', 'demonWho']) assert.ok(sec.includes(k), k);
});
