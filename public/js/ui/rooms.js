// Rooms: see who is where, teleport between rooms, and know who can hear
// you. Proximity chat only reaches people in the same room (or standing
// close by), so this is how players find each other for a private chat.
import { $, el, clear, problem } from '../util.js';
import { store, isCaptain, suitHex } from '../store.js';
import { sfx } from '../audio.js';
import { ROOMS } from '../world/layout.js';
import { askToWhisper } from './social.js';

export const ROOM_ICONS = {
  bridge: '🛸', observation: '🔭', navigation: '🧭', comms: '📡', medbay: '🩺', galley: '🍜',
  reactor: '☢️', engine: '🔥', hydroponics: '🌱', airlock: '🚪', quarters: '🛏️', cargo: '📦', corridor: '🚶',
};

let world = null;
let lastWho = '';

export function initRooms(w) {
  world = w;
  $('btn-rooms').addEventListener('click', () => toggleRooms());
  window.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || $('hud').hidden) return;
    if (e.key === 'm' || e.key === 'M') toggleRooms();
    if (e.key === 'Escape') toggleRooms(false);
  });
  setInterval(update, 400);
}

export function canTeleport() {
  const s = store.state;
  return !!s && !isCaptain() && (s.phase === 'roam' || s.phase === 'lobby');
}

export function toggleRooms(open = $('rooms-menu').hidden) {
  $('rooms-menu').hidden = !open || !canTeleport();
  if (!$('rooms-menu').hidden) renderRooms(true);
}

export function teleportTo(roomId) {
  if (!canTeleport()) return;
  if (world.room === roomId) return;
  const why = world.teleport(roomId);
  if (why) return problem(why);
  sfx('whoosh');
  $('rooms-menu').hidden = true;
  // (no chat line: the "who hears you" bar above the chat flashes with the new room and listeners)
  lastWho = '';
  update();
  const who = $('chat-who');
  who.classList.remove('flash');
  void who.offsetWidth;
  who.classList.add('flash');
}

// Who someone looks like right now (the Mimic can wear another player's face).
function shownAs(id) {
  const as = world?.disguise?.[id] || id;
  return store.state?.players.find((p) => p.id === as);
}

function name(id) {
  return world?.phantomName(id) || shownAs(id)?.name || '?';
}

// Group everyone by the room they're in.
function occupants() {
  const out = {};
  for (const [id, p] of Object.entries(world.whereabouts())) (out[p.room] ||= []).push(id);
  return out;
}

let lastKey = '';
function renderRooms(force = false) {
  const menu = $('rooms-menu');
  if (menu.hidden) return;
  const who = occupants();
  const me = store.state?.you?.id;
  // only rebuild when something changed, so a click never lands on a stale button
  const key = JSON.stringify([world.room, who, store.state?.players.map((p) => [p.name, p.alive]), world.systemsKey, [...world.doneTasks]]);
  if (key === lastKey && !force) return;
  lastKey = key;
  const players = store.state?.players || [];
  const chip = (id) => {
    const p = shownAs(id);
    const ph = world.whereabouts()[id]?.phantom;
    const color = p ? suitHex(p) : ph ? store.data.suits[ph.avatar.look.suit] || '#ccc' : '#ccc';
    return el('span', { className: `who-chip ${id === me ? 'me' : ''} ${p && !p.alive ? 'ghost' : ''}` }, el('i', { style: { background: color } }), id === me ? 'You' : name(id));
  };
  const showTasks = store.state?.phase === 'roam' && !isCaptain() && !!store.state?.you?.id;
  const rows = ROOMS.map((r) => {
    const here = world.room === r.id;
    const list = world.blackout ? [] : who[r.id] || [];
    const sealed = world.lockedOut(r.id);
    const locked = sealed && world.lockOf(r.id)?.private;
    const done = r.task && world.doneTasks.has(r.task);
    return el('button', { className: `room-row ${here ? 'here' : ''} ${list.some((id) => id !== me) ? 'busy' : ''} ${sealed ? 'sealed' : ''} ${list.length || world.blackout ? '' : 'empty'}`, disabled: here || sealed, onclick: () => teleportTo(r.id) },
      el('span', { className: 'room-ico' }, ROOM_ICONS[r.id] || '🚪'),
      el('span', { className: 'room-main' },
        el('b', {}, r.name),
        el('span', { className: 'room-who' }, ...(world.blackout ? [el('em', { title: 'Sensors offline' }, '🌑')] : list.map(chip))),
      ),
      // your task in this room: 🛠️ to do, ✅ done
      r.task && showTasks ? el('span', { className: `room-task ${done ? 'done' : 'todo'}`, title: done ? 'Task done' : 'Task to do' }, done ? '✅' : '🛠️') : null,
      el('span', { className: 'room-go', title: here ? 'You are here' : sealed ? (locked ? 'Locked' : 'Sealed') : 'Go' }, here ? '📍' : sealed ? (locked ? '🔒' : '🔐') : '🚀'),
    );
  });
  const walking = world.blackout ? [] : (who.corridor || []).filter((id) => id !== me);
  clear(menu,
    el('div', { className: 'rooms-head' },
      el('b', {}, '🚀 Rooms'),
      el('span', { className: 'rules-q', title: 'Only people in the same room can hear your chat. Pick a room to join someone, or meet in an empty one. 💬 Ask someone for a private chat: if they say yes, you are both beamed into an empty room.' }, '❔'),
      el('button', { className: 'small ghost', onclick: () => toggleRooms(false) }, '✕'),
    ),
    el('div', { className: 'room-list' }, ...rows),
    whisperRow(me),
    walking.length ? el('div', { className: 'room-who corridor', title: 'In the corridors' }, '🚶', ...walking.map(chip)) : null,
  );
}

