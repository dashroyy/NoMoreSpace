// The Emojii Game 2. The connection to the server, and the one copy of "what is going on".
/* global io, EmojiRules */
const R = EmojiRules;

export const socket = io('/emoji', { transports: ['websocket', 'polling'] });

// the arcade's front page reads this to offer a way back into a match you left
export const SEAT_KEY = 'emo-seat';

export const store = {
  state: null, // the latest view from the server (players, the clock, scores)
  prev: null,
  me: null,
  code: null,
  minis: new Map(), // player id -> the latest picture of their arena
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
      const v = localStorage.getItem('emoji.' + k);
      return v == null ? d : v;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('emoji.' + k, v);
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

socket.on('minis', (list) => {
  const now = performance.now();
  for (const m of list) {
    if (!m.s) continue;
    store.minis.set(m.id, m.s);
    glideTrack(m.id, m.s, now);
  }
});

// ---- watching the other arenas smoothly ----
// Their pictures come 8 times a second (and now and then late, or twice over). Drawn as they come, the bosses and
// everything else would jump along in steps; so each arena is shown a moment late, by its own clock, gliding from one
// picture to the next.
const glides = new Map(); // player id -> { buf: [{ s, pairs }], off: their clock minus ours (ms) }
const SHOW_LATE = 240; // (ms behind their newest picture: comfortably more than the gap between two, about 150)

function glideTrack(id, s, now) {
  if (!Number.isFinite(s.t)) return void glides.delete(id);
  let g = glides.get(id);
  const last = g && g.buf[g.buf.length - 1];
  if (last && s.t === last.s.t) return; // the same picture again
  const off = s.t - now;
  if (!g || !last || s.t < last.s.t || Math.abs(off - g.off) > 600) {
    // a new arena, or their clock jumped (a new match, a tab that was asleep): start afresh
    g = { buf: [], off };
    glides.set(id, g);
  } else {
    // (their clock against ours drifts gently, so one late picture does not jolt the view)
    g.off += (off - g.off) * 0.08;
  }
  const prev = g.buf[g.buf.length - 1];
  g.buf.push({ s, pairs: prev ? R.pairSnaps(prev.s, s) : null });
  if (g.buf.length > 8) g.buf.shift();
}

// the picture of an arena to draw right now: in between two of its pictures, everything part of the way along
export function smoothMini(id, now = performance.now()) {
  const latest = store.minis.get(id);
  const g = glides.get(id);
  if (!latest || !g || !g.buf.length) return latest;
  const at = now + g.off - SHOW_LATE;
  const buf = g.buf;
  let j = 0;
  while (j < buf.length && buf[j].s.t < at) j++;
  if (j === 0) return buf[0].s;
  if (j === buf.length) return buf[buf.length - 1].s; // (nothing newer yet: hold the last one)
  const a = buf[j - 1];
  const b = buf[j];
  return R.blendSnap(a.s, b.s, (at - a.s.t) / (b.s.t - a.s.t), b.pairs);
}

export function forgetMinis() {
  store.minis.clear();
  glides.clear();
}

export const player = (id) => store.state?.players.find((p) => p.id === id) || null;
export const me = () => player(store.me);
