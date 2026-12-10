// Night: the action card for roles that wake, the drawing pad for everyone.
import { $, el, clear, problem, toast, formatTime } from '../util.js';
import { store, send, role, suitHex, serverNow } from '../store.js';
import { sfx } from '../audio.js';

const INSTRUCTIONS = {
  airlocktech: () => 'Rig the airlock for a player: if they are airlocked tomorrow, they survive. (Not the same player twice in a row.)',
  mutagen: () => 'Choose a player. If they are infected, they burst tonight.',
  blacksmith: () => 'Once per game: forge a Shield for a guest. It saves them from one murder. Or wait.',
  avenger: () => 'A Traitor was banished today. Choose a guest to die tonight.',
  singularity: (prompt) => (prompt?.charged ? '🌀 Fully charged: choose 3 victims!' : 'Choose a victim. Or choose YOURSELF to charge up: nobody dies tonight, then 3 tomorrow.'),
  leech: () => (store.state?.night === 1 ? 'Choose your host. Their ability breaks, and you cannot die while they live.' : 'Choose a victim. (Not your host!)'),
  fireeater: () => 'Choose 2 victims to burn.',
  jackpot: () => 'Choose 3 players for the wheel. At dawn each picks LIVE or DIE.',
  mould: () => 'Choose a victim. Your spores already break your nearest Crew neighbours.',
  husk: () => 'Nobody died today, so you feed: choose a victim.',
  count: () => 'Choose a guest. Your first bite turns a Faithful into a Traitor.',
  poisoner: () => 'Choose a guest to poison. They drop dead at the end of tomorrow.',
  hacker: (n) => `Choose a player to glitch. Their ability malfunctions tonight and tomorrow.`,
  jester: () => 'Choose a player to prank. All tomorrow they will see things that are not there: fake crewmates, a space whale, whispers from nobody… and a fake clue.',
  medic: () => 'Choose a player (not yourself) to shield from the Parasite tonight.',
  parasite: () => 'Choose a victim. (Choose yourself to jump hosts: you die and a Saboteur becomes the Parasite.)',
  scanner: () => 'Choose 2 players to scan for the Parasite.',
  droid: () => 'Choose your master. Tomorrow you may only vote when they vote.',
  reflection: () => 'Choose a victim. (Choose yourself to jump hosts: you die and a Saboteur becomes the Reflection.) While you live, all Crew information is false.',
  liontamer: () => 'Choose the player you think is the Parasite. If you are right, it is stopped tonight and learns who you are. (Not the same player two nights in a row.)',
  palmreader: () => 'Choose a player (not yourself): you will see two roles for them, one good and one evil. One of the two is their real role.',
  stagehand: () => 'Choose 2 living players (not yourself): you learn how many of them were woken tonight by their own abilities.',
  magician: () => 'Once per game: choose a DEAD player. If they were Crew, they come back to life at dawn. Or save your trick for later.',
  knifethrower: () => 'Once per game: choose a player. They die tonight, even if protected. Or save your knife for later.',
  headtraitor: () => 'Choose a guest to murder. (Not yourself.) A Shield or the Guardian can stop it, and then nobody dies.',
  seer: () => 'Once per game: choose a player. You learn whether they are a Traitor. If they are, they learn who you are. Or keep your crystal ball for later.',
  guardian: () => 'Choose a player (not yourself, and not the same one as last night): the Traitors cannot murder them tonight.',
  recruiter: () => 'Once per game: choose a Faithful player. At dawn they get a black envelope: they can accept and become a Traitor, or refuse. Or save it for later.',
  blackmailer: () => 'Choose a player (not yourself). Tomorrow they cannot nominate, and their vote is ignored.',
  hexer: () => 'Choose a player to hex. If they nominate tomorrow, they die on the spot. (They are not told.)',
  carrier: () => 'Choose a player to infect. They are told at once, and burst when the next night ends unless a Vaccinator cures them.',
  vaccinator: () => 'Choose a player (not yourself, and not the same one as last night). If they are infected they are cured; if not, they cannot be infected tonight.',
  tracer: () => 'Choose 2 players (not yourself): you learn how many of them are infected.',
  donor: () => 'Once per game: choose an INFECTED player. They are cured, and you catch it instead. Or save your blood for later.',
  bioterrorist: () => 'Once per game: choose a player. They are infected too, as if the Carrier had picked them. Or save it for later.',
  quack: () => 'Choose a player. They are told they have a fever, but they are NOT infected.',
  quartermaster: () => 'Once per game: choose 2 players. You learn if they are on the same team. Or save your one look for later.',
  pathfinder: () => 'Choose a player (not yourself): you learn every room they walked into today.',
  framer: () => 'Choose a player (not yourself). Until the next night, every scan, check and shot sees them as the Parasite.',
  pickpocket: () => 'Choose a player (not yourself). You get a copy of the message they are sent tonight, or learn that they got none.',
  pharmacist: () => 'Choose a player. No vaccine works on them tonight: a cure fails, and a shield fails.',
  cuckoo: () => 'Choose a victim. (Once per game, if you choose a Drifter, you die instead and THEY become the Cuckoo.)',
};

