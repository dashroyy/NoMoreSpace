// Last words: the airlocked player's token inside a big ring that drains with the server clock
// (it freezes on pause and refills on +time). Everyone sees the same ring; only the speaker also
// gets a "🎤 Your turn!" button that opens the chat (a tap, so a phone may show its keyboard).
// Uses only public state: who is speaking and the phase clock.
import { $, el, isTouch } from '../util.js';
import { store, player, serverNow } from '../store.js';
import { playerToken } from './tokens.js';

let key = null;
let total = 0;
let tick = 0;

function openChat() {
  $('chat').classList.remove('collapsed');
  $('chat-input').focus();
}

export function renderLastWords(state) {
  const lw = state.phase === 'lastwords' ? state.lastWords : null;
  const k = lw ? `${state.code}:${state.day}:${lw.id}` : null;
  if (k !== key) {
    key = k;
    total = 0;
    clearInterval(tick);
    document.getElementById('lw-ring')?.remove();
    if (!lw) return;
    build(state, lw);
  }
  if (lw) paint(state); // every state: picks up a pause or added time
}

function build(state, lw) {
  const p = player(lw.id);
  const mine = lw.id === state.you?.id;
  const box = el('div', { id: 'lw-ring', className: `lw-ring${mine ? ' mine' : ''}`, title: mine ? 'Your last words: type in the chat, everyone sees it big' : `${p?.name || '?'} gets last words`, 'aria-live': 'polite' },
    el('div', { className: 'dial lw-dial', style: { '--p': 1 } }, playerToken(p, { badge: '🎤' })),
    mine ? el('button', { type: 'button', className: 'lw-you', title: 'Type in the chat: everyone sees it big', onclick: openChat }, '🎤 Your turn!') : null);
  document.body.append(box);
  tick = setInterval(() => store.state && paint(store.state), 100);
  // desktop only: put the cursor in the chat box (no phone keyboard popping up by itself)
  if (mine && !isTouch() && $('modal').hidden && !document.activeElement?.closest?.('input, textarea, select')) openChat();
}

function paint(state) {
  const left = state.paused ? (state.pausedRemaining || 0) : Math.max(0, (state.phaseEndsAt || 0) - serverNow());
  // the whole length from the phase start (so a reconnect mid-way shows the time already used), growing with +time
  const whole = state.phaseStartedAt && state.phaseEndsAt ? state.phaseEndsAt - state.phaseStartedAt : 0;
  total = Math.max(total, left, whole);
  const box = $('lw-ring');
  if (!box || !total) return;
  box.querySelector('.lw-dial').style.setProperty('--p', (left / total).toFixed(3));
  box.classList.toggle('low', left < 5000);
  box.classList.toggle('paused', !!state.paused);
}
