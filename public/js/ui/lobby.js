// The docking bay: customise your suit, see who's aboard, and (host/Captain)
// choose the roles and launch.
import { isUnlocked, UNLOCKS } from '../progress.js';
import { $, el, clear, problem, toast } from '../util.js';
import { store, send, suitHex, isController, isCaptain, scriptInfo, scriptRoleIds } from '../store.js';
import { HAT_LABELS, PET_LABELS } from '../world/avatar.js';
import { sfx } from '../audio.js';
import { rememberLook } from './extras.js';

let rolePicks = null; // array of role ids when hand-picking
let scriptHelp = false; // the "how this script plays" panel is open

// ideas for the "finish the sentence" box (ARIA works the bio into the story if you get eaten)
const BIO_HINTS = ['allergic to zero gravity', 'afraid of the ship cat', 'secretly the best at noodles', 'three raccoons in a trench coat', 'banned from the observation deck', 'convinced the hamsters are watching', 'definitely not a Parasite', 'powered entirely by snacks', 'on a first-name basis with the airlock', 'the reason the vending machine is broken'];

export function initLobby({ onLeave }) {
  $('lobby-bio').placeholder = BIO_HINTS[Math.floor(Math.random() * BIO_HINTS.length)];
  $('lobby-copy').addEventListener('click', () => {
    const url = `${location.origin}/?join=${store.state.code}`;
    navigator.clipboard?.writeText(url).then(() => toast('Invite link copied!'), () => prompt('Copy this link:', url));
  });
  $('lobby-leave').addEventListener('click', onLeave);
  // the QR code: click for a big one to hold up to the camera on a video call
  $('lobby-qr').addEventListener('click', () => {
    const big = el('img', { src: $('lobby-qr').src, alt: 'QR code: scan to join', className: 'qr-big' });
    import('./rolecard.js').then(({ openModal }) => openModal(el('div', { className: 'qr-modal' }, el('h2', {}, `📱 Scan to join ${store.state.shipName || 'the ship'}`), big, el('p', { className: 'hint' }, `Or go to ${location.host} and enter the code ${store.state.code}.`))));
  });
}

function setLook(change) {
  const current = store.state.players.find((p) => p.id === store.me)?.cosmetics;
  if (!current) return;
  const look = { ...current, ...change };
  send('look', { look }).then(() => {
    sfx('pop');
    rememberLook(look); // your next ship starts with the same look
  }).catch((e) => problem(e.message));
}

