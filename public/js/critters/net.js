// Star Critters. The connection to the server, and the one copy of "what is going on".
/* global io */

export const socket = io('/critters', { transports: ['websocket', 'polling'] });

// the arcade's front page reads this to offer a way back into a match you left
export const SEAT_KEY = 'scr-seat';

export const store = {
  state: null, // the latest view from the server (players, the clock, scores)
  prev: null,
  me: null,
  code: null,
  data: null, // every critter, element, job, trainer and treat (from /critters-data.json)
  clockOffset: 0,
};

const listeners = new Set();
export function onState(fn) {
  listeners.add(fn);
}

export const serverNow = () => Date.now() + store.clockOffset;

export function send(event, data = {}) {
  return new Promise((resolve, reject) => {
    socket.emit(event, data, (reply) => (reply?.ok ? resolve(reply) : reject(new Error(reply?.error || 'Failed'))));
  });
}

// localStorage can be missing or refuse (private windows): never let that break the game
export const saved = {
  get(k, d = null) {
    try {
      const v = localStorage.getItem('critters.' + k);
      return v == null ? d : v;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('critters.' + k, v);
    } catch {
      /* fine */
    }
  },
};

socket.on('state', (state, sentAt) => {
  if (sentAt) store.clockOffset = sentAt - Date.now();
  store.prev = store.state;
  store.state = state;
  if (state.you) store.me = state.you.id;
  for (const fn of listeners) {
    try {
      fn(state, store.prev);
    } catch (err) {
      console.error(err);
    }
  }
});

socket.on('joined', ({ code, token, id }) => {
  store.code = code;
  store.me = id;
  saved.set('token.' + code, token);
  saved.set('last', code);
  try {
    localStorage.setItem(SEAT_KEY, JSON.stringify({ code }));
  } catch {
    /* fine */
  }
});

export async function loadData() {
  const d = await fetch('/critters-data.json').then((r) => r.json());
  d.byId = Object.fromEntries(d.critters.map((c) => [c.id, c]));
  store.data = d;
  return d;
}

export const player = (id) => store.state?.players.find((p) => p.id === id) || null;
export const me = () => player(store.me);

export const act = (a) => send('act', a);
