// Star Critters: the screens round the match: home, the lobby, and the results. The 3D meadow sits behind them all.
import { store, socket, send, onState, saved, loadData, SEAT_KEY } from './net.js';
import * as S from './sound.js';
import * as W from './scene.js';
import { initGame, render, clearGame, powerText } from './game.js';
import { initDex, openDex, dexOpen } from './dex.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const screens = { home: $('#screen-home'), lobby: $('#screen-lobby'), game: $('#screen-game'), results: $('#screen-results'), dex: $('#screen-dex') };
let shown = null;
let D = null;

function show(name) {
  if (shown === name) return;
  shown = name;
  for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
  document.body.dataset.screen = name;
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3000);
}

async function attempt(fn) {
  try {
    S.unlock();
    S.sfx('click');
    return await fn();
  } catch (err) {
    toast(err.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------
function renderHome() {
  const joinCode = (new URLSearchParams(location.search).get('join') || '').toUpperCase().slice(0, 4);
  const parade = ['lion', 'chick', 'panda', 'fox', 'penguin', 'bee', 'elephant'].map((id) => D.byId[id]);
  screens.home.innerHTML = `
    <a class="back" href="/">← Arcade</a>
    <div class="home">
      <header class="logo">
        <div class="parade">${parade.map((c, i) => `<img src="${W.portrait(c)}" alt="" style="--i:${i}" />`).join('')}</div>
        <h1><span class="l1">STAR</span><span class="l2">CRITTERS</span></h1>
        <p class="tag">Collect · Evolve · Battle</p>
      </header>
      <div class="home-card">
        <label class="name"><span>Trainer name</span><input id="name" maxlength="16" autocomplete="nickname" value="${esc(saved.get('name', ''))}" placeholder="Trainer" /></label>
        <div class="actions">
          <button id="practice" class="btn big sun">▶ Play vs robots</button>
          <button id="create" class="btn big berry">🎉 Create a match</button>
        </div>
        <form id="join" class="join">
          <input id="code" maxlength="4" placeholder="CODE" value="${esc(joinCode)}" autocomplete="off" spellcheck="false" />
          <button class="btn sky">Join</button>
        </form>
        <div class="home-links"><button id="howto" class="link">❓ How to play</button><button id="dexbtn" class="link">📖 Critterdex</button></div>
      </div>
    </div>`;
  const name = () => {
    const n = $('#name').value.trim();
    saved.set('name', n);
    return n || 'Trainer';
  };
  $('#practice').addEventListener('click', () => attempt(() => send('create', { name: name(), practice: true, bots: 7 })));
  $('#create').addEventListener('click', () => attempt(() => send('create', { name: name() })));
  $('#join').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $('#code').value.trim().toUpperCase();
    if (code.length !== 4) return toast('Codes are 4 letters.');
    attempt(() => send('join', { code, name: name(), token: saved.get('token.' + code) }));
  });
  $('#howto').addEventListener('click', howTo);
  $('#dexbtn').addEventListener('click', () => {
    S.unlock();
    show('dex');
    openDex();
  });
}

function howTo() {
  const m = $('#modal');
  m.hidden = false;
  const wheel = Object.values(D.types)
    .map((t) => `<span class="w-step" style="--c:${t.color}">${t.icon}</span>`)
    .join('<span class="w-arrow">▶</span>');
  m.innerHTML = `<div class="sheet" role="dialog" aria-label="How to play">
    <button class="x" aria-label="Close">✕</button>
    <h2>How to play</h2>
    <div class="steps">
      <div><span class="bigicon">🛒</span><b>Buy critters</b><span>Click a card in the shop. Gold comes every round.</span></div>
      <div><span class="bigicon">🖐️</span><b>Drag them out</b><span>From the bench onto the field. Your level is how many fit.</span></div>
      <div><span class="bigicon">⭐⭐</span><b>Three evolve</b><span>3 of the same become a bigger, stronger one. 3 of those: ⭐⭐⭐</span></div>
      <div><span class="bigicon">⚔️</span><b>They fight</b><span>By themselves, against another trainer. Losers lose ❤️.</span></div>
      <div><span class="bigicon">🔥🛡️</span><b>Team bonuses</b><span>2 or 4 of an element or a job give the team a boost.</span></div>
      <div><span class="bigicon">🎁</span><b>Treats</b><span>Every few rounds pick one: gold, buffs, charms…</span></div>
      <div><span class="bigicon">🍓🧣</span><b>Items</b><span>Wild critters and Gym Leaders drop them. Drag one onto a critter (2 each).</span></div>
      <div><span class="bigicon">🏆</span><b>Last one standing</b><span>Wins. Interest: every 10 gold saved pays 1 more.</span></div>
    </div>
    <h3>Elements</h3>
    <div class="wheel">${wheel}<span class="w-arrow">▶</span><span class="w-step" style="--c:${D.types.blaze.color}">🔥</span></div>
    <p class="hint">Each element hits the next one 50% harder. Sell by dragging a critter onto the shop. Keys: D reroll, F buy XP.</p>
  </div>`;
  const close = () => (m.hidden = true);
  $('.x', m).addEventListener('click', close);
  m.addEventListener('click', (e) => e.target === m && close(), { once: true });
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------
function renderLobby(st) {
  const isHost = st.you?.isHost;
  const link = `${location.origin}/critters?join=${st.code}`;
  const seats = [];
  for (const p of st.players)
    seats.push(`<div class="seat${p.id === store.me ? ' me' : ''}${p.connected || p.isBot ? '' : ' away'}">
      <span class="seat-face">${p.isBot ? '🤖' : '🧢'}</span><span class="seat-name">${esc(p.name)}</span>
      <span class="seat-tag">${p.id === st.hostId ? '👑' : ''}</span>
      ${isHost && p.isBot ? `<button class="kick" data-kick="${p.id}" aria-label="Remove robot">✕</button>` : ''}</div>`);
  for (let i = st.players.length; i < D.maxPlayers; i++) seats.push(`<div class="seat empty">${isHost && i === st.players.length ? '<button id="addbot" class="addbot">＋ 🤖</button>' : ''}</div>`);
  screens.lobby.innerHTML = `
    <button class="back" id="leave">← Leave</button>
    <div class="lobby">
      <div class="lobby-top">
        <div class="code-box"><div class="code-label">Match code</div><div class="code">${esc(st.code)}</div><button class="btn small sky" id="copy">🔗 Copy link</button></div>
        <img class="qr" src="/qr.svg?code=${esc(st.code)}&game=critters" alt="QR code to join" width="140" height="140" />
      </div>
      <div class="seats">${seats.join('')}</div>
      <div class="lobby-go">${isHost ? '<button id="start" class="btn huge sun">▶ START</button>' : '<div class="wait">Waiting for the host to start…</div>'}</div>
    </div>`;
  $('#leave').addEventListener('click', leave);
  $('#copy').addEventListener('click', () => navigator.clipboard?.writeText(link).then(() => toast('Link copied!'), () => toast(link)));
  $('#addbot')?.addEventListener('click', () => attempt(() => send('add-bot')));
  $('#start')?.addEventListener('click', () => attempt(() => send('start')));
  screens.lobby.querySelectorAll('[data-kick]').forEach((b) => b.addEventListener('click', () => attempt(() => send('remove-bot', { id: b.dataset.kick }))));
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------
function renderResults(st) {
  const res = st.results || [];
  const isHost = st.you?.isHost;
  const mine = res.find((r) => r.id === store.me);
  screens.results.innerHTML = `
    <div class="results">
      <h2 class="res-title">${mine && mine.place === 1 ? '🏆 CHAMPION! 🏆' : mine ? `You came #${mine.place}` : 'Final standings'}</h2>
      <ol class="standings">${res
        .map(
          (r) => `<li class="${r.id === store.me ? 'me' : ''} p${r.place}" style="--d:${r.place}">
        <span class="st-place">${r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : r.place === 3 ? '🥉' : `#${r.place}`}</span>
        <span class="st-face">${D.trainers[r.trainer]?.icon || '🧢'}</span>
        <span class="st-name">${esc(r.name)}</span>
        <span class="st-team">${r.board.map((u) => `<span class="st-u"><img src="${W.portrait(D.byId[u.id])}" alt="" /><b>${'★'.repeat(u.star)}</b></span>`).join('')}</span>
      </li>`,
        )
        .join('')}</ol>
      <div class="res-actions">
        ${isHost ? '<button id="again" class="btn big sun">▶ Play again</button><button id="tolobby" class="btn big sky">👥 Lobby</button>' : '<div class="wait">Waiting for the host…</div>'}
        <button id="home" class="btn big ghost">🏠 Home</button>
      </div>
    </div>`;
  $('#again')?.addEventListener('click', () =>
    attempt(async () => {
      await send('rematch');
      await send('start');
    }),
  );
  $('#tolobby')?.addEventListener('click', () => attempt(() => send('rematch')));
  $('#home').addEventListener('click', leave);
}

// ---------------------------------------------------------------------------
// Following the server
// ---------------------------------------------------------------------------
let lobbyKey = '';
let resultsKey = '';
function onStateChange(st) {
  if (st.phase === 'lobby') {
    clearGame();
    const key = JSON.stringify([st.players.map((p) => [p.id, p.name, p.connected]), st.hostId, st.you?.isHost]);
    if (key !== lobbyKey || shown !== 'lobby') {
      lobbyKey = key;
      renderLobby(st);
    }
    show('lobby');
  } else if (st.phase === 'ended') {
    const key = JSON.stringify([st.results, st.hostId]);
    if (key !== resultsKey || shown !== 'results') {
      resultsKey = key;
      renderResults(st);
      S.sfx('win');
    }
    clearGame();
    show('results');
  } else {
    lobbyKey = '';
    resultsKey = '';
    show('game');
    render(st);
  }
}

function leave() {
  send('leave').catch(() => {});
  try {
    localStorage.removeItem(SEAT_KEY);
  } catch {
    /* fine */
  }
  store.state = null;
  store.code = null;
  clearGame();
  history.replaceState(null, '', '/critters');
  renderHome();
  show('home');
}

socket.on('problem', (msg) => toast(msg));
socket.on('server-restart', ({ in: s }) => toast(`The server restarts in ${s} s`));
socket.on('connect', () => {
  const code = store.code;
  if (code) send('join', { code, token: saved.get('token.' + code), name: saved.get('name', '') }).catch(() => {});
});

async function boot() {
  D = await loadData();
  await W.initScene($('#stage'), $('#labels'), D);
  W.makeAllPortraits(D.critters);
  initGame({ data: D, toast });
  initDex({
    data: D,
    el: screens.dex,
    close: () => {
      renderHome();
      show('home');
    },
  });
  onState(onStateChange);
  renderHome();
  show('home');
  $('#loading').classList.add('gone');
  // back from the arcade's "return to your match" link: take the seat again without asking
  const code = (new URLSearchParams(location.search).get('join') || '').toUpperCase();
  const token = code && saved.get('token.' + code);
  if (token) send('join', { code, token, name: saved.get('name', '') }).catch(() => {});
  if (store.state) onStateChange(store.state);
}
boot().catch((err) => {
  console.error(err);
  $('#loading').textContent = 'Something went wrong loading the meadow. Try reloading.';
});

const mute = $('#mute');
const paintMute = () => (mute.textContent = S.isMuted() ? '🔇' : '🔊');
paintMute();
mute.addEventListener('click', () => {
  S.unlock();
  S.setMuted(!S.isMuted());
  paintMute();
});
document.querySelectorAll('[data-emote]').forEach((b) => b.addEventListener('click', () => send('emote', { emote: b.dataset.emote }).catch(() => {})));
$('#quit').addEventListener('click', () => {
  if (confirm('Leave this match? A robot will take over your team.')) leave();
});
void powerText;
