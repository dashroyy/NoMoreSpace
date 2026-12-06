// The Emojii Game 2. The screens around the match: home (pick a hero, play), the lobby, and the results.
/* global EmojiRules */
import { store, socket, send, onState, saved, player, forgetMinis } from './net.js';
import * as S from './sound.js';
import { initGame, startGame, stopGame, gameRunning, sync } from './game.js';
import * as Book from './book.js';

const R = EmojiRules;
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const screens = { home: $('#screen-home'), lobby: $('#screen-lobby'), game: $('#screen-game'), results: $('#screen-results') };
let hero = R.HEROES[saved.get('hero')] ? saved.get('hero') : 'classic';
let length = ['quick', 'full', 'extended'].includes(saved.get('length')) ? saved.get('length') : 'full';
const LENGTH_LABELS = { quick: '⚡ Quick · 3', full: '🏆 Full · 6', extended: '🌌 Extended · 9' };
// the ways to play: everything, the simple old arcade game, that arcade game in a bullet hell (for experts), or
// everything on a field as big as the screen (🖥️ Big Screen, new: being tried out)
let mode = ['classic', 'nightmare', 'wide'].includes(saved.get('mode')) ? saved.get('mode') : 'party';
const MODES = [
  ['party', '🎉', 'Party', 'Upgrades, shop and treasure'],
  ['classic', '🕹️', 'Classic', 'Just shoot, dodge and power up'],
  ['nightmare', '💀', 'Nightmare', 'Bullet hell · for experts'],
  ['wide', '🖥️', 'Big Screen', 'The whole screen is yours'],
];
const smileyOnly = (m) => m === 'classic' || m === 'nightmare'; // (no heroes to pick: everybody is Smiley)
// your best score on this device (Nightmare and Big Screen keep their own)
const bestKey = (m) => (m === 'nightmare' ? 'best.nightmare' : m === 'wide' ? 'best.wide' : 'best');
const bestOf = (m) => Number(saved.get(bestKey(m), 0)) || 0;
const bestLine = (m) => (bestOf(m) ? `<div class="best${m === 'nightmare' ? ' nm' : ''}">${m === 'nightmare' ? '💀' : '🏆'} Best ${bestOf(m).toLocaleString('en-US')}</div>` : '');
const modeButtons = (on, { disabled = false } = {}) =>
  MODES.map(([id, icon, name, line]) => `<button data-mode="${id}" class="mode${on === id ? ' on' : ''}" aria-pressed="${on === id}" ${disabled ? 'disabled' : ''}><span class="big">${icon}</span><b>${name}</b><span>${line}</span></button>`).join('');
let shown = null;

// hats: won with tickets 🎟️ (every game pays out some), or the rare ones from loot boxes 📦; worn just for fun
const tickets = () => Number(saved.get('tickets', 0)) || 0;
const lootHats = () => R.lootOwned(saved.get('lootHats', ''));
const hasHat = (id) => R.own(R.HATS, id) && (R.HATS[id].loot ? lootHats().includes(id) : R.HATS[id].book ? R.bookHats(Book.owned()).includes(id) : tickets() >= R.HATS[id].tickets);
const myHat = () => {
  const h = saved.get('hat', '');
  return hasHat(h) ? h : null;
};
// a face (in the page) with its hat on top
const withHat = (icon, hatId) => (R.own(R.HATS, hatId) ? `<span class="face-wrap">${icon}<span class="hat">${R.HATS[hatId].icon}</span></span>` : icon);
const wardrobeLabel = () => `${myHat() ? R.HATS[myHat()].icon : '🎩'} Hats <span class="tickets">🎟️ ${tickets()}</span>`;
let lastGain = null; // the tickets the last game won (shown again if the results screen redraws)
let stkSoundFor = null; // (the game whose new stickers have already slapped down on the results screen)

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