export function renderLobby(state) {
  $('lobby-code').textContent = state.code;
  const qr = `/qr.svg?code=${state.code}`;
  if (!$('lobby-qr').src.endsWith(qr)) $('lobby-qr').src = qr;
  const captain = isCaptain();
  $('lobby-wardrobe').hidden = captain;
  $('lobby-captain-note').hidden = !captain;
  const mine = state.players.find((p) => p.id === store.me)?.cosmetics;
  const data = store.data;

  if (mine) {
    const taken = new Set(state.players.filter((p) => p.id !== store.me).map((p) => p.cosmetics.suit));
    clear($('pick-suit'), ...Object.entries(data.suits).map(([id, hex]) =>
      el('button', { className: `swatch ${mine.suit === id ? 'selected' : ''} ${taken.has(id) ? 'taken' : ''}`, style: { background: hex }, title: id, disabled: taken.has(id), onclick: () => setLook({ suit: id }) }),
    ));
    // unlockable items show a lock and how to earn them (progress.js)
    // a big picture per item; the name is the tooltip (and a lock badge for ones still to earn)
    const chip = (id, selected, label, pick) => {
      const open = isUnlocked(id);
      const [icon, ...words] = label.split(' ');
      const name = id === 'none' ? 'None' : words.join(' ') || label;
      return el('button', {
        className: `chip look-tile ${selected ? 'selected' : ''} ${open ? '' : 'locked'}`,
        title: open ? name : `🔒 ${name}: ${UNLOCKS[id].hint}`, 'aria-label': name,
        onclick: () => (open ? pick() : problem(`🔒 ${UNLOCKS[id].label}: ${UNLOCKS[id].hint} to unlock it.`)),
      }, id === 'none' ? '🚫' : icon, open ? null : el('i', { className: 'lock' }, '🔒'));
    };
    clear($('pick-hat'), ...data.hats.map((h) => chip(h, mine.hat === h, HAT_LABELS[h] || h, () => setLook({ hat: h }))));
    clear($('pick-visor'), ...Object.entries(data.visors).map(([id, hex]) => {
      const open = isUnlocked(id);
      return el('button', {
        className: `swatch ${mine.visor === id ? 'selected' : ''} ${open ? '' : 'locked'}`, style: { background: hex }, title: open ? id : `🔒 ${UNLOCKS[id].hint}`,
        onclick: () => (open ? setLook({ visor: id }) : problem(`🔒 ${UNLOCKS[id].label}: ${UNLOCKS[id].hint} to unlock it.`)),
      }, open ? '' : '🔒');
    }));
    clear($('pick-pet'), ...data.pets.map((p) => chip(p, mine.pet === p, PET_LABELS[p] || p, () => setLook({ pet: p }))));
  }

  const n = state.players.length;
  const ctl = isController();
  $('lobby-count').textContent = `(${n}/${data.maxPlayers})`;
  clear($('lobby-players'), ...state.players.map((p, i) =>
    el('li', {},
      el('span', { className: 'seatno' }, i + 1),
      el('span', { className: 'dot', style: { background: suitHex(p) } }),
      el('span', { className: 'name' }, p.name, p.id === store.me ? ' (you)' : '', p.id === state.hostId ? ' 👑' : '', p.bio ? el('small', { className: 'bio' }, `is ${p.bio}`) : null),
      ctl ? el('button', { className: 'ghost', title: 'Move up', onclick: () => send('seat', { id: p.id, dir: -1 }).catch((e) => problem(e.message)) }, '▲') : null,
      ctl ? el('button', { className: 'ghost', title: 'Move down', onclick: () => send('seat', { id: p.id, dir: 1 }).catch((e) => problem(e.message)) }, '▼') : null,
      ctl && p.id !== store.me ? el('button', { className: 'ghost', title: 'Remove', onclick: () => confirm(`Remove ${p.name}?`) && send('kick', { id: p.id }).catch((e) => problem(e.message)) }, '✕') : null,
    ),
  ));

  renderScript(state, ctl);
  const setup = $('lobby-setup');
  const wait = $('lobby-wait');
  if (!ctl && state.hostAway && state.players.length >= data.minPlayers) {
    // the host has gone quiet: anyone can launch so the group isn't stuck
    wait.textContent = 'The host seems to be away. Anyone can launch the ship.';
    clear(setup, el('button', { className: 'primary big', onclick: () => send('start').then(() => sfx('whoosh')).catch((e) => problem(e.message)) }, '🚀 Launch the ship'));
    return;
  }
  if (!ctl) {
    clear(setup);
    wait.textContent = state.mode === 'captain'
      ? `Captain ${state.captain?.name || ''} will launch the ship when everyone is ready.`
      : 'The host (👑) will launch the ship when everyone is ready.';
    return;
  }
  wait.textContent = '';
  wait.title = state.mode === 'captain' ? 'You are the Captain: you will see everything and run the game.' : 'You are the host. ARIA (the autopilot) will run the game; you play too.';
  const script = scriptInfo(state.script);
  const needed = Math.max(data.minPlayers, script.minPlayers);
  const enough = n >= needed;
  const dist = data.distribution[n];
  const pace = el('select', { onchange: (e) => send('pace', { pace: Number(e.target.value) }).catch((er) => problem(er.message)) },
    el('option', { value: 1.3, selected: state.pace === 1.3 }, '🐢 Relaxed'),
    el('option', { value: 1, selected: state.pace === 1 }, '⏱️ Standard'),
    el('option', { value: 0.7, selected: state.pace === 0.7 }, '⚡ Quick'),
  );
  const picking = !!rolePicks;
  const roleToggle = el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: picking, onchange: (e) => { rolePicks = e.target.checked ? [...(state.customRoles || [])] : null; if (!rolePicks) send('roles', { roles: null }).catch(() => {}); renderLobby(store.state); } }), '🎲 Pick roles myself');
  roleToggle.title = 'Otherwise ARIA deals a balanced random set.';
  clear(setup,
    el('h3', {}, '🚀 Launch settings'),
    el('label', {}, 'Pace', pace),
    enough && dist ? teamChips(dist, script, n) : el('div', { className: 'hint warn' }, `👥 ${n}/${needed}`),
    roleToggle,
    picking ? rolePicker(state, n) : null,
    state.practice ? null : el('label', { className: 'check', title: 'Anyone can find this ship under "Public ships" on the title screen and join.' },
      el('input', { type: 'checkbox', checked: !!state.isPublic, onchange: (e) => send('public', { on: e.target.checked }).catch((er) => problem(er.message)) }),
      '📢 Public ship'),
    el('button', { className: 'secondary', onclick: () => send('shuffle-seats').catch((e) => problem(e.message)) }, '🔀 Shuffle seats'),
    // robot crewmates fill empty seats
    el('div', { className: 'row robot-row' },
      el('button', { className: 'small', disabled: n >= data.maxPlayers, title: 'A robot crewmate fills an empty seat. It plays, votes and lies like anyone else.', onclick: () => send('add-bot').then(() => sfx('join')).catch((e) => problem(e.message)) }, '🤖 Add a robot'),
      state.players.some((p) => p.bot) ? el('button', { className: 'small ghost', onclick: () => send('remove-bots').catch((e) => problem(e.message)) }, '🧹 Remove robots') : null,
    ),
    el('button', {
      className: 'primary big', disabled: !enough,
      onclick: () => {
        const go = () => send('start').then(() => sfx('whoosh')).catch((e) => problem(e.message));
        if (rolePicks) send('roles', { roles: rolePicks }).then(go).catch((e) => problem(e.message));
        else go();
      },
    }, enough ? '🚀 Launch the ship' : `Waiting for crew (${n}/${needed})`),
  );
}

