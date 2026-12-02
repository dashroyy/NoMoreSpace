// The Emojii Game 2. The screens around the match: home (pick a hero, play), the lobby, and the results.
/* global EmojiRules */
import { store, socket, send, onState, saved, player } from './net.js';
import * as S from './sound.js';
import { initGame, startGame, stopGame, gameRunning, sync } from './game.js';

const R = EmojiRules;
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const screens = { home: $('#screen-home'), lobby: $('#screen-lobby'), game: $('#screen-game'), results: $('#screen-results') };
let hero = R.HEROES[saved.get('hero')] ? saved.get('hero') : 'classic';
let length = saved.get('length') === 'quick' ? 'quick' : 'full';
let shown = null;

function show(name) {
  if (shown === name) return;
  shown = name;
  for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
  document.body.dataset.screen = name;
  if (name === 'game') startGame();
  else {
    if (gameRunning()) stopGame();
    S.music('m1', name === 'results' ? 1.05 : 1); // the original game's tune on the menus
  }
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3200);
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
// Heroes
// ---------------------------------------------------------------------------
function heroCard(id, { small = false } = {}) {
  const h = R.HEROES[id];
  const w = R.WEAPONS[h.weapon];
  return `<button class="hero${small ? ' small' : ''}${id === hero ? ' on' : ''}" data-hero="${id}" aria-pressed="${id === hero}">
    <span class="hero-face">${h.icon}</span>
    <span class="hero-name">${esc(h.name)}</span>
    ${small ? '' : `<span class="hero-stats"><span title="Hearts">${'❤️'.repeat(h.hearts)}</span></span>
    <span class="hero-kit"><span class="chip" title="${esc(w.name)}">${w.icon}</span>${h.also ? `<span class="chip" title="${esc(R.WEAPONS[h.also].name)}">${R.WEAPONS[h.also].icon}</span>` : ''}<span class="chip special" title="${esc(h.special.text)}">${h.special.icon}</span></span>
    <span class="hero-special">${esc(h.special.name)}</span>`}
  </button>`;
}

function bindHeroes(root) {
  root.querySelectorAll('[data-hero]').forEach((b) =>
    b.addEventListener('click', () => {
      hero = b.dataset.hero;
      saved.set('hero', hero);
      S.unlock();
      S.sfx('pick');
      root.querySelectorAll('[data-hero]').forEach((x) => {
        x.classList.toggle('on', x.dataset.hero === hero);
        x.setAttribute('aria-pressed', x.dataset.hero === hero);
      });
      const info = root.querySelector('.hero-info');
      if (info) info.innerHTML = heroInfo(hero);
      if (store.state && store.state.phase === 'lobby') send('hero', { hero }).catch(() => {});
    }),
  );
}

