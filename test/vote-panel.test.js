// Round 8: the vote panel shows, not tells. "☝️ Nominator ➜ Nominee" in big letters, one dot per
// voter (white = voted, ✋ = a YES revealed in the count), the YES count to reach, a big score on
// the result, and toasts that queue under the panel instead of covering it. Run with: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const vote = read('public/js/ui/vote.js');
const main = read('public/js/main.js');
const css = read('public/css/report.css');

test('a dot per voter and the YES count, instead of a sentence', () => {
  assert.ok(vote.includes('function voteMeter('));
  assert.ok(!vote.includes('have voted · needs'), 'the old sentence is gone (it is the tooltip now)');
  assert.ok(/vm-dot \$\{kind\}/.test(vote));
  // a hand only shows once the count has revealed that vote, so nobody's YES leaks early
  assert.ok(/const shown = counting && nom\.locked\?\.\[p\.id\]/.test(vote));
});

test('the result is a big score, and YES voters are chips', () => {
  assert.ok(vote.includes("className: `vote-score ${last.result}`"));
  assert.ok(vote.includes("className: 'yes-chips'"));
});

test('toasts stay out of the way of the vote panel', () => {
  assert.ok(vote.includes('function keepToastsClear('));
  assert.ok(/body\.vote-open \.toasts\s*\{[^}]*var\(--vote-bottom/.test(css));
  assert.ok(!/\['nominate', 'vote'/.test(main), 'no separate toast for a nomination');
});