// The night action as a picture: [icon, VERB, effect]. The full sentence above stays as the ⓘ / tooltip, so no
// rule is lost; the strip leaves out "(not yourself)", "once per game" and "not twice" (the tiles and chips show those).
const ACTIONS = {
  medic: ['🛡️', 'SHIELD', '🔪✖ tonight'],
  parasite: ['🔪', 'KILL', ''],
  scanner: ['🔍', 'SCAN', '🦑? → 🌅'],
  poisoner: ['☠️', 'POISON', '💀 end of tomorrow'],
  hacker: ['⚡', 'GLITCH', 'ability ✖ tonight + tomorrow'],
  jester: ['🃏', 'PRANK', '👻🐋 fakes all tomorrow'],
  droid: ['🤖', 'MASTER', '🗳️ only when they vote'],
  reflection: ['🪞', 'KILL', 'all Crew info is false'],
  liontamer: ['🦁', 'TAME', 'right? 🦑 stopped, learns you'],
  palmreader: ['🖐️', 'READ', '😇 role or 😈 role: 1 is true'],
  stagehand: ['🎭', 'WATCH', '# woken tonight → 🌅'],
  magician: ['🎩', 'REVIVE', 'Crew → ✨ alive at 🌅'],
  knifethrower: ['🔪', 'THROW', '💀 even if 🛡️'],
  headtraitor: ['🗡️', 'MURDER', '🛡️ stops it'],
  seer: ['🔮', 'LOOK', 'Traitor? → they learn you'],
  guardian: ['🛡️', 'GUARD', '🗡️✖ tonight'],
  recruiter: ['✉️', 'RECRUIT', '🌅 envelope: join or refuse'],
  blackmailer: ['🤐', 'GAG', 'tomorrow ☝️✖ 🗳️✖'],
  hexer: ['🪄', 'HEX', '☝️ tomorrow → 💀 (secret)'],
  carrier: ['🦠', 'INFECT', '💥 next night · 💉 cures'],
  vaccinator: ['💉', 'VACCINATE', '🤒 cured · else immune tonight'],
  tracer: ['🧪', 'TEST', '# infected → 🌅'],
  donor: ['🩸', 'DONATE', 'they are cured, you catch it'],
  bioterrorist: ['☣️', 'INFECT', 'like the Carrier'],
  quack: ['🤒', 'FAKE FEVER', 'told fever, NOT infected'],
  quartermaster: ['⚖️', 'COMPARE', 'same team? → 🌅'],
  pathfinder: ['🧭', 'TRACK', '🚪 rooms they visited today'],
  framer: ['🖼️', 'FRAME', 'looks like 🦑 to all checks'],
  pickpocket: ['👛', 'PICK', '📜 copy of their message'],
  pharmacist: ['💊', 'SPOIL', '💉✖ 🛡️✖ tonight'],
  airlocktech: ['🔧', 'RIG', '🚪 airlocked → survives'],
  mutagen: ['🧬', 'MUTATE', '🤒 → 💥 tonight'],
  blacksmith: ['🛡️', 'FORGE', 'stops 1 murder'],
  avenger: ['⚔️', 'AVENGE', '💀 tonight'],
  singularity: ['🌀', 'DEVOUR', ''],
  fireeater: ['🔥', 'BURN', ''],
  jackpot: ['🎰', 'SPIN', '🌅 each picks LIVE or DIE'],
  mould: ['🍄', 'KILL', 'spores break Crew neighbours'],
  husk: ['🧟', 'FEED', 'nobody died today'],
  count: ['🧛', 'BITE', '1st bite: Faithful → Traitor'],
  cuckoo: ['🐦', 'KILL', '1×: a Drifter → you die, they become the Cuckoo'],
};
function actionFor(prompt, r) {
  if (prompt.role === 'leech') return store.state?.night === 1 ? { icon: '🩸', verb: 'LATCH', effect: 'ability ✖ · you can\'t die while they live' } : { icon: '🩸', verb: 'FEED', effect: '' };
  if (prompt.role === 'singularity' && prompt.charged) return { icon: '🌀', verb: 'DEVOUR', effect: '🌀 charged: 3 victims' };
  const a = ACTIONS[prompt.role];
  return a ? { icon: a[0], verb: a[1], effect: a[2] } : { icon: r?.icon || '🌙', verb: 'CHOOSE', effect: '' };
}
// roles that can pick themselves for a special move: that tile goes last, dashed, with what it does
const SELF_MOVE = {
  parasite: ['🔄 Jump host', '💀 → 🦑'],
  reflection: ['🔄 Jump host', '💀 → 🪞'],
  singularity: ['🌀 Charge up', '0 tonight → 3 tomorrow'],
};

