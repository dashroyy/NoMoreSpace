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
let length = ['quick', 'full', 'extended'].includes(saved.get('length')) ? saved.get('length') : 'full';
const LENGTH_LABELS = { quick: '⚡ Quick · 3', full: '🏆 Full · 6', extended: '🌌 Extended · 9' };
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
          ${['quick', 'full', 'extended'].map((l) => `<button data-len="${l}" class="${length === l ? 'on' : ''}">${LENGTH_LABELS[l]}</button>`).join('')}
        </div>
        <div class="actions">
          <button id="practice" class="btn big yellow">▶ Play vs robots</button>
          <button id="create" class="btn big pink">🎉 Create a match</button>
        </div>
        <form id="join" class="join">
          <input id="code" maxlength="4" placeholder="CODE" value="${esc(joinCode)}" autocomplete="off" spellcheck="false" />
          <button class="btn blue">Join</button>
        </form>
        <div class="help-row">
          <button id="wiki" class="btn blue">📖 Wiki</button>
          <button id="howto" class="btn ghost">❓ How to play</button>
        </div>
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
  $('#wiki').addEventListener('click', () => wiki());
  if (joinCode) $('#name').focus();
}

// ---------------------------------------------------------------------------
// The wiki: everything in the game, as big emoji cards with one short line each (the same words the game uses)
// ---------------------------------------------------------------------------
const WIKI_TABS = [
  ['heroes', '🦸', 'Heroes'],
  ['weapons', '✨', 'Weapons'],
  ['upgrades', '💪', 'Upgrades'],
  ['shop', '🛒', 'Shop'],
  ['enemies', '💩', 'Enemies'],
  ['bosses', '😼', 'Bosses'],
  ['surprises', '🎰', 'Surprises'],
  ['effects', '🌀', 'Effects'],
  ['twists', '🎲', 'Twists'],
  ['scoring', '🏆', 'Scoring'],
];
const card = (icon, name, line, extra = '') => `<div class="wcard"><span class="wicon">${icon}</span><b>${esc(name)}</b>${line ? `<span class="wline">${esc(line)}</span>` : ''}${extra}</div>`;