// the hero picker on the home screen; in Classic and Nightmare, just Smiley (everybody flies the same ship)
function heroPick() {
  if (smileyOnly(mode)) return `<div class="heroes solo">${classicShip(mode === 'nightmare')}</div>`;
  return `<div class="pick-title">Pick your hero</div>
        <div class="heroes">${R.HERO_IDS.map((id) => heroCard(id)).join('')}</div>
        <div class="hero-info">${heroInfo(hero)}</div>`;
}
function classicShip(nightmare = false) {
  const h = R.HEROES.classic;
  return `<div class="hero on classic-ship${nightmare ? ' nightmare-ship' : ''}" title="Everybody flies Smiley in ${nightmare ? 'Nightmare' : 'Classic'}">
    <span class="hero-face">${h.icon}</span>
    <span class="hero-name">${esc(h.name)}</span>
    <span class="hero-stats"><span title="Hearts">${'❤️'.repeat(nightmare ? R.NIGHTMARE.hearts : R.CLASSIC.hearts)}</span></span>
    <span class="hero-kit"><span class="chip" title="${esc(R.WEAPONS.beam.name)}">${R.WEAPONS.beam.icon}</span><span class="chip" title="Bombs">💣</span>${nightmare ? '<span class="chip" title="Only the dot can be hit">🎯</span>' : ''}</span>
  </div>`;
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
        <div class="best-slot">${bestLine(mode)}</div>
      </header>
      <div class="home-card">
        <label class="name"><span>Your name</span><input id="name" maxlength="16" autocomplete="nickname" value="${esc(saved.get('name', ''))}" placeholder="Smiley" /></label>
        <div class="hero-pick">${heroPick()}</div>
        <div class="modes">${modeButtons(mode)}</div>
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
          <button id="wardrobe" class="btn ghost">${wardrobeLabel()}</button>
          <button id="book" class="btn ghost">${bookLabel()}</button>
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
  screens.home.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.mode;
      saved.set('mode', mode);
      screens.home.querySelectorAll('[data-mode]').forEach((x) => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-pressed', x === b);
      });
      // (Classic and Nightmare have no heroes to pick: everybody is Smiley; Nightmare has its own best score)
      const pick = screens.home.querySelector('.hero-pick');
      pick.innerHTML = heroPick();
      bindHeroes(pick);
      screens.home.querySelector('.best-slot').innerHTML = bestLine(mode);
      document.body.classList.toggle('nm', mode === 'nightmare');
      S.unlock();
      S.sfx('click');
    }),
  );
  $('#practice').addEventListener('click', () => attempt(() => send('create', { name: name(), hero, hat: myHat(), practice: true, bots: 7, length, mode })));
  $('#create').addEventListener('click', () =>
    attempt(async () => {
      await send('create', { name: name(), hero, hat: myHat() });
      await send('settings', { length, mode }).catch(() => {});
    }),
  );
  $('#join').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = $('#code').value.trim().toUpperCase();
    if (code.length !== 4) return toast('Codes are 4 letters.');
    attempt(() => send('join', { code, name: name(), hero, hat: myHat(), token: saved.get('token.' + code) }));
  });
  $('#howto').addEventListener('click', howTo);
  $('#wardrobe').addEventListener('click', wardrobe);
  $('#book').addEventListener('click', () => stickerBook());
  $('#wiki').addEventListener('click', () => wiki());
  if (joinCode) $('#name').focus();
}

// The wardrobe: hats won with tickets 🎟️
function wardrobe() {
  S.unlock();
  const m = $('#modal');
  const have = tickets();
  const cur = myHat();
  const owned = lootHats();
  const next = R.HAT_IDS.find((id) => R.HATS[id].tickets > have);
  m.hidden = false;
  m.innerHTML = `<div class="sheet wardrobe" role="dialog" aria-label="Hats">
    <button class="x" aria-label="Close">✕</button>
    <h2>🎩 Hats</h2>
    <div class="ward-top">
      <span class="ward-face">${withHat(R.HEROES[hero].icon, cur)}</span>
      <span class="ward-tickets">🎟️ ${have}</span>
      ${next ? `<span class="ward-next">next ${R.HATS[next].icon} at 🎟️ ${R.HATS[next].tickets}</span>` : ''}
    </div>
    <div class="hats">
      <button class="hat-pick${cur ? '' : ' on'}" data-hat=""><span class="big">🚫</span>None</button>
      ${R.HAT_IDS.map((id) => {
        const h = R.HATS[id];
        const ok = have >= h.tickets;
        return `<button class="hat-pick${cur === id ? ' on' : ''}${ok ? '' : ' locked'}" data-hat="${id}" ${ok ? '' : 'disabled'}><span class="big">${ok ? h.icon : '🔒'}</span>${ok ? esc(h.name) : `🎟️ ${h.tickets}`}</button>`;
      }).join('')}
    </div>
    <p class="hint">🎟️ Every game wins tickets: more for big scores, a win 🏆 and ascending 🗿</p>
    <h3 class="ward-loot">📦 Loot box hats <span>${owned.length} / ${R.LOOT_HAT_IDS.length}</span></h3>
    <div class="hats">
      ${R.LOOT_HAT_IDS.map((id) => {
        const h = R.HATS[id];
        const ok = owned.includes(id);
        const rar = R.LOOT_RARITY[h.rarity];
        return `<button class="hat-pick loot${cur === id ? ' on' : ''}${ok ? '' : ' locked'}" data-hat="${id}" style="--rar:${rar.color}" ${ok ? '' : 'disabled'}><span class="big">${h.icon}</span>${ok ? esc(h.name) : rar.name}</button>`;
      }).join('')}
    </div>
    <div class="loot-odds">${Object.values(R.LOOT_RARITY)
      .map((r) => `<span style="--rar:${r.color}">${r.name} ${Math.round(r.odds * 100)}%</span>`)
      .join('')}</div>
    <p class="hint">📦 The only way to get these: catch a loot box when one flies past in a game. Got it already? 🎟️ instead.</p>
    <h3 class="ward-loot">📒 Sticker Book hats <span>${R.bookHats(Book.owned()).length} / ${R.BOOK_HAT_IDS.length}</span></h3>
    <div class="hats">
      ${R.BOOK_HAT_IDS.map((id) => {
        const h = R.HATS[id];
        const ok = hasHat(id);
        const pg = h.book === 'all' ? { icon: '📒' } : R.STICKER_PAGES[h.book];
        return `<button class="hat-pick book${cur === id ? ' on' : ''}${ok ? '' : ' locked'}" data-hat="${id}" ${ok ? '' : 'disabled'}><span class="big">${h.icon}</span>${ok ? esc(h.name) : `Fill ${pg.icon}`}</button>`;
      }).join('')}
    </div>
  </div>`;
  $('.x', m).addEventListener('click', () => (m.hidden = true));
  m.onclick = (e) => e.target === m && (m.hidden = true);
  m.querySelectorAll('[data-hat]').forEach((b) =>
    b.addEventListener('click', () => {
      saved.set('hat', b.dataset.hat);
      S.sfx('pick');
      const btn = $('#wardrobe');
      if (btn) btn.innerHTML = wardrobeLabel();
      wardrobe();
    }),
  );
}

