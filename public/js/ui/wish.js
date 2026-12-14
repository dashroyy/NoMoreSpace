// 🥧 The Clown's last pie. When a Clown dies they get one more act: pick a
// living player and throw a pie at them. If the pie lands on an infiltrator,
// the crew loses! (A Clown who dithers throws it at random.)
// 🌠 The Stargazer's point works the same way: if they point at a GOOD player, that player dies.
// Round 12: pictures. 🥧 ➜ (token), two outcome rows (the same for every target: nothing hints at anyone's
// team), a ❔ chip for the old paragraph, token pick buttons and a draining 🎲 ring.
import { $, el, clear, problem } from '../util.js';
import { store, send, serverNow, player } from '../store.js';
import { sfx } from '../audio.js';
import { playerToken } from './tokens.js';
import { eqRow, lcClock, lcDial, paintDial, sayChips } from './lastchance.js';

let picked = null;
let shownKey = '';
let whyOpen = false; // the ❔ sentence stays open when the card is rebuilt on a pick
let seen = 0; // the biggest whole the ring has shown (so it never jumps back to full)
let lastC = null; // the last clock painted (held while the game is paused)

export function initWish() {
  setInterval(update, 400);
}

function update() {
  const box = $('wish');
  const wish = store.state?.you?.wish;
  if (!box) return;
  if (!wish) {
    box.hidden = true;
    picked = null;
    shownKey = '';
    whyOpen = false;
    seen = 0;
    lastC = null;
    return;
  }
  const state = store.state;
  const options = state.players.filter((p) => p.alive && p.id !== state.you.id);
  const star = wish.role === 'stargazer';
  const key = JSON.stringify([options.map((p) => p.id), picked]);
  if (key !== shownKey) {
    // keep the keyboard on the same pick (or the throw button) across the rebuild
    const had = document.activeElement?.closest?.('#wish') ? document.activeElement : null;
    const hadPick = had?.dataset?.id || null;
    const hadMain = !!had?.classList.contains('primary');
    if (!shownKey) whyOpen = false; // a fresh card starts with the sentence closed
    shownKey = key;
    sfx(box.hidden ? 'chime' : 'click');
    const icon = star ? '🌠' : '🥧';
    const target = picked ? options.find((p) => p.id === picked) : null;
    const outs = star
      ? [[['🛡️', '➜', '💀'], 'bad', 'If they are GOOD, they die.'], [['😈', '➜', '🤷'], 'ok', 'Pick who you think is evil.']]
      : [[['😈', '➜', '🏆😈'], 'bad', 'If the pie lands on an infiltrator, the crew loses.'], [['🛡️', '➜', '👍'], 'ok', 'Pick a player you are sure is good.']];
    const why = star
      ? 'Point at someone. If they are GOOD, they die. Pick who you think is evil. If the 🎲 ring runs out, the stars choose a random player.'
      : 'One last act: throw a pie at someone. If the pie lands on an infiltrator, the crew loses. Pick a player you are sure is good. If the 🎲 ring runs out, the pie flies at a random player.';
    clear(box,
      el('div', { className: 'wish-card' },
        el('div', { className: 'wish-ico' }, icon),
        el('h2', { title: star ? 'You were the Stargazer!' : 'You were the Clown!' }, star ? '🌠 Stargazer' : '🎈 Clown'),
        eqRow(el, [icon, '➜', target ? playerToken(target) : '❔'], { tip: why }),
        el('div', { className: 'lc-outs' }, ...outs.map(([parts, tone, tip]) => eqRow(el, parts, { tip, tone }))),
        ...sayChips(el, [{ text: '❔', tip: why, open: whyOpen, onToggle: (on) => (whyOpen = on) }]),
        el('div', { className: 'wish-list' }, ...options.map((p) => el('button', {
          type: 'button', className: `wish-pick ${picked === p.id ? 'chosen' : ''}`, title: p.name, dataset: { id: p.id }, 'aria-pressed': String(picked === p.id),
          onclick: () => {
            picked = p.id;
            update();
          },
        }, playerToken(p)))),
        el('button', {
          type: 'button', className: 'primary big', disabled: !picked, title: target ? `${star ? 'Point at' : 'Throw it at'} ${target.name}!` : 'Pick someone first',
          onclick: () => {
            const t = picked;
            send('wish', { target: t }).then(() => sfx('pop')).catch((e) => problem(e.message));
          },
        }, target ? `${icon} ➜ ${target.name}` : '👆 ❔'),
        lcDial(el, '🎲', `${star ? 'The stars choose' : 'The pie flies at'} a random player when this runs out.`, 'wish-dial'),
      ),
    );
    box.hidden = false;
    if (hadPick) box.querySelector(`.wish-pick[data-id="${CSS.escape(hadPick)}"]`)?.focus({ preventScroll: true });
    else if (hadMain) box.querySelector('button.primary')?.focus({ preventScroll: true });
  }
  // a paused game freezes the ring (the server moves the deadline on by the pause when it resumes)
  if (!store.state.paused || !lastC) lastC = lcClock('wish', wish.until, (store.state.paused && store.state.pausedAt) || serverNow(), store.state.pace, seen);
  seen = lastC?.total || seen;
  paintDial($('wish-dial'), lastC, store.state.paused);
}