// How the ship splits up, as coloured chips: "4 Crew  1 Drifter  1 Saboteur  1 Parasite"
function teamChips(dist, script, n) {
  const T = store.data.types;
  const parts = [['crew', dist[0]], ['drifter', dist[1]], ['saboteur', dist[2]], ['parasite', 1]].filter(([, k]) => k > 0);
  return el('div', { className: 'team-chips', title: n <= 4 ? 'Short Haul: a quick game' : '' },
    ...parts.map(([t, k]) => el('span', { className: 'team-chip', style: { color: T[t]?.color, borderColor: T[t]?.color } }, el('b', {}, k), ` ${t === 'parasite' && script.demons.length > 1 ? 'Demon' : T[t]?.name || t}`)));
}

function rolePicker(state, n) {
  const data = store.data;
  const dist = data.distribution[n];
  if (!dist) return el('p', { className: 'hint' }, 'Add more players first.');
  const withSmuggler = rolePicks.includes('smuggler');
  const want = { crew: dist[0] - (withSmuggler ? 2 : 0), drifter: dist[1] + (withSmuggler ? 2 : 0), saboteur: dist[2], parasite: 1 };
  const groups = ['parasite', 'saboteur', 'drifter', 'crew'];
  return el('div', {},
    el('div', { className: 'hint' }, groups.map((t) => `${data.types[t].name}: ${rolePicks.filter((r) => data.roles[r].type === t).length}/${want[t]}`).join(' · ')),
    el('div', { className: 'role-picker' }, ...groups.flatMap((type) =>
      scriptRoleIds(type, state.script).map((id) => {
        const r = data.roles[id];
        const locked = r.minPlayers > n;
        return el('label', { className: locked ? 'locked' : '', title: r.ability },
          el('input', { type: 'checkbox', checked: rolePicks.includes(id), disabled: locked, onchange: (e) => { if (e.target.checked) rolePicks.push(id); else rolePicks = rolePicks.filter((x) => x !== id); renderLobby(store.state); } }),
          `${r.icon} ${r.name}`, el('span', { className: 'muted' }, ` · ${data.types[type].name}${locked ? ` (${r.minPlayers}+)` : ''}`),
        );
      }),
    )),
  );
}

// Which script (cast of characters and story) the ship plays. The host picks; everyone sees.
function renderScript(state, ctl) {
  const box = $('lobby-script');
  const scripts = Object.values(store.data.scripts || {});
  if (!scripts.length) return clear(box);
  const mine = scriptInfo(state.script);
  const n = state.players.length;
  const card = (s) => el('button', {
    className: `script-card ${s.id === mine.id ? 'selected' : ''}`, disabled: !ctl || s.id === mine.id, title: s.blurb,
    onclick: () => send('script', { id: s.id }).then(() => { rolePicks = null; sfx('pop'); }).catch((e) => problem(e.message)),
  }, el('span', { className: 'script-ico' }, s.icon), el('b', {}, s.name), el('small', { className: 'script-min' }, s.minPlayers > 3 ? `👥 ${s.minPlayers}+` : '👥 any'));
  clear(box,
    el('h3', {}, '🎭 Script'),
    ctl ? el('div', { className: 'script-cards' }, ...scripts.map(card)) : el('div', { className: 'script-current' }, el('span', { className: 'script-ico' }, mine.icon), el('div', {}, el('b', {}, mine.name), el('small', {}, mine.tagline))),
    el('button', { className: 'small ghost', onclick: () => { scriptHelp = !scriptHelp; renderLobby(store.state); } }, scriptHelp ? 'Hide the rules ▲' : 'ℹ️ How this script plays ▼'),
    scriptHelp ? el('div', { className: 'script-help' }, el('p', {}, mine.blurb), el('ul', {}, ...mine.rules.map((r) => el('li', {}, r)))) : null,
    n < mine.minPlayers ? el('div', { className: 'hint warn' }, `${mine.name} needs ${mine.minPlayers}+ players (you have ${n}).`) : null,
  );
}

export function resetLobbyPicks() {
  rolePicks = null;
}