// ---------------------------------------------------------------------------
// 📒 The Sticker Book: a page of stickers for each kind of goal. The ones you have are stuck in (crooked, with a white
// edge); the rest are ghosts of themselves, with what to do and how far along you are. A full page wins its hat.
// ---------------------------------------------------------------------------
const bookLabel = () => {
  const n = Book.owned().length;
  return `📒 Stickers <span class="tickets">${n}/${R.STICKER_IDS.length}</span>${Book.unseen().length ? '<i class="dot-new" aria-label="new"></i>' : ''}`;
};
const shortNum = (n) => (n >= 10000 ? `${Math.floor(n / 1000)}k` : n.toLocaleString('en-US'));

function stickerCell(id, have, fresh, career) {
  const s = R.STICKERS[id];
  const got = have.includes(id);
  const p = R.stickerProgress(id, career);
  const bar = !got && s.need > 1 ? `<span class="stk-bar"><i style="width:${Math.round((p / s.need) * 100)}%"></i></span><span class="stk-n">${shortNum(p)} / ${shortNum(s.need)}</span>` : '';
  return `<div class="stk ${s.rarity}${got ? ' got' : ''}${fresh.includes(id) ? ' new' : ''}" style="--tilt:${R.stickerTilt(id)}deg">
    <span class="stk-face">${s.icon}</span><b>${esc(s.name)}</b><span class="stk-goal">${esc(s.goal)}</span>${bar}
  </div>`;
}

function stickerBook(page = null) {
  S.unlock();
  const m = $('#modal');
  const have = Book.owned();
  const fresh = Book.unseen();
  const career = Book.career();
  const pages = Object.keys(R.STICKER_PAGES);
  // (open at the first page with something new on it)
  page = page || pages.find((p) => fresh.some((id) => R.STICKERS[id].page === p)) || pages[0];
  const ids = R.STICKER_IDS.filter((id) => R.STICKERS[id].page === page);
  const pg = R.STICKER_PAGES[page];
  const hat = R.HATS[pg.hat];
  const done = R.pageDone(page, have);
  const all = R.pageDone('all', have);
  m.hidden = false;
  m.innerHTML = `<div class="sheet book" role="dialog" aria-label="Sticker Book">
    <button class="x" aria-label="Close">✕</button>
    <h2>📒 Sticker Book</h2>
    <div class="book-top">
      <div class="book-bar"><i style="width:${(have.length / R.STICKER_IDS.length) * 100}%"></i><span>${have.length} / ${R.STICKER_IDS.length}</span></div>
      <span class="book-prize${all ? ' done' : ''}" title="${all ? 'The Peacock is yours!' : 'Fill the whole book: the Peacock'}"><span class="big">${R.HATS.peacock.icon}</span>${all ? '✅' : '🔒'}</span>
    </div>
    <div class="wtabs" role="tablist">${pages
      .map((id) => {
        const p = R.STICKER_PAGES[id];
        const on = R.STICKER_IDS.filter((s) => R.STICKERS[s].page === id);
        const n = on.filter((s) => have.includes(s)).length;
        const isNew = fresh.some((s) => R.STICKERS[s].page === id);
        return `<button role="tab" data-page="${id}" class="${id === page ? 'on' : ''}${isNew ? ' has-new' : ''}${n === on.length ? ' full' : ''}" aria-selected="${id === page}"><span class="big">${p.icon}</span>${p.name}<span class="tab-n">${n}/${on.length}</span></button>`;
      })
      .join('')}</div>
    <div class="page-prize${done ? ' done' : ''}"><span class="big">${hat.icon}</span><span>${done ? `<b>${esc(hat.name)}</b> is yours! 🎩` : `Fill this page: win the <b>${esc(hat.name)}</b>`}</span></div>
    <div class="stickers">${ids.map((id) => stickerCell(id, have, fresh, career)).join('')}</div>
    <div class="stk-key">${Object.entries(R.STICKER_RARITY)
      .map(([id, r]) => `<span class="${id}">${r.name} +${r.tickets} 🎟️</span>`)
      .join('')}</div>
  </div>`;
  Book.markSeen(); // (they show as NEW this once)
  const label = $('#book');
  if (label) label.innerHTML = bookLabel();
  $('.x', m).addEventListener('click', () => (m.hidden = true));
  m.onclick = (e) => e.target === m && (m.hidden = true);
  m.querySelectorAll('[data-page]').forEach((b) =>
    b.addEventListener('click', () => {
      S.sfx('click');
      stickerBook(b.dataset.page);
    }),
  );
}