let chosen = [];
let lastNight = null;
let dirty = false; // something has been drawn that is not pinned up yet
let lastAutoPin = 0;

// ---------------------------------------------------------------------------
// "I'm done": the night ends when everyone is ready (or when the timer runs out)
// ---------------------------------------------------------------------------

function renderReady(state) {
  const you = state.you;
  const btn = $('night-ready');
  const needsChoice = !!(you.alive && you.prompt && !you.prompt.done) || !!(you.blackbox && !you.blackbox.done);
  const count = `${new Set([...(state.ready || []), ...(state.afk || [])]).size}/${state.readyNeeded || 0}`;
  btn.disabled = needsChoice;
  btn.classList.toggle('on', !!you.ready);
  btn.textContent = needsChoice ? '🌙 Choose first' : you.ready ? `✓ Ready ${count}` : `🌙 Ready ${count}`;
  btn.title = you.ready ? 'Tap to wait after all' : 'When everyone is ready, dawn comes early.';
  updateNightNote();
}

function updateNightNote() {
  const state = store.state;
  const note = $('night-ready-note');
  if (!note || !state || state.phase !== 'night') return;
  const left = state.phaseEndsAt ? Math.max(0, state.phaseEndsAt - serverNow()) : null;
  // the big clock at the top already counts down; this only says what Ready did
  note.textContent = state.you?.ready ? '⏳ Waiting for the others…' : '';
  note.title = left == null ? '' : `Dawn comes by itself in ${formatTime(left)}.`;
}

// Pin whatever is on the canvas. auto: nobody pressed the button (the night is ending, or they pressed Ready).
function pinDrawing(auto = false) {
  const canvas = $('draw-canvas');
  if (!canvas || !dirty) return Promise.resolve(false);
  dirty = false;
  return send('drawing', { data: canvas.toDataURL('image/png'), signed: $('draw-signed').checked })
    .then(() => {
      sfx('chime');
      $('draw-send').textContent = 'Pinned! (send again to replace)';
      if (auto) toast('🎨 Your drawing was pinned to the wall for you.', 'info', 4000);
      return true;
    })
    .catch((e) => {
      dirty = true; // try again
      if (!auto) problem(e.message);
      return false;
    });
}

// The night just ended: a drawing still not pinned is sent straight away (the server takes it for a few seconds more).
export function flushDrawing() {
  return pinDrawing(true);
}

function nightNote(r, state) {
  if (!r) return 'Sleep tight.';
  if (r.type === 'parasite' && !state.you.prompt && state.night > 1 && state.you.role === 'husk') return '🧟 Somebody died today, so you go hungry tonight.';
  if (r.type === 'parasite' && !state.you.prompt) return '🤫 No hunting tonight. Plan your cover story (R).';
  if (r.night?.other && !r.night.first && state.night === 1) return '😴 You wake from tomorrow night.';
  if (r.night?.first || r.night?.other) return '🌅 Your news comes at dawn.';
  return '😴 You sleep tonight. 🎨 Paint something?';
}