function wikiPage(tab) {
  if (tab === 'heroes')
    return R.HERO_IDS.map((id) => {
      const h = R.HEROES[id];
      const kit = [h.weapon, h.also].filter(Boolean).map((w) => R.WEAPONS[w].icon).join(' ');
      return card(h.icon, h.name, `${h.special.icon} ${h.special.name}: ${h.special.text}`, `<span class="wmeta">${'❤️'.repeat(h.hearts)} · ${kit}${h.lifesteal ? ' · 🩸 heals' : ''}${h.might ? ' · 💪 stronger' : ''}${h.rate ? ' · ⏩ faster' : ''}</span>`);
    }).join('');
  if (tab === 'weapons')
    return R.WEAPON_IDS.map((id) => {
      const w = R.WEAPONS[id];
      const ev = R.EVOLUTIONS[id];
      return card(w.icon, w.name, w.text[0], `<span class="wmeta">Lv 5: ${esc(w.text[4])}</span><span class="wevo">${w.icon} 5 + ${R.PASSIVES[ev.with].icon} → ${ev.icon} <b>${esc(ev.name)}</b>: ${esc(ev.text)}</span>`);
    }).join('');
  if (tab === 'upgrades')
    return R.PASSIVE_IDS.map((id) => {
      const p = R.PASSIVES[id];
      return card(p.icon, p.name, p.text, `<span class="wmeta">up to level ${p.max}</span>`);
    }).join('');
  if (tab === 'shop') {
    const item = (id, price) => card(R.POWERS[id].icon, R.POWERS[id].name, R.POWERS[id].desc, `<span class="wmeta">🪙 ${price}+${R.POWERS[id].attack ? ' · 🎯 sabotage' : ''}</span>`);
    return `<p class="wnote">Q W E R T Y buy from anywhere · 🎁 gifts give you one free, use it with Space</p>` + Object.entries(R.SHOP_SELF).map(([id, p]) => item(id, p)).join('') + Object.entries(R.SHOP_ATTACK).map(([id, p]) => item(id, p)).join('');
  }
  if (tab === 'enemies')
    return R.ENEMY_KINDS.map((k) => card(R.ENEMIES[k].icon, { aub: 'Aubergine', ufo: 'UFO' }[k] || k[0].toUpperCase() + k.slice(1), R.ENEMIES[k].desc, `<span class="wmeta">${R.ENEMIES[k].pts} pts${['butterfly', 'mine', 'rock'].includes(k) ? ' · 🌌 Extended' : ''}</span>`)).join('') + card('👑', 'Golden elite', 'Now and then: 3× health, 3× points, lots of coins');
  if (tab === 'bosses')
    // in the order the Extended game meets them; the three arcade bosses only come up in Extended
    return [0, 1, 6, 2, 7, 3, 8, 4, 5]
      .map((i, n) => {
        const r = R.ROUNDS[i];
        const b = R.BOSSES[r.boss];
        return card(`${b.icon}${b.sweat ? '💦' : ''}`, b.name, b.desc, `<span class="wmeta">${esc(r.name)} · ❤️ ${b.hp}${i >= 6 ? ' · 🌌 Extended' : ''}</span>`);
      })
      .join('') + card('😡', 'Enraged', 'At half health every boss adds a new attack') + card('🔆', 'Lasers', 'A red line shows where a laser will fire: get out of it');
  if (tab === 'surprises')
    return (
      `<p class="wnote">🎲 Every game is different: the stages come in a new order, every wave changes, surprises go off, and every boss gets new twists</p>` +
      `<p class="wnote">Boss twists</p>` +
      Object.values(R.BOSS_MODS).map((m) => card(m.icon, m.name, m.desc)).join('') +
      `<p class="wnote">Surprise events</p>` +
      Object.values(R.EVENTS).map((e) => card(e.icon, e.name, e.desc, e.good ? '<span class="wmeta">🟢 good news</span>' : '')).join('')
    );
  if (tab === 'effects')
    return [
      card('🛡️', 'Shield', 'Blocks one hit and keeps your multiplier'),
      card('😇', 'Safe moment', 'After a hit: 2 s untouchable, nearby bullets vanish'),
      card('🚀', 'Overdrive', R.POWERS.overdrive.desc),
      card('🧲', 'Super Magnet', R.POWERS.magnet.desc),
      card('☁️', 'Fog', 'You only see near yourself'),
      card('🔄', 'Mirrored', 'Your left and right are swapped'),
      card('🐢', 'Sticky', 'You move slowly'),
      card('💔', 'Last heart', 'The screen glows red. High-five 👋 or buy ❤️'),
      card('👋', 'High five', 'Touch a hand: points, coins, and every 2nd heals ❤️'),
      card('🔥', 'Streak', 'Kills in a row send attacks at your target'),
      card('⭐', 'Knockout badge', 'Finish someone off: +300 and bigger attacks'),
      card('🕊️', 'Grace round', 'No sabotage in round 1 of a full game'),
      card('💣', 'Smart bomb (X)', `${R.BOMBS} every round: every bullet vanishes, everything takes a blast`),
      card('✨', 'Graze', 'A bullet that only just misses you: points, and your special charges faster'),
      card('🌀', 'Time Warp', 'The Alien slows everything but itself right down'),
      card('🛸', 'Tractor beam', 'Lady Bugzilla hauls you up: slide sideways out of the light'),
    ].join('');
  if (tab === 'twists')
    return `<p class="wnote">Each match can have one twist for everybody (the host picks, or it's a surprise)</p>` + R.MUTATOR_IDS.map((id) => card(R.MUTATORS[id].icon, R.MUTATORS[id].name, R.MUTATORS[id].text)).join('');
  // scoring
  const tiers = R.NO_HIT.slice(1).map(([s, m]) => `<span class="tier">${s}s → ×${m}</span>`).join('');
  return [
    card('💀', 'Kills', 'Points for every enemy, more on a streak'),
    card('👋', 'High five', `+${R.SCORE.hand}`),
    card('🏆', 'Boss down', `+${R.SCORE.boss} × the round`),
    card('🛟', 'Survive a round', `+${R.SCORE.survive} × the round`),
    card('⭐', 'Knockout', `+${R.SCORE.ko}`),
    card('🗿', 'Ascend', `+${R.SCORE.ascend}: you have become stone`),
    card('✖️', 'No-hit multiplier', "Don't lose a heart and every point multiplies", `<span class="wtiers">${tiers}</span>`),
    card('🔥', 'Streak attacks', R.STREAK_ATTACKS.map(([n, k]) => `${n} kills: ${R.POWERS[k].icon}`).join(' · ')),
    card('✨', 'Graze', `+${R.SCORE.graze} for every bullet that only just misses`),
    card('💣', 'Bomb', `+${R.SCORE.bombBullet} for every bullet a smart bomb wipes out`),
  ].join('');
}