// ---------------------------------------------------------------------------
// The wiki: everything in the game, as big emoji cards with one short line each (the same words the game uses)
// ---------------------------------------------------------------------------
const WIKI_TABS = [
  ['heroes', '🦸', 'Heroes'],
  ['weapons', '✨', 'Weapons'],
  ['upgrades', '💪', 'Upgrades'],
  ['relics', '🧰', 'Relics'],
  ['deals', '😈', 'Deals'],
  ['synergies', '🔗', 'Synergies'],
  ['shop', '🛒', 'Shop'],
  ['luck', '🍀', 'Lucky boxes'],
  ['enemies', '💩', 'Enemies'],
  ['bosses', '😼', 'Bosses'],
  ['surprises', '🎰', 'Surprises'],
  ['effects', '🌀', 'Effects'],
  ['twists', '🎲', 'Twists'],
  ['scoring', '🏆', 'Scoring'],
  ['classic', '🕹️', 'Classic'],
  ['nightmare', '💀', 'Nightmare'],
  ['wide', '🖥️', 'Big Screen'],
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
      return card(w.icon, w.name, w.text[0], `<span class="wmeta">Lv 5: ${esc(w.text[4])} · then ★×${R.STARS.max}</span><span class="wevo">${w.icon} 5 + ${R.PASSIVES[ev.with].icon} → ${ev.icon} <b>${esc(ev.name)}</b>: ${esc(ev.text)}</span>`);
    }).join('');
  if (tab === 'upgrades')
    return R.PASSIVE_IDS.map((id) => {
      const p = R.PASSIVES[id];
      return card(p.icon, p.name, p.text, `<span class="wmeta">up to level ${p.max}</span>`);
    }).join('');
  if (tab === 'relics')
    return (
      `<p class="wnote">🧰 Every boss drops a chest: pick 1 of 3 relics. They last the whole game. ⛩️ Shrines can give them too.</p>` +
      ['common', 'rare', 'legendary']
        .map((rar) =>
          R.RELIC_IDS.filter((id) => R.RELICS[id].rarity === rar)
            .map((id) => card(R.RELICS[id].icon, R.RELICS[id].name, R.RELICS[id].desc, `<span class="wmeta rar-${rar}">${R.RARITY[rar].name}</span>`))
            .join(''),
        )
        .join('')
    );
  if (tab === 'deals')
    return (
      `<p class="wnote">😈 Now and then a break offers a deal in place of a card: something big, at a price. Take it or leave it.</p>` +
      R.PACT_IDS.map((id) => card(R.PACTS[id].icon, R.PACTS[id].name, '', `<span class="wgood">✅ ${esc(R.PACTS[id].good)}</span><span class="wbad">❌ ${esc(R.PACTS[id].bad)}</span>`)).join('')
    );
  if (tab === 'synergies')
    return (
      `<p class="wnote">🔗 Have both and they team up</p>` +
      R.SYNERGY_IDS.map((id) => {
        const s = R.SYNERGIES[id];
        const need = s.needs.map(([t, k]) => (t === 'w' ? R.WEAPONS[k] : R.PASSIVES[k])).map((d) => `${d.icon} ${d.name}`).join(' + ');
        return card(s.icons.join(''), s.name, s.desc, `<span class="wmeta">${esc(need)}</span>`);
      }).join('')
    );
  if (tab === 'shop') {
    const item = (id, price) => card(R.POWERS[id].icon, R.POWERS[id].name, R.POWERS[id].desc, `<span class="wmeta">🪙 ${price}+${R.POWERS[id].attack ? ' · 🎯 sabotage' : ''}</span>`);
    return `<p class="wnote">Q W E R T Y buy from anywhere · 🎁 gifts give you one free, use it with Space</p>` + Object.entries(R.SHOP_SELF).map(([id, p]) => item(id, p)).join('') + Object.entries(R.SHOP_ATTACK).map(([id, p]) => item(id, p)).join('');
  }
  if (tab === 'luck') {
    // the chance of a big one (🍔 🦄 ⚡) at each luck, straight from the box's own odds
    const big = (l) => Math.round(['burger', 'unicorn', 'thunder'].reduce((s, id) => s + (R.boxOdds(l)[id] || 0), 0) * 100);
    const tiers = [0, 1, 2, 3].map((l) => `<span class="tier">${l ? '🍀'.repeat(l) : '👑'} ${big(l)}%</span>`).join('');
    return (
      `<p class="wnote">🎁 A box spins, then lands on a power-up. The further behind you are, the luckier it is!</p>` +
      card('🍀', 'Luck', 'Lower place, or your last heart: more 🍀. The leader 👑 gets coins and shields', `<span class="wtiers">${tiers}</span>`) +
      ['burger', 'unicorn', 'thunder', 'jackpot'].map((id) => card(R.POWERS[id].icon, R.POWERS[id].name, R.POWERS[id].desc, '<span class="wmeta">🎁 only</span>')).join('') +
      card('🎰', 'Already holding one?', 'A box gives +2 🪙 instead')
    );
  }
  if (tab === 'enemies')
    return `<p class="wnote">🔴 A red glow means it hurts you · 🟡 yellow lines and rings show where something is about to strike</p>` + R.ENEMY_KINDS.map((k) => card(R.ENEMIES[k].icon, { aub: 'Aubergine', ufo: 'UFO' }[k] || k[0].toUpperCase() + k.slice(1), R.ENEMIES[k].desc, `<span class="wmeta">${R.ENEMIES[k].pts} pts${['butterfly', 'mine', 'rock'].includes(k) ? ' · 🌌 Extended' : ''}</span>`)).join('') + card('👑', 'Golden elite', 'Now and then: 3× health, 3× points, lots of coins');
  if (tab === 'bosses')
    // in the order the Extended game meets them; the three arcade bosses only come up in Extended, the sea's and the
    // snow's only in Party
    return [0, 1, 6, 2, 7, 3, 8, 9, 10, 4, 5]
      .map((i) => {
        const r = R.ROUNDS[i];
        const b = R.BOSSES[r.boss];
        return card(`${b.icon}${b.sweat ? '💦' : ''}`, b.name, b.desc, `<span class="wmeta">${esc(r.name)} · ❤️ ${b.hp}${i >= 9 ? ' · 🎉 Party' : i >= 6 ? ' · 🌌 Extended' : ''}</span>`);
      })
      .join('') + card('😡', 'Enraged', 'At half health every boss adds a new attack') + card('🔆', 'Lasers', 'A yellow line shows where a laser will fire: get out of it');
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
      card('🧰', 'Treasure chest', 'A beaten boss drops one: fly into it (or it opens in the break) and pick a relic'),
      card('⛩️', 'Shrine', 'Hover over it with the coins: a relic, gifts, a heal... or nothing'),
      card('🔥', 'Combo', 'The big number on the right: kills in a row. Keep it going!'),
    ].join('');
  if (tab === 'classic')
    return (
      `<p class="wnote">🕹️ The simple game, like the old arcades: everybody flies the same ship, with no cards, shop, treasure, specials or surprises</p>` +
      [
        card(R.HEROES.classic.icon, 'Smiley', `Everybody flies Smiley: ${'❤️'.repeat(R.CLASSIC.hearts)}, one gun, ${R.CLASSIC.bombs} 💣`),
        card('🆙', 'Power up', 'Catch it: your gun goes up a level. Kills fill the bar that drops one (a longer bar every level), golden elites sometimes drop one, and every boss gives one'),
        card('😁', 'Mega Grin', 'Every level adds a beam. Level 6: five piercing lasers. More 🆙 after that: bonus points'),
        card('💔', 'Power down', 'A hit costs a heart and a level, but the 🆙 pops out: catch it again!'),
        card('💣', 'Bombs', `${R.CLASSIC.bombs} every round. Click, Space or X: every bullet vanishes`),
        card('👋', 'High five', 'Every 2nd one heals ❤️'),
        card('🏆', 'Bosses', 'Beat one: a 🆙 and a ❤️ fly to you'),
        card('🔥', 'Streaks', 'Kills in a row still send 💩💣🍆 at your target'),
      ].join('')
    );
  if (tab === 'nightmare') {
    const N = R.NIGHTMARE;
    return (
      `<p class="wnote">💀 Classic, as a bullet hell. For experts!</p>` +
      [
        card('🎯', 'Tiny weak spot', 'Only the glowing dot on Smiley can be hit: slip through the gaps'),
        card('❤️', `${N.hearts} hearts`, 'No healing: high fives give points, not hearts'),
        card('🏅', 'Flawless', `Beat a boss without a scratch: a ❤️ back and +${N.flawlessPts.toLocaleString('en-US')} × stage`),
        card('✨', 'Graze', `Brush past a bullet: +${N.grazePts}. Every ${N.grazeBomb} grazes: a 💣 (up to ${N.bombMax})`),
        card('⚠️', 'Warning', 'Bosses flash before a big attack. The Aubergine shows an arrow before it dashes'),
        card('〰️', 'Stream', 'A line of shots that follows you: keep moving!'),
        card('🌸', 'Bloom', 'A ring stops dead... then fires at you'),
        card('👾', 'Aimed shots', 'Enemies shoot at you, and spit a bullet back when they die'),
        card('✖️', 'Multiplier', `Climbs faster: ×${R.NIGHTMARE_NO_HIT[R.NIGHTMARE_NO_HIT.length - 1][1]} after ${R.NIGHTMARE_NO_HIT[R.NIGHTMARE_NO_HIT.length - 1][0]}s without a hit`),
        card('📜', 'Learn it', 'Same stages, same order, every game'),
        card('💀', 'Own best', 'Nightmare keeps its own best score'),
      ].join('')
    );
  }
  if (tab === 'wide')
    return (
      `<p class="wnote">🖥️ The Party game on a field as big as your screen. New: we're trying it out!</p>` +
      [
        card('🖥️', 'The whole screen', 'Your fight fills it, edge to edge. Turn your phone sideways'),
        card('👾', 'More of everything', 'A wider field: more enemies, more coins, more to dodge'),
        card('💖', 'A heart more', 'You start with an extra heart for the bigger fight'),
        card('🛒', 'Shop in the middle', 'Fly down into the bay at the bottom to buy'),
        card('❤️', 'All round the edges', 'Score top left, the clock in the middle, everybody else top right, hearts and kit at the bottom'),
        card('🏆', 'Own best', 'Big Screen keeps its own best score'),
      ].join('')
    );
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
    card('🎟️', 'Tickets', 'Every game wins tickets for hats 🎩: more for big scores, a win and ascending'),
    card('📦', 'Loot box', `Grab it before it flies away: a rare hat ${Object.values(R.LOOT_RARITY).map((r) => `${r.name.toLowerCase()} ${Math.round(r.odds * 100)}%`).join(' · ')}`),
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
      <div><span class="big">🔴🟡</span><b>Danger colours</b><span>A red glow hurts you. Yellow shows where something is about to strike.</span></div>
      <div><span class="big">⭕💯</span><b>Perfect timing</b><span>Rings land on bosses: click as the circle closes for PERFECT!</span></div>
      <div><span class="big">💗🛡️</span><b>Parry pink</b><span>A pink 💗 bullet? Click just as it reaches you to knock it back.</span></div>
      <div><span class="big">🃏💥</span><b>Super</b><span>PERFECTs and parries fill 5 cards: your next special is a SUPER.</span></div>
      <div><span class="big">💎⬆️</span><b>Level up</b><span>Gems give XP. Pick upgrades between rounds.</span></div>
      <div><span class="big">😼👑</span><b>Beat the boss</b><span>Every round ends with one.</span></div>
      <div><span class="big">🎁🎯</span><b>Sabotage</b><span>Power-ups and kill streaks send 💩💣🍆☁️ to other players. Click or Space to use.</span></div>
      <div><span class="big">🎰🍀</span><b>Lucky boxes</b><span>Behind? Luckier boxes: 🍔 giant, 🦄 rainbow, ⚡ zaps the leader.</span></div>
      <div><span class="big">📦🐸</span><b>Loot boxes</b><span>One flies past now and then: grab it quick for a rare hat!</span></div>
      <div><span class="big">🪙🛒</span><b>Shop</b><span>Press Q W E R T Y to buy (or fly down and hover).</span></div>
      <div><span class="big">🧙🛡️</span><b>Special</b><span>Right-click or Shift for your hero's ability. X fires a smart bomb.</span></div>
      <div><span class="big">🧰😈</span><b>Treasure</b><span>Bosses drop a chest: pick a relic. Deals are big, at a price.</span></div>
      <div><span class="big">📒✨</span><b>Stickers</b><span>Reach goals to fill your Sticker Book. A full page wins a hat!</span></div>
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
    <p class="hint">🕹️ <b>Classic</b>: the simple game. Everybody is Smiley 😀 with one gun: catch 🆙 to power it up, a hit knocks it down (catch it again!). Every button is a 💣. No cards, no shop.</p>
    <p class="hint">💀 <b>Nightmare</b>: Classic as a bullet hell, for experts. Only the glowing dot on Smiley can be hit. ${'❤️'.repeat(R.NIGHTMARE.hearts)} and no healing: beat a boss without a scratch to get one back. Brush past bullets ✨ to earn 💣.</p>
    <p class="hint">⌨️ 1 2 3 pick upgrades · Q W E R T Y buy · Space power-up · Z strike (rings and parries) · Shift special · X smart bomb · Tab target · V 📺 Big view<br>Or click somebody's arena to aim at them. Each ⭐ knockout makes your attacks bigger.</p>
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
  const classic = smileyOnly(st.settings.mode); // (Classic and Nightmare: everybody is Smiley)
  for (const p of st.players) {
    const h = classic ? R.HEROES.classic : R.HEROES[p.hero] || R.HEROES.classic;
    slots.push(`<div class="seat${p.id === store.me ? ' me' : ''}${p.connected || p.isBot ? '' : ' away'}">
      <span class="seat-face">${withHat(h.icon, p.hat)}</span>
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
      <div class="modes lobby-modes">${modeButtons(MODES.some(([id]) => id === st.settings.mode) ? st.settings.mode : 'party', { disabled: !isHost })}</div>
      ${
        classic
          ? ''
          : `<div class="mutators" aria-label="This match's twist">
        ${['random', 'none', ...R.MUTATOR_IDS]
          .map((id) => {
            const m = R.MUTATORS[id] || { icon: id === 'random' ? '🎲' : '🚫', name: id === 'random' ? 'Surprise' : 'No twist', text: '' };
            return `<button data-mut="${id}" class="mut${st.settings.mutator === id ? ' on' : ''}" ${isHost ? '' : 'disabled'} title="${esc(m.text)}"><span class="big">${m.icon}</span><span>${esc(m.name)}</span></button>`;
          })
          .join('')}
      </div>`
      }
      <div class="seats">${slots.join('')}</div>
      ${you.spectator ? '<div class="watching">👀 You are watching this match</div>' : classic ? '' : `<div class="lobby-heroes">${R.HERO_IDS.map((id) => heroCard(id, { small: true })).join('')}</div>`}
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
  screens.lobby.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => attempt(() => send('settings', { mode: b.dataset.mode }))));
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------
function renderResults(st) {
  const res = st.results || [];
  const isHost = st.you?.isHost;
  const mine = res.find((r) => r.id === store.me);
  const podium = [res[1], res[0], res[2]].filter(Boolean);
  // your best score ever (on this device; Nightmare keeps its own)
  const bestMode = st.nightmare ? 'nightmare' : st.wide ? 'wide' : 'party';
  const newBest = mine && mine.score > bestOf(bestMode);
  if (newBest) saved.set(bestKey(bestMode), String(mine.score));
  // tickets 🎟️ for the hats (once per game)
  const gameKey = `${st.code}:${st.seed}`;
  if (mine && saved.get('ticketsFor') !== gameKey) {
    const before = tickets();
    const gained = R.ticketsFor(mine);
    saved.set('tickets', String(before + gained));
    saved.set('ticketsFor', gameKey);
    lastGain = { key: gameKey, gained, hat: R.HAT_IDS.find((id) => R.HATS[id].tickets > before && R.HATS[id].tickets <= before + gained) || null };
  }
  const gain = mine && lastGain && lastGain.key === gameKey ? lastGain : null;
  // 📒 the Sticker Book: one last look (a win, an ascent in Extended...), then this game counts for good
  if (mine) Book.finish({ won: mine.rank === 1 && res.length > 1, played: true, extended: st.settings?.length === 'extended' });
  const stk = mine ? Book.earnedThisGame() : [];
  const stkHats = mine ? Book.newHats() : [];
  const stkPaid = stk.reduce((s, id) => s + R.STICKER_RARITY[R.STICKERS[id].rarity].tickets, 0);
  if (stk.length && stkSoundFor !== gameKey) {
    // (each one slaps down as it pops in)
    stkSoundFor = gameKey;
    stk.forEach((id, i) => setTimeout(() => S.sfx(R.STICKERS[id].rarity === 'gold' ? 'stickerGold' : R.STICKERS[id].rarity === 'rare' ? 'stickerShiny' : 'sticker'), 1150 + i * 180));
  }
  screens.results.innerHTML = `
    <div class="results">
      <h2 class="res-title">${mine && mine.rank === 1 ? '🏆 YOU WIN! 🏆' : 'FINAL SCORES'}</h2>
      ${mine && mine.ascended ? `<div class="stone"><span class="stone-face">🗿</span><span class="stone-text">You have ascended,<br>you have become stone</span></div>` : ''}
      ${newBest ? `<div class="new-best${st.nightmare ? ' nm' : ''}">🎉 NEW ${st.nightmare ? '💀 ' : st.wide ? '🖥️ ' : ''}BEST · ${mine.score.toLocaleString('en-US')}</div>` : ''}
      <div class="podium">
        ${podium
          .map(
            (r) => `<div class="step p${r.rank}${r.id === store.me ? ' me' : ''}">
          <span class="crown">${r.rank === 1 ? '👑' : r.rank === 2 ? '🥈' : '🥉'}</span>
          <span class="pod-face">${withHat(r.ascended ? '🗿' : R.HEROES[r.hero]?.icon || '😀', r.hat)}</span>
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
        <span>💀 ${mine.kills}</span><span>🏆 ${mine.bosses}</span><span>⭐ ${mine.kos}</span>${st.classic ? `<span>🆙 ${gunOf(mine)}</span>` : `<span>⬆️ ${mine.level}</span>`}${mine.bestMult > 1 ? `<span>✖️${mine.bestMult}</span>` : ''}${mine.ascended ? '<span>🗿</span>' : ''}
      </div>
      ${st.classic ? classicRun(mine, st.nightmare) : runPanel(mine)}`
          : ''
      }
      ${gain ? `<div class="ticket-gain">+${gain.gained} 🎟️ <span>${tickets()} in all</span></div>` : ''}
      ${gain && gain.hat ? `<div class="new-hat"><span class="big">${R.HATS[gain.hat].icon}</span>NEW HAT: ${esc(R.HATS[gain.hat].name)}! <button id="wear" class="btn small yellow">Wear it</button></div>` : ''}
      ${
        stk.length
          ? `<button class="stk-gain" id="open-book"><span class="stk-gain-title">📒 ${stk.length > 1 ? 'NEW STICKERS' : 'NEW STICKER'} <span>+${stkPaid} 🎟️</span></span><span class="stk-row">${stk
              .map((id, i) => `<span class="stk-mini ${R.STICKERS[id].rarity}" style="--tilt:${R.stickerTilt(id)}deg;--d:${(0.9 + i * 0.18).toFixed(2)}s" title="${esc(R.STICKERS[id].name)}">${R.STICKERS[id].icon}</span>`)
              .join('')}</span></button>`
          : ''
      }
      ${stkHats.map((id) => `<div class="new-hat"><span class="big">${R.HATS[id].icon}</span>PAGE FULL! NEW HAT: ${esc(R.HATS[id].name)} <button class="btn small yellow" data-wear="${id}">Wear it</button></div>`).join('')}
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
  $('#open-book')?.addEventListener('click', () => stickerBook());
  screens.results.querySelectorAll('[data-wear]').forEach((b) =>
    b.addEventListener('click', () => {
      saved.set('hat', b.dataset.wear);
      S.sfx('pick');
      b.textContent = '✔ Wearing it';
      b.disabled = true;
    }),
  );
  $('#wear')?.addEventListener('click', (e) => {
    saved.set('hat', gain.hat);
    S.sfx('pick');
    e.target.textContent = '✔ Wearing it';
    e.target.disabled = true;
  });
}

// (Classic) how strong your gun ended up: 1..5, 6 for the Mega Grin, 7..12 with more guns
const gunOf = (r) => r.gun || Math.min(5, r.weapons?.beam || 1) + ((r.evolved || []).includes('beam') ? 1 : 0);
function classicRun(r, nightmare = false) {
  const gun = gunOf(r);
  const n = nightmare ? R.NIGHTMARE.gunMax : R.CLASSIC.gunMax;
  const bars = Array.from({ length: n }, (_, i) => `<i class="${i < gun ? (i >= 5 ? 'on max' : 'on') : ''}" style="height:${Math.round(36 + (64 * i) / (n - 1))}%"></i>`).join('');
  return `<div class="run${nightmare ? ' nm' : ''}">
    <div class="run-title">${nightmare ? '💀 NIGHTMARE' : '🕹️ CLASSIC'}</div>
    <div class="run-build"><span class="run-w${gun >= 6 ? ' evo' : ''}">${gun >= 7 ? R.CLASSIC_EXTRAS[gun - 7].icon : gun >= 6 ? '😁' : '✨'}</span><span class="gun-bars" title="Power ${gun}">${bars}</span></div>
    <div class="run-stats"><span title="Best combo">🔥 ${r.bestChain || 0}</span><span title="Grazes">✨ ${r.grazes || 0}</span>${nightmare ? `<span title="Bosses beaten without a scratch">🏅 ${r.flawless || 0}</span>` : ''}</div>
  </div>`;
}

// Your run, roguelite style: what you built (weapons, relics, deals, synergies) and what did the damage
function runPanel(r) {
  const weapons = Object.entries(r.weapons || {})
    .filter(([id]) => R.WEAPONS[id])
    .map(([id, lv]) => {
      const evo = (r.evolved || []).includes(id) && R.EVOLUTIONS[id];
      const st = r.stars?.[id] || 0; // (★ power stars past the top level)
      return `<span class="run-w${evo ? ' evo' : ''}" title="${esc(evo ? evo.name : R.WEAPONS[id].name)}${st ? ` ★${st}` : ''}">${evo ? evo.icon : R.WEAPONS[id].icon}<i>${evo ? '★' : lv}${st ? `+${st}` : ''}</i></span>`;
    })
    .join('');
  const relics = (r.relics || []).filter((id) => R.RELICS[id]).map((id) => `<span class="run-relic ${R.RELICS[id].rarity}" title="${esc(R.RELICS[id].name)}">${R.RELICS[id].icon}</span>`).join('');
  const pacts = (r.pacts || []).filter((id) => R.PACTS[id]).map((id) => `<span class="run-relic pact" title="${esc(R.PACTS[id].name)}">${R.PACTS[id].icon}</span>`).join('');
  const syn = (r.synergies || []).filter((id) => R.SYNERGIES[id]).map((id) => `<span class="run-syn" title="${esc(R.SYNERGIES[id].name)}">${R.SYNERGIES[id].icons.join('')}</span>`).join('');
  const icon = (s) => R.WEAPONS[s]?.icon || { special: R.HEROES[r.hero]?.special.icon || '🌟', bomb: '💣', power: '🎁', volcano: '🌋', storm: '⛈️', perfect: '💯', chord: '🎸', hedgehog: '🦔', buddy: '☃️', sleigh: '🛷' }[s] || '❔';
  const dmg = (r.damage || []).map(([s, pct]) => `<div class="dmg-row"><span class="dmg-icon">${icon(s)}</span><span class="dmg-bar"><i style="width:${Math.max(3, Math.min(100, pct))}%"></i></span><b>${pct}%</b></div>`).join('');
  return `<div class="run">
    <div class="run-title">YOUR RUN</div>
    <div class="run-build">${weapons}${relics || pacts ? `<span class="run-sep"></span>${relics}${pacts}` : ''}${syn ? `<span class="run-sep"></span>${syn}` : ''}</div>
    ${dmg ? `<div class="run-dmg">${dmg}</div>` : ''}
    <div class="run-stats"><span title="Best combo">🔥 ${r.bestChain || 0}</span><span title="Grazes">✨ ${r.grazes || 0}</span></div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Following the server
// ---------------------------------------------------------------------------
let lastLobbyKey = '';
let lastResultsKey = '';
onState((st) => {
  sync();
  if (st.phase === 'lobby') {
    const key = JSON.stringify([st.players.map((p) => [p.id, p.name, p.hero, p.hat, p.connected]), st.settings, st.hostId, st.you]);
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
  Book.finish();
  send('leave').catch(() => {});
  try {
    localStorage.removeItem('emo-seat');
  } catch {
    /* fine */
  }
  store.state = null;
  store.code = null;
  forgetMinis();
  history.replaceState(null, '', '/emoji');
  renderHome();
  show('home');
}

socket.on('problem', (msg) => toast(msg));
socket.on('server-restart', ({ in: s }) => toast(`The server restarts in ${s} s`));
socket.on('connect', () => {
  // coming back after a blip: take our seat again
  const code = store.code;
  if (code) send('join', { code, token: saved.get('token.' + code), name: saved.get('name', ''), hero, hat: myHat() }).catch(() => {});
});

initGame({ el: $('#game-canvas'), exit: leave });
renderHome();
show('home');

// back from the arcade's "return to your match" link: take the seat again without asking
{
  const code = (new URLSearchParams(location.search).get('join') || '').toUpperCase();
  const token = code && saved.get('token.' + code);
  if (token) send('join', { code, token, name: saved.get('name', ''), hero, hat: myHat() }).catch(() => {});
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