export function renderNight(state) {
  const you = state.you;
  const box = $('night-action');
  $('night-title').textContent = `Night ${state.night}`;
  if (state.night !== lastNight) {
    lastNight = state.night;
    chosen = [];
    resetDrawing();
  }
  if (!you || you.isCaptain) return;
  renderReady(state);
  const r = role(you.role);

  if (you.blackbox && !you.blackbox.done) {
    return renderPicker(box, state, {
      icon: '📼', title: 'Your Black Box activates!', text: 'You were killed in the night. With your last flicker of power, choose a player to learn their role.', choose: 1, target: 'any', notSelf: false,
      act: { icon: '📼', verb: 'LEARN A ROLE', effect: '' },
    });
  }
  if (!you.alive) {
    clear(box, el('h3', {}, '👻 You are a ghost'), el('p', {}, 'The dead do not wake at night, but they can still paint, gossip on the ghost channel and update their bet on the Parasite. Tomorrow, while the crew explores, you can haunt them. You can still talk, and you have ' + (you.ghostVote ? 'one ghost vote left.' : 'no vote left.')));
    return;
  }
  const prompt = you.prompt;
  if (!prompt) {
    clear(box,
      el('div', { className: 'role-line' }, el('span', { className: 'ico' }, r?.icon || '😴'), el('div', {}, el('h3', {}, r ? r.name : 'Asleep'), el('div', { className: 'hint' }, 'Nothing to choose tonight.'))),
      el('p', {}, nightNote(r, state)),
    );
    return;
  }
  if (prompt.done) {
    // the chosen players as tokens stamped with the action, then a lock and a slow ⏳
    const act = actionFor(prompt, r);
    const picks = (prompt.chosen || []).map((id) => state.players.find((p) => p.id === id)).filter(Boolean);
    clear(box,
      el('div', { className: 'role-line' }, el('span', { className: 'ico' }, r.icon), el('h3', {}, r.name)),
      el('div', { className: 'act-done', title: picks.length ? `You chose ${picks.map((p) => p.name).join(' & ')}. Now wait for dawn…` : 'You are saving it for another night. Now wait for dawn…' },
        picks.length
          ? picks.map((p) => el('span', { className: 'act-token' }, el('i', { style: { background: suitHex(p) } }, el('em', {}, act.icon)), el('b', {}, p.name)))
          : el('span', { className: 'once-chip' }, '💤 1×'),
        el('span', { className: 'act-wait' }, '🔒 ⏳')));
    return;
  }
  renderPicker(box, state, { icon: r.icon, title: r.name, text: INSTRUCTIONS[prompt.role]?.(prompt) || 'Choose.', choose: prompt.choose, target: prompt.target, notSelf: prompt.notSelf, once: prompt.once, act: actionFor(prompt, r), self: !prompt.charged && SELF_MOVE[prompt.role], lastPick: prompt.lastPick });
}

let showRule = false; // the ⓘ toggle: the full sentence under the strip
let shownSlots = []; // what the slots showed last render, so only a newly filled one pops

function renderPicker(box, state, opts) {
  const { icon, title, text, choose, target, notSelf, once, act = { icon, verb: 'CHOOSE', effect: '' }, self = null, lastPick = null } = opts;
  const you = state.you;
  const options = state.players.filter((p) => (target === 'any' || (target === 'dead' ? !p.alive : p.alive)) && !(notSelf && p.id === you.id));
  const redraw = () => renderPicker(box, store.state, opts);
  const toggle = (id) => {
    if (chosen.includes(id)) chosen = chosen.filter((x) => x !== id);
    else {
      chosen.push(id);
      if (chosen.length > choose) chosen.shift();
    }
    sfx('click');
    redraw();
  };
  const tile = (p) => {
    const last = !!lastPick && p.id === lastPick;
    return el('button', {
      className: `pick ${chosen.includes(p.id) ? 'chosen' : ''} ${p.alive ? '' : 'dead'} ${last ? 'last' : ''}`, disabled: last,
      title: last ? 'Picked last night: not twice in a row' : '', onclick: () => toggle(p.id),
    }, el('span', { className: 'dot', style: { background: suitHex(p) } }), `${p.name}${p.id === you.id ? ' (you)' : ''}${p.alive ? '' : ' 👻'}`,
    last ? el('span', { className: 'last-badge', title: 'Picked last night' }, '🚫🌙') : null);
  };
  // a self-move (jump host, charge up) is its own dashed tile at the end, saying what it does
  const selfTile = self && options.some((p) => p.id === you.id)
    ? el('button', { className: `pick self-move ${chosen.includes(you.id) ? 'chosen' : ''}`, title: text, onclick: () => toggle(you.id) }, self[0], el('small', {}, self[1]))
    : null;
  const list = el('div', { className: 'pick-list' }, ...options.filter((p) => !(selfTile && p.id === you.id)).map(tile), selfTile);
  const slots = el('span', { className: 'slots' }, ...Array.from({ length: choose }, (_, i) => {
    const p = chosen[i] && state.players.find((x) => x.id === chosen[i]);
    return el('i', { className: p ? `on${shownSlots[i] !== chosen[i] ? ' pop' : ''}` : '', style: p ? { background: suitHex(p) } : null });
  }));
  shownSlots = [...chosen];
  const confirm = el('button', {
    className: 'primary', disabled: chosen.length !== choose,
    onclick: () => {
      send('choose', { targets: chosen }).then(() => sfx('lock')).catch((e) => problem(e.message));
    },
  }, chosen.length === choose ? `🔒 ${act.verb}` : `${choose - chosen.length} ○`);
  // a once-per-game ability can be saved for another night
  const save = once ? el('button', { className: 'ghost small', title: 'Not tonight: save it for later', onclick: () => send('choose', { targets: [] }).then(() => sfx('click')).catch((e) => problem(e.message)) }, '💤 Save it') : null;
  clear(box,
    el('div', { className: 'role-line' }, el('span', { className: 'ico' }, icon), el('h3', {}, title),
      once
        ? el('span', { className: 'once-chip', title: 'Once per game. If you don\'t choose, you simply save it for another night.' }, '1×')
        : el('span', { className: 'rnd-chip', title: 'If you don\'t choose in time, ARIA picks at random.' }, '🎲')),
    el('div', { className: 'act-strip', title: text },
      el('span', { className: 'act-ico' }, act.icon), el('b', { className: 'act-verb' }, act.verb), slots,
      el('button', { className: 'small ghost act-info', title: text, 'aria-label': 'What does this do?', onclick: () => { showRule = !showRule; redraw(); } }, 'ⓘ')),
    act.effect ? el('div', { className: 'act-effect' }, act.effect) : null,
    showRule ? el('p', { className: 'act-rule' }, text) : null,
    options.length ? list : el('p', { className: 'hint' }, 'Nobody to choose yet.'),
    confirm,
    save,
  );
}