function heroInfo(id) {
  const h = R.HEROES[id];
  return `<span class="big">${h.special.icon}</span><span><b>${esc(h.special.name)}</b><br>${esc(h.special.text)}</span>`;
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------
function renderHome() {
  const params = new URLSearchParams(location.search);
  const joinCode = (params.get('join') || '').toUpperCase().slice(0, 4);
  screens.home.innerHTML = `
    <a class="back" href="/">← Arcade</a>
    <div class="home">
      <header class="logo" aria-label="The Emojii Game 2">
        <div class="orbit" aria-hidden="true"><span>💩</span><span>👋</span><span>🍆</span><span>💣</span><span>👾</span><span>😼</span></div>
        <div class="logo-face" aria-hidden="true">😀</div>
        <h1><span class="t1">THE EMOJII GAME</span><span class="t2">2</span></h1>
        ${Number(saved.get('best', 0)) ? `<div class="best">🏆 Best ${Number(saved.get('best', 0)).toLocaleString('en-US')}</div>` : ''}
      </header>
      <div class="home-card">
        <label class="name"><span>Your name</span><input id="name" maxlength="16" autocomplete="nickname" value="${esc(saved.get('name', ''))}" placeholder="Smiley" /></label>
        <div class="pick-title">Pick your hero</div>
        <div class="heroes">${R.HERO_IDS.map((id) => heroCard(id)).join('')}</div>
        <div class="hero-info">${heroInfo(hero)}</div>
        <div class="len">
          <button data-len="quick" class="${length === 'quick' ? 'on' : ''}">⚡ Quick · 3 rounds</button>
          <button data-len="full" class="${length === 'full' ? 'on' : ''}">🏆 Full · 6 rounds</button>
        </div>
        <div class="actions">
          <button id="practice" class="btn big yellow">▶ Play vs robots</button>
          <button id="create" class="btn big pink">🎉 Create a match</button>
        </div>
        <form id="join" class="join">
          <input id="code" maxlength="4" placeholder="CODE" value="${esc(joinCode)}" autocomplete="off" spellcheck="false" />
          <button class="btn blue">Join</button>
        </form>
        <button id="howto" class="link">❓ How to play</button>
      </div>
    </div>`;
  bindHeroes(screens.home);
  const name = () => {
    const n = $('#name').value.trim();
    saved.set('name', n);
    return n || 'Smiley';
  };
  screens.home.querySelectorAll('[data-len]').forEach((b) =>
    b.addEventListener('click', () => {
      length = b.dataset.len;
      saved.set('length', length);
      screens.home.querySelectorAll('[data-len]').forEach((x) => x.classList.toggle('on', x === b));
      S.sfx('click');
    }),
  );
  $('#practice').addEventListener('click', () => attempt(() => send('create', { name: name(), hero, practice: true, bots: 7, length })));
  $('#create').addEventListener('click', () =>
    attempt(async () => {
      await send('create', { name: name(), hero });
      await send('settings', { length }).catch(() => {});
    }),
  );
  $('#join').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $('#code').value.trim().toUpperCase();
    if (code.length !== 4) return toast('Codes are 4 letters.');
    attempt(() => send('join', { code, name: name(), hero, token: saved.get('token.' + code) }));
  });
  $('#howto').addEventListener('click', howTo);
  if (joinCode) $('#name').focus();
}

