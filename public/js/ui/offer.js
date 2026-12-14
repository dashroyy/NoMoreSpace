// ✉️ The Recruiter's black envelope (Citadel of Traitors). A guest who is offered a place
// among the Traitors has one minute to accept or refuse. Nobody else sees this screen.
// Round 12: pictures. 🗡️ TRAITOR?, two buttons that are their own equations, a ❔ chip for the
// old paragraph, and a draining ✋ ring (no answer = a refusal).
import { $, el, clear, problem } from '../util.js';
import { store, send, serverNow } from '../store.js';
import { sfx } from '../audio.js';
import { lcClock, lcDial, paintDial, sayChips } from './lastchance.js';

let shown = false;
let seen = 0; // the biggest whole the ring has shown
let lastC = null; // the last clock painted (held while the game is paused)

export function initOffer() {
  setInterval(update, 400);
}

function answer(accept) {
  send('offer', { accept }).then(() => sfx(accept ? 'doom' : 'chime')).catch((e) => problem(e.message));
}

const WHY = 'Somebody has slid an offer under your door: join the Traitors. If you accept, you become a Traitor and learn who the others are. If you refuse, nothing happens... but the Traitors will remember. If the ✋ ring runs out, that counts as a refusal.';

function update() {
  const box = $('offer');
  const offer = store.state?.you?.offer;
  if (!box) return;
  if (!offer) {
    box.hidden = true;
    shown = false;
    seen = 0;
    lastC = null;
    return;
  }
  if (!shown) {
    shown = true;
    sfx('whisper');
    clear(box,
      el('div', { className: 'wish-card' },
        el('div', { className: 'wish-ico' }, '✉️'),
        el('h2', { title: 'A black envelope…' }, '🗡️ TRAITOR?'),
        ...sayChips(el, [{ text: '❔', tip: WHY }]),
        el('div', { className: 'wish-list' },
          el('button', { type: 'button', className: 'primary big offer-btn', title: 'Accept: you become a Traitor and learn who the others are.', onclick: () => answer(true) }, '✅ ➜ 🗡️ 👀'),
          el('button', { type: 'button', className: 'big offer-btn', title: 'Refuse: nothing happens... but the Traitors will remember.', onclick: () => answer(false) }, '✋ ➜ 🛡️'),
        ),
        lcDial(el, '✋', 'No answer in time counts as a refusal.', 'offer-dial'),
      ),
    );
    box.hidden = false;
  }
  // a paused game freezes the ring (the server moves the deadline on by the pause when it resumes)
  if (!store.state.paused || !lastC) lastC = lcClock('offer', offer.until, (store.state.paused && store.state.pausedAt) || serverNow(), store.state.pace, seen);
  seen = lastC?.total || seen;
  paintDial($('offer-dial'), lastC, store.state.paused);
}
