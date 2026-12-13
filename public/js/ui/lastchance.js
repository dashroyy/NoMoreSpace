// Round 12: the pieces the "last chance" cards share (the Clown's pie and the Stargazer's point in wish.js,
// the black envelope in offer.js, the Jackpot's wheel in jackpot.js) and the ghosts' 🔮 bet (party.js):
//   - a draining ring (the shared `.dial` from report.css) instead of a sentence timer
//   - an equation row of pictures (🥧 ➜ token) instead of a paragraph
//   - tap-to-read chips: the full sentence is the chip's tooltip, and a tap writes it under the chips
// No imports on purpose (callers pass in el), so node tests can load it, and it reads no game state at all:
// every value comes in as an argument, and only public things (until, pace, the ghost's own bet) are passed.

// How long each last chance lasts at normal pace, in seconds.
// Mirrors server/engine.js dur() (wish 40, offer 60, jackpot 30); test/lastchance.test.js keeps them equal.
export const LAST_CHANCE_S = { wish: 40, offer: 60, jackpot: 30 };

// The clock for one card. until = the server's deadline (null until its first tick), now = serverNow(),
// pace = the public game pace, seen = the biggest total this card has shown (so a reconnect or a pace
// change never pushes the ring over 100%).
export function lcClock(kind, until, now, pace = 1, seen = 0) {
  if (until == null) return null;
  const left = Math.max(0, until - now);
  const total = Math.max((LAST_CHANCE_S[kind] || 0) * 1000 * (pace || 1), seen || 0, left);
  const p = total ? Math.round((left / total) * 1000) / 1000 : 0;
  return { left, total, p, secs: Math.ceil(left / 1000), low: left < 10000 };
}

// The ghost's "change your bet" allowance: the first bet is free, then one change a day (engine.js predict()).
export function betChange(current, day) {
  if (!current) return { label: '0/1', used: false, tip: 'Your first bet is free. After that you can change it once a day.' };
  if (current.changedDay === day) return { label: '1/1', used: true, tip: 'You already changed your bet today.' };
  return { label: '0/1', used: false, tip: 'You can change your bet once a day.' };
}

const OPS = new Set(['➜', '=', '+']);

// One picture sentence: parts are strings (➜ = + are operators) or DOM nodes (a playerToken), kept as they are.
export function eqRow(el, parts, { tip = '', tone = '' } = {}) {
  return el('div', { className: `lc-eq${tone ? ` lc-${tone}` : ''}`, title: tip || null, 'aria-label': tip || null },
    ...parts.filter((x) => x != null && x !== '').map((x) => (typeof x === 'string'
      ? el('span', { className: OPS.has(x) ? 'lc-op' : 'lc-term' }, x)
      : x)));
}

// The ring: a badge for what happens at zero (🎲 a random pick, ✋ a refusal, ❤️ live) and the seconds left.
export function lcDial(el, badge, tip, id = null) {
  return el('div', { className: 'dial lc-dial', id, title: tip, 'aria-label': tip, style: { '--p': 1 }, hidden: true },
    el('span', { className: 'lc-badge' }, badge),
    el('b', { className: 'lc-secs' }, ''));
}

// Repaint the ring from an lcClock() result (hidden while the server has not started the clock yet).
export function paintDial(node, c, paused = false) {
  if (!node) return;
  node.hidden = !c;
  if (!c) return;
  node.style.setProperty('--p', String(c.p));
  const secs = node.querySelector('.lc-secs');
  if (secs) secs.textContent = String(c.secs);
  node.classList.toggle('low', !!c.low);
  node.classList.toggle('paused', !!paused);
}

// Tap-to-read chips: [div.lc-chips, div.lc-say]. Each chip is { text, tip, className?, open?, onToggle? }.
// The tip is the chip's tooltip; a tap writes it into the say box (tap again to hide it). `open` shows it
// from the start (so a card that is rebuilt can keep it open) and onToggle(open) hears every change.
export function sayChips(el, chips) {
  const say = el('div', { className: 'lc-say', 'aria-live': 'polite' });
  let shown = null;
  const show = (chip, btn, on) => {
    shown = on ? chip : null;
    say.textContent = on ? chip.tip : '';
    for (const b of row.children) b.setAttribute('aria-expanded', String(on && b === btn));
  };
  const row = el('div', { className: 'lc-chips' }, ...chips.map((chip) => {
    const btn = el('button', {
      type: 'button', className: `lc-chip${chip.className ? ` ${chip.className}` : ''}`, title: chip.tip, 'aria-expanded': 'false',
      onclick: () => {
        const on = shown !== chip;
        show(chip, btn, on);
        for (const c of chips) c.onToggle?.(on && c === chip);
      },
    }, chip.text);
    return btn;
  }));
  const open = chips.findIndex((c) => c.open);
  if (open >= 0) show(chips[open], row.children[open], true);
  return [row, say];
}
