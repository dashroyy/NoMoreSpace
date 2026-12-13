// Round 12: the notebook (R → 🗒️) is pictures. Each row is a player token, a big role button that opens the shared
// role tiles (roletiles.js) under that row, ONE trust face you tap to cycle ❔ → 😇 → 😈 → ❔, and a ✏️ note. The
// seat badges on the bridge table are bigger. It only ever reads public data, and nothing leaves this browser.
// Also: Enter on a focused button inside the role card or a dialog clicks it (the chat no longer grabs it).
// Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('Enter on a button in the role card or a dialog is not grabbed by the chat', () => {
  const chat = read('public/js/ui/chat.js');
  const line = chat.split('\n').find((l) => l.includes("e.key === 'Enter'") && l.includes('closest'));
  assert.ok(line, 'found the chat Enter handler');
  for (const id of ['#modal', '#wish', '#offer', '#jackpot']) assert.ok(line.includes(id), id);
});