// The line above the chat box: who will hear what you type.
// Short, with pictures (👂 who hears you, 🔇 nobody, 🌑 blackout); the full sentence is the tooltip.
function whoText() {
  const s = store.state;
  const none = { text: '', tip: '', alone: false };
  if (!s) return none;
  if (isCaptain()) return { text: '📢 Captain → all', tip: 'Captain: everyone hears you', alone: false };
  if (s.phase === 'night') return none;
  if (s.phase === 'roam') {
    const hear = world.hearers();
    const room = ROOMS.find((r) => r.id === world.room);
    const where = room ? `${ROOM_ICONS[room.id]} ${room.name}` : '🚶 Corridor';
    if (world.blackout) return { text: `${where} · 🌑`, tip: 'Blackout! Nobody can see who is where.', alone: false };
    if (!hear.length) return { text: `${where} · 🔇`, tip: 'Nobody hears you here. Press M to teleport to someone.', alone: true };
    return { text: `${where} · 👂 ${hear.map(name).join(', ')}`, tip: `Private chat with ${hear.map(name).join(', ')}`, alone: false };
  }
  if (s.phase === 'lobby' || s.phase === 'ended') return { text: '📢 Everyone', tip: 'Everyone on the ship hears you', alone: false };
  return { text: '📢 Everyone', tip: 'Everyone at the bridge table hears you', alone: false };
}

function update() {
  if (!world || !store.state) return;
  const s = store.state;
  $('btn-rooms').hidden = !(s.phase === 'roam' && !isCaptain());
  if (!canTeleport()) $('rooms-menu').hidden = true;
  renderRooms();
  const who = whoText();
  if (who.text !== lastWho) {
    lastWho = who.text;
    const box = $('chat-who');
    box.textContent = who.text;
    box.title = who.tip;
    box.hidden = !who.text;
    box.classList.toggle('alone', who.alone);
  }
}

// 💬 Ask someone for a private chat: if they accept, you're both beamed into an empty room.
function whisperRow(me) {
  const others = (store.state?.players || []).filter((p) => p.id !== me);
  if (!others.length) return null;
  return el('div', {},
    el('div', { className: 'whisper-head', title: 'Ask someone for a private chat. If they say yes, you are both beamed into an empty room.' }, '💬'),
    el('div', { className: 'pick-row' }, ...others.map((p) => el('button', { className: 'small', onclick: () => askToWhisper(p.id) }, `💬 ${p.name}${p.alive ? '' : ' 👻'}`))),
  );
}