// ---------------------------------------------------------------------------
// Drawing pad
// ---------------------------------------------------------------------------

const COLORS = ['#111111', '#ffffff', '#d7263d', '#f08a24', '#f5d327', '#7fe33b', '#1f8f4e', '#38d6e8', '#1f5fd1', '#7b3fe4', '#ee6fb6', '#7a4e2d'];
const BG = '#f6f3ea';
let pen = { color: '#111111', size: 4 };
let drawing = false;
let last = null;

export function initDrawing() {
  const canvas = $('draw-canvas');
  const g = canvas.getContext('2d');
  resetDrawing();
  const tools = $('draw-tools');
  const renderTools = () => {
    clear(tools,
      ...COLORS.map((c) => el('button', { className: `pen ${pen.color === c ? 'selected' : ''}`, style: { background: c }, title: c, onclick: () => { pen.color = c; renderTools(); } })),
      el('button', { className: `size ${pen.color === BG ? 'selected' : ''}`, onclick: () => { pen.color = BG; renderTools(); } }, '🧽 Eraser'),
      ...[[2, 'S'], [5, 'M'], [12, 'L']].map(([s, label]) => el('button', { className: `size ${pen.size === s ? 'selected' : ''}`, onclick: () => { pen.size = s; renderTools(); } }, label)),
    );
  };
  renderTools();

  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * canvas.width, y: ((e.clientY - r.top) / r.height) * canvas.height };
  };
  canvas.addEventListener('pointerdown', (e) => {
    drawing = true;
    dirty = true;
    last = pos(e);
    canvas.setPointerCapture(e.pointerId);
    g.fillStyle = pen.color;
    g.beginPath();
    g.arc(last.x, last.y, pen.size / 2, 0, Math.PI * 2);
    g.fill();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const p = pos(e);
    g.strokeStyle = pen.color;
    g.lineWidth = pen.size;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(last.x, last.y);
    g.lineTo(p.x, p.y);
    g.stroke();
    last = p;
  });
  const stop = () => (drawing = false);
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  $('draw-clear').addEventListener('click', resetDrawing);
  $('draw-send').addEventListener('click', () => {
    dirty = true;
    pinDrawing(false);
  });

  // Ready: pin the drawing first (readying may be the very thing that ends the night)
  $('night-ready').addEventListener('click', async () => {
    const up = !store.state?.you?.ready;
    if (up) await pinDrawing(true);
    send('ready', { on: up }).then(() => sfx(up ? 'lock' : 'click')).catch((e) => problem(e.message));
  });

  // In the last few seconds, anyone who has started drawing gets their picture pinned automatically
  setInterval(() => {
    const state = store.state;
    updateNightNote();
    if (!dirty || state?.phase !== 'night' || !state.phaseEndsAt || state.paused) return;
    if (state.phaseEndsAt - serverNow() < 6000 && Date.now() - lastAutoPin > 2000) {
      lastAutoPin = Date.now();
      pinDrawing(true);
    }
  }, 500);
}

function resetDrawing() {
  const canvas = $('draw-canvas');
  if (!canvas) return;
  dirty = false;
  const g = canvas.getContext('2d');
  g.fillStyle = BG;
  g.fillRect(0, 0, canvas.width, canvas.height);
  $('draw-send').textContent = '📌 Pin it';
}
