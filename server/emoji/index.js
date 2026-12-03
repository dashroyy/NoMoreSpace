// The Emojii Game 2, the live connections. Its own Socket.IO namespace ("/emoji") and its own list of matches,
// next to the other games on the same server. The match is in engine.js; this file seats people and passes things on.
const { EmojiGame, MAX_PLAYERS, LENGTHS, MODES } = require('./engine');
const R = require('../../public/js/emoji/rules.js');

const MAX_MATCHES = 100;
const EMPTY_FOR_MS = 10 * 60_000;
const ABANDONED_MS = 3 * 60_000;
const TICK_MS = 50;
const MINIS_MS = 125; // everybody's little arena pictures go out 8 times a second
const VIAS = ['power', 'shop', 'streak', 'bounce']; // how an attack was sent (the only words a client may use)

const rooms = new Map(); // code -> { code, game, sockets: Map(socketId -> personId), emptySince, dirty, timer }

function newCode(isTaken) {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do code = Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  while (rooms.has(code) || isTaken(code));
  return code;
}

function attach(io, { isCodeTaken = () => false } = {}) {
  const nsp = io.of('/emoji');

  function socketsOf(room, personId) {
    const out = [];
    for (const [socketId, pid] of room.sockets) if (pid === personId) out.push(socketId);
    return out;
  }

  function broadcast(room) {
    room.dirty = true;
    if (room.timer) return;
    room.timer = setTimeout(() => {
      room.timer = null;
      if (!room.dirty) return;
      room.dirty = false;
      for (const [socketId, pid] of room.sockets) nsp.to(socketId).emit('state', room.game.viewFor(pid), Date.now());
    }, 40);
    room.timer.unref?.();
  }

  function makeRoom() {
    if (rooms.size >= MAX_MATCHES) throw new Error('Every arena is busy right now. Try again soon.');
    const pace = Number(process.env.EMO_TEST_PACE) || 1;
    const game = new EmojiGame(newCode(isCodeTaken), { pace });
    const room = { code: game.code, game, sockets: new Map(), emptySince: null, dirty: false, timer: null, lastMinis: 0 };
    game.onChange = () => broadcast(room);
    game.onEvent = (event, data, to) => {
      if (to == null) nsp.to(room.code).emit(event, data);
      else for (const sid of socketsOf(room, to)) nsp.to(sid).emit(event, data);
    };
    rooms.set(game.code, room);
    return room;
  }

  nsp.on('connection', (socket) => {
    let room = null;
    let me = null;
    let lastChat = 0;
    let lastEmote = 0;
    let lastAttack = 0;

    const on = (event, handler) =>
      socket.on(event, (data = {}, reply) => {
        try {
          if (typeof data !== 'object' || data === null) data = {};
          const result = handler(data);
          if (typeof reply === 'function') reply({ ok: true, ...(result || {}) });
        } catch (err) {
          socket.emit('problem', err.message);
          if (typeof reply === 'function') reply({ ok: false, error: err.message });
        }
      });

    const game = () => {
      if (!room) throw new Error('Join a match first.');
      return room.game;
    };

    function seat(r, person) {
      room = r;
      me = person.id;
      person.connected = true;
      r.sockets.set(socket.id, person.id);
      r.emptySince = null;
      socket.join(r.code);
      socket.emit('joined', { code: r.code, token: person.token, id: person.id });
      r.game.changed();
    }

    on('create', ({ name, hero, hat, practice, bots, length, mode }) => {
      const r = makeRoom();
      const g = r.game;
      seat(r, g.addPlayer(name, hero, hat));
      if (practice) {
        g.practice = true;
        if (R.own(LENGTHS, length)) g.settings.length = length;
        if (MODES.includes(mode)) g.settings.mode = mode;
        const n = Math.max(1, Math.min(MAX_PLAYERS - 1, Number(bots) || 7));
        for (let i = 0; i < n; i++) g.addBot(me);
        g.start(me);
      }
    });

    on('join', ({ code, name, token, hero, hat }) => {
      const r = rooms.get(String(code || '').toUpperCase().trim());
      if (!r) throw new Error('No match with that code.');
      const g = r.game;
      if (token) {
        const back = g.players.find((p) => p.token === token) || g.spectators.find((s) => s.token === token);
        if (back) return seat(r, back);
      }
      if (g.phase !== 'lobby' || g.players.length >= MAX_PLAYERS) return seat(r, g.addSpectator(name));
      seat(r, g.addPlayer(name, hero, hat));
    });

    on('leave', () => {
      if (!room) return;
      const r = room;
      r.sockets.delete(socket.id);
      socket.leave(r.code);
      r.game.removePlayer(me);
      room = null;
      me = null;
      if (!r.sockets.size) r.emptySince = Date.now();
    });

    on('add-bot', () => game().addBot(me));
    on('remove-bot', ({ id }) => {
      const g = game();
      g.requireHost(me);
      if (g.phase !== 'lobby') throw new Error('Only in the lobby.');
      if (g.get(String(id))?.isBot) g.removePlayer(String(id));
    });
    on('settings', (s) => game().setSettings(me, s));
    on('hero', ({ hero }) => game().setHero(me, hero));
    on('rename', ({ name }) => game().rename(me, name));
    on('hat', ({ hat }) => game().setHat(me, hat));
    on('start', () => game().start(me));
    on('rematch', () => game().toLobby(me));
    on('target', (t) => game().setTarget(me, t));

    // the arena's own reports
    socket.on('snap', (s) => room && room.game.snap(me, s));
    on('attack', (a) => {
      const now = Date.now();
      if (now - lastAttack < 250) return {};
      lastAttack = now;
      const to = game().attack(me, { kind: String(a.kind || ''), n: Number(a.n) || 1, dur: Number(a.dur) || 0, via: VIAS.includes(a.via) ? a.via : 'power' }, now);
      return { to };
    });
    on('boss-down', () => game().bossDown(me));
    on('ko', () => game().ko(me));

    on('chat', ({ text }) => {
      const now = Date.now();
      if (now - lastChat < 600) return;
      lastChat = now;
      game().addChat(me, text);
    });
    on('emote', ({ emote }) => {
      const now = Date.now();
      if (now - lastEmote < 700) return;
      lastEmote = now;
      game().emote(me, emote);
    });

    socket.on('disconnect', () => {
      if (!room) return;
      const r = room;
      r.sockets.delete(socket.id);
      if (![...r.sockets.values()].includes(me)) {
        const g = r.game;
        const p = g.get(me);
        if (p) p.connected = false;
        const watcher = g.spectators.find((s) => s.id === me);
        if (watcher) watcher.connected = false;
        if (g.phase === 'lobby' && p) {
          const pid = me;
          setTimeout(() => {
            const again = r.game.get(pid);
            if (again && !again.connected && r.game.phase === 'lobby') r.game.removePlayer(pid);
          }, 45_000).unref();
        }
        if (g.hostId === me) {
          const next = g.players.find((x) => !x.isBot && x.connected && x.id !== me);
          if (next) g.hostId = next.id;
        }
        g.changed();
      }
      if (!r.sockets.size) r.emptySince = Date.now();
    });
  });

  // the clock: every match ticks, and the arena pictures go out
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      const g = room.game;
      g.tick(now);
      if (g.phase !== 'lobby' && now - room.lastMinis >= MINIS_MS) {
        room.lastMinis = now;
        nsp.to(room.code).volatile.emit('minis', g.minis());
      }
    }
  }, TICK_MS).unref();

  // tidy up
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      const g = room.game;
      const people = g.players.filter((p) => !p.isBot && p.connected).length + g.spectators.filter((s) => s.connected).length;
      if (people === 0 && !room.emptySince) room.emptySince = now;
      if (people > 0) room.emptySince = null;
      const limit = g.phase === 'lobby' || g.phase === 'ended' ? EMPTY_FOR_MS : ABANDONED_MS;
      if (room.emptySince && now - room.emptySince > limit) {
        g.destroy();
        rooms.delete(code);
      }
    }
  }, 15_000).unref();

  return {
    rooms,
    stats() {
      let people = 0;
      let playing = 0;
      for (const { game: g } of rooms.values()) {
        people += g.players.filter((p) => !p.isBot && p.connected).length;
        if (!['lobby', 'ended'].includes(g.phase)) playing += 1;
      }
      return { tables: rooms.size, people, playing };
    },
  };
}

// what the page needs to know up front (the same rules file is also loaded by the page itself)
const CLIENT_DATA = { maxPlayers: MAX_PLAYERS, lengths: Object.keys(LENGTHS), heroes: R.HERO_IDS };

module.exports = { attach, rooms, CLIENT_DATA_JSON: JSON.stringify(CLIENT_DATA) };