function howTo() {
  S.unlock();
  const m = $('#modal');
  m.hidden = false;
  m.innerHTML = `<div class="sheet" role="dialog" aria-label="How to play">
    <button class="x" aria-label="Close">✕</button>
    <h2>How to play</h2>
    <div class="steps">
      <div><span class="big">🖱️😀</span><b>Fly with the mouse</b><span>Your weapons fire by themselves.</span></div>
      <div><span class="big">💩🦠👾</span><b>Dodge and blast</b><span>Touch nothing. 3 hits and you're out.</span></div>
      <div><span class="big">💎⬆️</span><b>Level up</b><span>Gems give XP. Pick upgrades between rounds.</span></div>
      <div><span class="big">😼👑</span><b>Beat the boss</b><span>Every round ends with one.</span></div>
      <div><span class="big">🎁🎯</span><b>Sabotage</b><span>Power-ups and kill streaks send 💩💣🍆☁️ to other players. Click or Space to use.</span></div>
      <div><span class="big">🪙🛒</span><b>Shop</b><span>Press Q W E R T Y to buy (or fly down and hover).</span></div>
      <div><span class="big">🧙🛡️</span><b>Special</b><span>Right-click or Shift for your hero's ability.</span></div>
      <div><span class="big">🏆</span><b>Score wins</b><span>Survive, high-five 👋, knock players out ⭐. Don't get hit: points multiply up to ×5.</span></div>
    </div>
    <h3>Aim your attacks</h3>
    <div class="steps four">
      <div><span class="big">🎲</span><b>Random</b></div>
      <div><span class="big">👑</span><b>Leader</b></div>
      <div><span class="big">😤</span><b>Revenge</b><span>whoever hit you</span></div>
      <div><span class="big">🩹</span><b>Weakest</b><span>fewest hearts</span></div>
    </div>
    <p class="hint">⌨️ 1 2 3 pick upgrades · Q W E R T Y buy · Space power-up · Shift special · Tab target<br>Or click somebody's arena to aim at them. Each ⭐ knockout makes your attacks bigger.</p>
  </div>`;
  const close = () => (m.hidden = true);
  $('.x', m).addEventListener('click', close);
  m.addEventListener('click', (e) => e.target === m && close(), { once: true });
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------
function renderLobby(st) {
  const you = st.you || {};
  const isHost = you.isHost;
  const link = `${location.origin}/emoji?join=${st.code}`;
  const slots = [];
  for (const p of st.players) {
    const h = R.HEROES[p.hero] || R.HEROES.classic;
    slots.push(`<div class="seat${p.id === store.me ? ' me' : ''}${p.connected || p.isBot ? '' : ' away'}">
      <span class="seat-face">${h.icon}</span>
      <span class="seat-name">${esc(p.name)}</span>
      <span class="seat-tag">${p.id === st.hostId ? '👑' : p.isBot ? '🤖' : ''}</span>
      ${isHost && p.isBot ? `<button class="kick" data-kick="${p.id}" aria-label="Remove robot">✕</button>` : ''}
    </div>`);
  }
  for (let i = st.players.length; i < 12; i++) slots.push(`<div class="seat empty">${isHost && i === st.players.length ? '<button id="addbot" class="addbot">＋ 🤖</button>' : '<span class="seat-face dim">❔</span>'}</div>`);
  screens.lobby.innerHTML = `
    <button class="back" id="leave">← Leave</button>
    <div class="lobby">
      <div class="lobby-top">
        <div class="code-box">
          <div class="code-label">Match code</div>
          <div class="code">${esc(st.code)}</div>
          <button class="btn small blue" id="copy">🔗 Copy link</button>
        </div>
        <img class="qr" src="/qr.svg?code=${esc(st.code)}&game=emoji" alt="QR code to join" width="150" height="150" />
        <div class="lobby-len">
          ${['quick', 'full']
            .map((l) => `<button data-len="${l}" class="${st.settings.length === l ? 'on' : ''}" ${isHost ? '' : 'disabled'}>${l === 'quick' ? '⚡ Quick · 3' : '🏆 Full · 6'}</button>`)
            .join('')}
        </div>
      </div>
      <div class="mutators" aria-label="This match's twist">
        ${['random', 'none', ...R.MUTATOR_IDS]
          .map((id) => {
            const m = R.MUTATORS[id] || { icon: id === 'random' ? '🎲' : '🚫', name: id === 'random' ? 'Surprise' : 'No twist', text: '' };
            return `<button data-mut="${id}" class="mut${st.settings.mutator === id ? ' on' : ''}" ${isHost ? '' : 'disabled'} title="${esc(m.text)}"><span class="big">${m.icon}</span><span>${esc(m.name)}</span></button>`;
          })
          .join('')}
      </div>
      <div class="seats">${slots.join('')}</div>
      ${you.spectator ? '<div class="watching">👀 You are watching this match</div>' : `<div class="lobby-heroes">${R.HERO_IDS.map((id) => heroCard(id, { small: true })).join('')}</div>`}
      <div class="lobby-go">
        ${isHost ? `<button id="start" class="btn huge yellow">▶ START</button>` : '<div class="wait">Waiting for the host to start…</div>'}
      </div>
    </div>`;
  if (!you.spectator) {
    const meP = player(store.me);
    if (meP) hero = meP.hero;
    screens.lobby.querySelectorAll('[data-hero]').forEach((b) => b.classList.toggle('on', b.dataset.hero === hero));
    bindHeroes(screens.lobby);
  }
  $('#leave').addEventListener('click', leave);
  $('#copy').addEventListener('click', () => {
    navigator.clipboard?.writeText(link).then(() => toast('Link copied!'), () => toast(link));
  });
  $('#addbot')?.addEventListener('click', () => attempt(() => send('add-bot')));
  $('#start')?.addEventListener('click', () => attempt(() => send('start')));
  screens.lobby.querySelectorAll('[data-kick]').forEach((b) => b.addEventListener('click', () => attempt(() => send('remove-bot', { id: b.dataset.kick }))));
  screens.lobby.querySelectorAll('[data-len]').forEach((b) => b.addEventListener('click', () => attempt(() => send('settings', { length: b.dataset.len }))));
  screens.lobby.querySelectorAll('[data-mut]').forEach((b) => b.addEventListener('click', () => attempt(() => send('settings', { mutator: b.dataset.mut }))));
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------
function renderResults(st) {
  const res = st.results || [];
  const isHost = st.you?.isHost;
  const mine = res.find((r) => r.id === store.me);
  const podium = [res[1], res[0], res[2]].filter(Boolean);
  // your best score ever (on this device)
  const best = Number(saved.get('best', 0)) || 0;
  const newBest = mine && mine.score > best;
  if (newBest) saved.set('best', String(mine.score));
  screens.results.innerHTML = `
    <div class="results">
      <h2 class="res-title">${mine && mine.rank === 1 ? '🏆 YOU WIN! 🏆' : 'FINAL SCORES'}</h2>
      ${mine && mine.ascended ? `<div class="stone"><span class="stone-face">🗿</span><span class="stone-text">You have ascended,<br>you have become stone</span></div>` : ''}
      ${newBest ? `<div class="new-best">🎉 NEW BEST · ${mine.score.toLocaleString('en-US')}</div>` : ''}
      <div class="podium">
        ${podium
          .map(
            (r) => `<div class="step p${r.rank}${r.id === store.me ? ' me' : ''}">
          <span class="crown">${r.rank === 1 ? '👑' : r.rank === 2 ? '🥈' : '🥉'}</span>
          <span class="pod-face">${r.ascended ? '🗿' : R.HEROES[r.hero]?.icon || '😀'}</span>
          <span class="pod-name">${esc(r.name)}</span>
          <span class="pod-score">${r.score.toLocaleString('en-US')}</span>
          <span class="block">${r.rank}</span>
        </div>`,
          )
          .join('')}
      </div>
      ${
        mine
          ? `<div class="mine">
        <span>#${mine.rank}</span>
        <span>💀 ${mine.kills}</span><span>🏆 ${mine.bosses}</span><span>⭐ ${mine.kos}</span><span>⬆️ ${mine.level}</span>${mine.bestMult > 1 ? `<span>✖️${mine.bestMult}</span>` : ''}${mine.ascended ? '<span>🗿</span>' : ''}
      </div>`
          : ''
      }
      <ol class="rest" start="4">${res
        .slice(3)
        .map((r) => `<li class="${r.id === store.me ? 'me' : ''}"><span>${R.HEROES[r.hero]?.icon || '😀'} ${esc(r.name)}</span><b>${r.score.toLocaleString('en-US')}</b></li>`)
        .join('')}</ol>
      <div class="res-actions">
        ${isHost ? '<button id="again" class="btn big yellow">▶ Play again</button><button id="tolobby" class="btn big blue">👥 Lobby</button>' : '<div class="wait">Waiting for the host…</div>'}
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
let lastLobbyKey = '';
let lastResultsKey = '';
onState((st) => {
  sync();
  if (st.phase === 'lobby') {
    const key = JSON.stringify([st.players.map((p) => [p.id, p.name, p.hero, p.connected]), st.settings, st.hostId, st.you]);
    if (key !== lastLobbyKey || shown !== 'lobby') {
      lastLobbyKey = key;
      renderLobby(st);
    }
    lastResultsKey = '';
    show('lobby');
  } else if (st.phase === 'ended') {
    const key = JSON.stringify([st.results, st.hostId]);
    if (key !== lastResultsKey || shown !== 'results') {
      lastResultsKey = key;
      renderResults(st);
      if (shown === 'game') S.sfx('chime');
    }
    show('results');
  } else {
    lastLobbyKey = '';
    show('game');
  }
});

function leave() {
  send('leave').catch(() => {});
  try {
    localStorage.removeItem('emo-seat');
  } catch {
    /* fine */
  }
  store.state = null;
  store.code = null;
  store.minis.clear();
  history.replaceState(null, '', '/emoji');
  renderHome();
  show('home');
}

socket.on('problem', (msg) => toast(msg));
socket.on('server-restart', ({ in: s }) => toast(`The server restarts in ${s} s`));
socket.on('connect', () => {
  // coming back after a blip: take our seat again
  const code = store.code;
  if (code) send('join', { code, token: saved.get('token.' + code), name: saved.get('name', ''), hero }).catch(() => {});
});

initGame({ el: $('#game-canvas'), exit: leave });
renderHome();
show('home');

// back from the arcade's "return to your match" link: take the seat again without asking
{
  const code = (new URLSearchParams(location.search).get('join') || '').toUpperCase();
  const token = code && saved.get('token.' + code);
  if (token) send('join', { code, token, name: saved.get('name', ''), hero }).catch(() => {});
}

const mute = $('#mute');
const paintMute = () => (mute.textContent = S.isMuted() ? '🔇' : '🔊');
paintMute();
mute.addEventListener('click', () => {
  S.unlock();
  S.setMuted(!S.isMuted());
  paintMute();
});
$('#quit').addEventListener('click', () => {
  if (confirm('Leave this match?')) leave();
});
document.querySelectorAll('[data-emote]').forEach((b) => b.addEventListener('click', () => send('emote', { emote: b.dataset.emote }).catch(() => {})));