function wiki(tab = 'heroes') {
  S.unlock();
  const m = $('#modal');
  m.hidden = false;
  m.innerHTML = `<div class="sheet wiki" role="dialog" aria-label="Wiki">
    <button class="x" aria-label="Close">✕</button>
    <h2>📖 Wiki</h2>
    <div class="wtabs" role="tablist">${WIKI_TABS.map(([id, icon, name]) => `<button role="tab" data-tab="${id}" class="${id === tab ? 'on' : ''}" aria-selected="${id === tab}"><span class="big">${icon}</span>${name}</button>`).join('')}</div>
    <div class="wgrid">${wikiPage(tab)}</div>
  </div>`;
  $('.x', m).addEventListener('click', () => (m.hidden = true));
  m.onclick = (e) => e.target === m && (m.hidden = true);
  m.querySelectorAll('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      S.sfx('click');
      wiki(b.dataset.tab);
    }),
  );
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
      <div><span class="big">🧙🛡️</span><b>Special</b><span>Right-click or Shift for your hero's ability. X fires a smart bomb.</span></div>
      <div><span class="big">🏆</span><b>Score wins</b><span>Survive, high-five 👋, knock players out ⭐. Don't get hit: points multiply up to ×5.</span></div>
    </div>
    <h3>Aim your attacks</h3>
    <div class="steps four">
      <div><span class="big">🎲</span><b>Random</b></div>
      <div><span class="big">👑</span><b>Leader</b></div>
      <div><span class="big">😤</span><b>Revenge</b><span>whoever hit you</span></div>
      <div><span class="big">🩹</span><b>Weakest</b><span>fewest hearts</span></div>
    </div>
    <p class="hint">🎲 Every game is different: new stage order, new surprises, new boss twists.</p>
    <p class="hint">⌨️ 1 2 3 pick upgrades · Q W E R T Y buy · Space power-up · Shift special · X smart bomb · Tab target<br>Or click somebody's arena to aim at them. Each ⭐ knockout makes your attacks bigger.</p>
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
    <button class="wiki-btn" id="lobby-wiki">📖 Wiki</button>
    <div class="lobby">
      <div class="lobby-top">
        <div class="code-box">
          <div class="code-label">Match code</div>
          <div class="code">${esc(st.code)}</div>
          <button class="btn small blue" id="copy">🔗 Copy link</button>
        </div>
        <img class="qr" src="/qr.svg?code=${esc(st.code)}&game=emoji" alt="QR code to join" width="150" height="150" />
        <div class="lobby-len">
          ${['quick', 'full', 'extended']
            .map((l) => `<button data-len="${l}" class="${st.settings.length === l ? 'on' : ''}" ${isHost ? '' : 'disabled'}>${LENGTH_LABELS[l]}</button>`)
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
  $('#lobby-wiki').addEventListener('click', () => wiki());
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
