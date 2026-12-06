// The Emojii Game 2. The match: who is in it, the clock (rounds, bosses, breaks), who attacks whom, who knocked
// out whom, and the final scores. Each player's own arena runs in their browser (it has to react instantly to the
// mouse); they send a small picture of it here several times a second, which everybody else sees as a little tile.
// Robots' arenas run here, with the same rules (public/js/emoji/rules.js).
const crypto = require('crypto');
const R = require('../../public/js/emoji/rules.js');
const { newBrain, botInput, botPick } = require('./brain');

const MAX_PLAYERS = 12;
const MIN_PLAYERS = 1;
// which rounds are played, in order (Extended slips its three arcade stages in between, the Aubergine still last)
const LENGTHS = { quick: [0, 2, 5], full: [0, 1, 2, 3, 4, 5], extended: [0, 1, 6, 2, 7, 3, 8, 4, 5] };
// Party: everything (upgrades, shop, treasure, surprises, twists). Classic: the simple arcade game (see R.CLASSIC).
// Nightmare: Classic's rules in a bullet hell, for experts (see R.NIGHTMARE).
// Big Screen: Party on a widescreen field, so your own fight fills the whole screen (see R.WIDE).
const MODES = ['party', 'classic', 'nightmare', 'wide'];
const TIMES = { countdown: 4, bossMax: 45, cleared: 2.5, break: 14, classicBreak: 5 }; // seconds (Classic has nothing to pick in its breaks)
const TARGET_MODES = ['random', 'leader', 'revenge', 'weakest'];
const KO_CREDIT_MS = 12_000; // an attack this recent earns the knockout
const BOT_NAMES = ['Bleep', 'Giggles', 'Zippy', 'Noodle', 'Pickle', 'Sprocket', 'Wobble', 'Doodle', 'Biscuit', 'Gizmo', 'Fizz', 'Waffles', 'Bonbon', 'Turbo'];
const EMOTES = ['😂', '😱', '😡', '🥳', '😈', '👋', '💩', '🔥'];

const id = () => crypto.randomBytes(6).toString('hex');

class EmojiGame {
  constructor(code, { pace = 1, random = Math.random } = {}) {
    this.code = code;
    this.pace = pace; // tests speed the clock up
    this.random = random;
    this.players = [];
    this.spectators = [];
    this.hostId = null;
    this.settings = { length: 'full', mutator: 'random', mode: 'party' }; // mutator: 'random', 'none' or one of R.MUTATOR_IDS
    this.mutator = null; // the one in play this match
    this.chat = [];
    this.feed = []; // the kill feed: { t, kind, from, to, text }
    this.onChange = () => {};
    this.onEvent = () => {}; // (event, data, toPersonId|null) for the socket layer
    this.resetMatch();
  }

  resetMatch() {
    this.phase = 'lobby';
    this.roundIdx = 0; // index into the list of rounds being played
    this.round = 0; // index into R.ROUNDS
    this.endsAt = null;
    this.startedAt = null;
    this.results = null;
    this.seed = 0;
    this.order = null;
    this.planKey = null;
    this.classic = false; // this match is Classic (set when it starts; Nightmare is Classic too)
    this.nightmare = false; // this match is Nightmare
    this.wide = false; // this match is Big Screen
    for (const p of this.players) {
      p.alive = true;
      p.score = 0;
      p.badges = 0;
      p.kos = 0;
      p.snap = null;
      p.bossDown = false;
      p.lastHitBy = null;
      p.place = null;
      p.arena = null;
    }
  }

  // the stages this match plays, in order (generated from the match's seed; in the lobby, just how many)
  rounds() {
    return this.order || LENGTHS[this.settings.length] || LENGTHS.full;
  }

  // everything about the current round (its enemies, surprises, boss and look), the same for every arena
  plan() {
    if (this.nightmare) return R.nightmarePlan(this.round, this.tier()); // (Nightmare: the hand-made stages, fiercer bosses)
    if (!this.seed || this.classic) return R.classicPlan(this.round, this.tier()); // (Classic: the hand-made stages)
    const key = `${this.roundIdx}:${this.round}`;
    if (this.planKey !== key) {
      this.planKey = key;
      this.planCache = R.planRound(this.seed, this.roundIdx, this.round, this.tier());
    }
    return this.planCache;
  }

  // how hard the current round is (see R.tierFor)
  tier() {
    return R.tierFor(this.rounds(), this.roundIdx);
  }

  // the break between rounds (Classic has no upgrades to pick, so it is only a breather)
  // the hero a player flies in this match: their own pick, but everybody is Smiley in Classic (their pick is kept for
  // the next Party match)
  heroOf(p) {
    return this.classic && this.phase !== 'lobby' ? 'classic' : p.hero;
  }

  breakTime() {
    return this.classic ? TIMES.classicBreak : TIMES.break;
  }

  changed() {
    this.onChange();
  }

  get(pid) {
    return this.players.find((p) => p.id === pid) || null;
  }

  requireHost(pid) {
    if (this.hostId !== pid) throw new Error('Only the host can do that.');
  }

  addPlayer(name, hero = 'classic', hat = null) {
    if (this.players.length >= MAX_PLAYERS) throw new Error('This match is full.');
    const p = {
      id: id(), token: id() + id(), name: cleanName(name, this.players), hero: R.own(R.HEROES, hero) ? hero : 'classic', isBot: false, connected: true,
      hat: R.own(R.HATS, hat) ? hat : null, // just for looks
      targetMode: 'random', target: null, alive: true, score: 0, badges: 0, kos: 0, snap: null, bossDown: false, lastHitBy: null, place: null,
    };
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    this.changed();
    return p;
  }

  addSpectator(name) {
    const s = { id: id(), token: id() + id(), name: cleanName(name, this.players), connected: true };
    this.spectators.push(s);
    this.changed();
    return s;
  }

  addBot(byId) {
    if (byId && this.hostId !== byId) throw new Error('Only the host can add robots.');
    if (this.phase !== 'lobby') throw new Error('Only in the lobby.');
    const taken = new Set(this.players.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !taken.has(n)) || `Bot ${this.players.length + 1}`;
    const p = this.addPlayer(name, R.HERO_IDS[Math.floor(this.random() * R.HERO_IDS.length)]);
    p.isBot = true;
    if (this.random() < 0.4) p.hat = R.HAT_IDS[Math.floor(this.random() * R.HAT_IDS.length)]; // some robots dress up
    p.skill = 0.35 + this.random() * 0.6;
    p.targetMode = TARGET_MODES[Math.floor(this.random() * 2)];
    return p;
  }

  removePlayer(pid) {
    const i = this.players.findIndex((p) => p.id === pid);
    if (i >= 0) {
      const p = this.players[i];
      if (this.phase === 'lobby') this.players.splice(i, 1);
      else if (!p.isBot) {
        // mid-match: a robot takes over the spaceship... er, smiley
        p.isBot = true;
        p.skill = 0.5;
        p.name = `${p.name} 🤖`;
      }
    }
    this.spectators = this.spectators.filter((s) => s.id !== pid);
    if (this.hostId === pid) this.hostId = this.players.find((p) => !p.isBot)?.id || null;
    this.changed();
  }

  rename(pid, name) {
    const p = this.get(pid);
    if (!p) throw new Error('Not in this match.');
    p.name = cleanName(name, this.players.filter((o) => o !== p));
    this.changed();
  }

  setHero(pid, hero) {
    const p = this.get(pid);
    if (!p) throw new Error('Not in this match.');
    if (this.phase !== 'lobby') throw new Error('Pick your hero in the lobby.');
    if (!R.own(R.HEROES, hero)) throw new Error('Unknown hero.');
    p.hero = hero;
    this.changed();
  }

  // a new hat (a loot box's goes straight on, in the middle of a match): only for looks, so any time
  setHat(pid, hat) {
    const p = this.get(pid);
    if (!p || p.isBot) return;
    const h = R.own(R.HATS, hat) ? hat : null;
    if (p.hat === h) return;
    p.hat = h;
    this.changed();
  }

  setSettings(pid, s = {}) {
    this.requireHost(pid);
    if (this.phase !== 'lobby') throw new Error('Only in the lobby.');
    if (R.own(LENGTHS, s.length)) this.settings.length = s.length;
    if (s.mutator === 'random' || s.mutator === 'none' || R.own(R.MUTATORS, s.mutator)) this.settings.mutator = s.mutator;
    if (MODES.includes(s.mode)) this.settings.mode = s.mode;
    this.changed();
  }

  setTarget(pid, { mode, target } = {}) {
    const p = this.get(pid);
    if (!p) return;
    if (TARGET_MODES.includes(mode)) {
      p.targetMode = mode;
      p.target = null;
    }
    if (target !== undefined) p.target = this.get(String(target)) && target !== pid ? String(target) : null;
    this.changed();
  }

  // ---- the clock ----

  start(pid, now = Date.now()) {
    if (pid) this.requireHost(pid);
    if (this.phase !== 'lobby' && this.phase !== 'ended') throw new Error('Already playing.');
    if (this.players.length < MIN_PLAYERS) throw new Error('Need at least one player.');
    this.resetMatch();
    // a fresh game every time: the seed decides the stages, the waves, the bosses' twists, the look and the music
    this.seed = 1 + Math.floor(this.random() * 2 ** 31);
    this.nightmare = this.settings.mode === 'nightmare';
    this.classic = this.settings.mode === 'classic' || this.nightmare;
    this.wide = this.settings.mode === 'wide';
    const stages = LENGTHS[this.settings.length] || LENGTHS.full;
    // (Classic plays the hand-made stages in their usual order, with no twist)
    this.order = this.classic ? [...stages] : R.stageOrder(this.seed, stages.length);
    const m = this.settings.mutator;
    this.mutator = this.classic || m === 'none' ? null : R.own(R.MUTATORS, m) ? m : R.MUTATOR_IDS[Math.floor(this.random() * R.MUTATOR_IDS.length)];
    for (const p of this.players) if (p.isBot) this.makeBotArena(p);
    this.startedAt = now;
    this.setPhase('countdown', TIMES.countdown, now);
  }

  makeBotArena(p) {
    p.arena = new R.Arena({ hero: p.hero, random: this.random, name: p.name, mutator: this.mutator, classic: this.classic, nightmare: this.nightmare, wide: this.wide });
    p.brain = newBrain(p.skill ?? 0.6, this.random);
  }

  setPhase(phase, seconds, now) {
    this.phase = phase;
    this.endsAt = seconds == null ? null : now + (seconds * 1000) / this.pace;
    this.phaseStart = now;
    // the robots' arenas follow the same clock
    for (const p of this.players) {
      const a = p.arena;
      if (!p.isBot || !a || !p.alive) continue;
      if (phase === 'wave') a.startRound(this.round, this.tier(), this.plan());
      if (phase === 'boss') a.startBoss();
      if (phase === 'break') a.startBreak();
    }
    if (phase === 'wave' || phase === 'boss') for (const p of this.players) p.bossDown = false;
    this.onEvent('phase', { phase, round: this.round, roundIdx: this.roundIdx, endsAt: this.endsAt }, null);
    this.changed();
  }

  tick(now = Date.now()) {
    if (this.phase === 'lobby' || this.phase === 'ended') return;
    this.runBots(now);
    const over = this.endsAt != null && now >= this.endsAt;
    const alive = this.players.filter((p) => p.alive);
    if (!alive.length && this.phase !== 'countdown') return this.end(now);
    if (this.phase === 'countdown' && over) {
      this.roundIdx = 0;
      this.round = this.rounds()[0];
      this.setPhase('wave', this.plan().wave, now);
    } else if (this.phase === 'wave' && over) this.setPhase('boss', TIMES.bossMax, now);
    else if (this.phase === 'boss') {
      // everybody still standing has beaten their boss: a moment to enjoy it, then the break
      if (alive.every((p) => p.bossDown)) this.setPhase('cleared', TIMES.cleared, now);
      else if (over) this.setPhase('break', this.breakTime(), now);
    } else if (this.phase === 'cleared' && over) this.setPhase('break', this.breakTime(), now);
    else if (this.phase === 'break' && over) {
      for (const p of this.players) if (p.isBot && p.arena) while (p.arena.picks > 0 && p.arena.cards) botPick(p.arena);
      if (this.roundIdx + 1 >= this.rounds().length) return this.end(now);
      this.roundIdx += 1;
      this.round = this.rounds()[this.roundIdx];
      this.setPhase('wave', this.plan().wave, now);
    }
  }

  // ---- robots ----

  runBots(now) {
    const dt = Math.min(0.1, (now - (this.lastBotTick || now)) / 1000) * this.pace;
    this.lastBotTick = now;
    if (!dt || !['wave', 'boss', 'cleared', 'break'].includes(this.phase)) return;
    for (const p of this.players) {
      if (!p.isBot || !p.arena || !p.alive) continue;
      const a = p.arena;
      a.standing = R.standingOf(this.players, p.id); // (how lucky its boxes are)
      // big steps are broken up so a slow server tick never lets bullets skip through a robot
      for (let left = dt; left > 1e-6; left -= 0.05) {
        const step = Math.min(0.05, left);
        a.update(step, botInput(a, p.brain, step));
      }
      if (a.cards && this.random() < (this.phase === 'break' ? 0.02 : 0.04)) botPick(a); // robots take their upgrades too (mid-fight ones included)
      for (const e of a.drain()) {
        if (e.type === 'attack') this.attack(p.id, e);
        else if (e.type === 'bossDown') this.bossDown(p.id);
        else if (e.type === 'ko') this.ko(p.id, now);
      }
      p.snap = a.snapshot();
      p.score = a.score;
    }
  }

  // ---- what the arenas report ----

  snap(pid, snap) {
    const p = this.get(pid);
    if (!p || p.isBot || !snap || typeof snap !== 'object') return;
    p.snap = sanitizeSnap(snap);
    if (Number.isFinite(snap.sc)) p.score = Math.max(0, Math.min(10_000_000, Math.round(snap.sc)));
  }

  bossDown(pid) {
    const p = this.get(pid);
    if (!p || !['boss', 'cleared'].includes(this.phase)) return;
    if (!p.bossDown) {
      p.bossDown = true;
      this.addFeed('boss', pid, null);
    }
  }

  // An attack from a player's streak, power-up or the shop: find the target, make it stronger for every badge
  // the attacker holds, and deliver it.
  attack(pid, { kind, n = 1, dur = 0, via = 'power' } = {}, now = Date.now()) {
    const p = this.get(pid);
    const def = R.own(R.POWERS, kind) ? R.POWERS[kind] : null;
    if (!p || !p.alive || !def || !def.attack || !['wave', 'boss', 'cleared'].includes(this.phase)) return null;
    if (this.roundIdx === 0 && this.rounds().length > 3) return null; // the whole warm-up round is a grace period
    // (a Thunderbolt always goes to whoever is in the lead)
    const to = def.leader ? this.leaderFor(p) : this.targetFor(p);
    if (!to) return null;
    const boost = Math.min(3, Math.floor(p.badges / 2) + (p.badges ? 1 : 0));
    const amount = Math.min(14, Math.max(1, Math.round(n)) + (def.n ? boost : 0));
    const time = def.dur ? Math.min(20, (dur || def.dur) + boost) : 0;
    to.lastHitBy = { id: p.id, at: now };
    p.lastTarget = to.id;
    if (to.isBot && to.arena) to.arena.applyAttack(kind, amount, p.id, time);
    else this.onEvent('incoming', { kind, n: amount, dur: time, from: p.id }, to.id);
    this.onEvent('zap', { from: p.id, to: to.id, kind, via }, null);
    return to.id;
  }

  leaderFor(p) {
    return this.players.filter((o) => o.alive && o.id !== p.id).sort((a, b) => b.score - a.score)[0] || null;
  }

  targetFor(p) {
    const others = this.players.filter((o) => o.alive && o.id !== p.id);
    if (!others.length) return null;
    if (p.target) {
      const t = others.find((o) => o.id === p.target);
      if (t) return t;
      p.target = null;
    }
    if (p.targetMode === 'leader') return [...others].sort((a, b) => b.score - a.score)[0];
    if (p.targetMode === 'weakest') return [...others].sort((a, b) => (a.snap?.h ?? 9) - (b.snap?.h ?? 9) || a.score - b.score)[0];
    if (p.targetMode === 'revenge') {
      const by = this.players.filter((o) => o.alive && o.id !== p.id && o.lastTarget === p.id);
      if (by.length) return by[Math.floor(this.random() * by.length)];
    }
    return others[Math.floor(this.random() * others.length)];
  }

  // A player is out of hearts. Whoever attacked them last (recently) gets the knockout: a badge and points.
  ko(pid, now = Date.now()) {
    const p = this.get(pid);
    if (!p || !p.alive || this.phase === 'lobby' || this.phase === 'ended') return;
    p.alive = false;
    p.place = this.players.filter((o) => o.alive).length + 1;
    const by = p.lastHitBy && now - p.lastHitBy.at < KO_CREDIT_MS ? this.get(p.lastHitBy.id) : null;
    if (by && by.alive) {
      by.badges += 1;
      by.kos += 1;
      if (by.isBot && by.arena) by.arena.addScore(R.SCORE.ko, true);
      else this.onEvent('bonus', { score: R.SCORE.ko, why: 'ko', of: p.id }, by.id);
      by.score += R.SCORE.ko;
    }
    this.addFeed('ko', by?.id || null, p.id);
    this.changed();
  }

  addFeed(kind, from, to) {
    this.feed.push({ t: Date.now(), kind, from, to });
    if (this.feed.length > 30) this.feed.shift();
    this.changed();
  }

  end(now = Date.now()) {
    this.phase = 'ended';
    this.endsAt = null;
    const ranked = [...this.players].sort((a, b) => b.score - a.score);
    this.results = ranked.map((p, i) => ({
      id: p.id, name: p.name, hero: this.heroOf(p), isBot: p.isBot, score: p.score, rank: i + 1, kos: p.kos, alive: p.alive,
      kills: p.snap?.k || 0, bestMult: p.snap?.bm || 1, bosses: p.snap?.bo || 0, level: p.snap?.lv || 1, ascended: !!p.snap?.asc,
      hat: p.hat || null,
      // the run: what they built, and what did the damage
      weapons: p.snap?.w || {}, stars: p.snap?.st || {}, gun: p.snap?.gl || 0, evolved: p.snap?.ev || [], relics: p.snap?.rl || [], pacts: p.snap?.pc || [], synergies: p.snap?.sy || [],
      damage: p.snap?.dm || [], bestChain: p.snap?.bc || 0, grazes: p.snap?.gz || 0, flawless: p.snap?.fl || 0,
    }));
    this.onEvent('phase', { phase: 'ended' }, null);
    this.changed();
  }

  toLobby(pid) {
    if (pid) this.requireHost(pid);
    if (this.phase !== 'ended') throw new Error('The match is still on.');
    this.resetMatch();
    this.changed();
  }

  addChat(pid, text) {
    const who = this.get(pid) || this.spectators.find((s) => s.id === pid);
    const clean = (typeof text === 'string' ? text : '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!who || !clean) return;
    this.chat.push({ id: pid, name: who.name, text: clean, t: Date.now() });
    if (this.chat.length > 40) this.chat.shift();
    this.changed();
  }

  emote(pid, emote) {
    if (!EMOTES.includes(emote) || !this.get(pid)) return;
    this.onEvent('emote', { id: pid, emote }, null);
  }

  // ---- views ----

  // The slow-changing picture (who is here, the clock, the scores); the arenas' pictures go out separately as 'minis'.
  viewFor(pid) {
    const you = this.get(pid);
    return {
      code: this.code,
      phase: this.phase,
      round: this.round,
      roundIdx: this.roundIdx,
      rounds: this.rounds(),
      tier: this.tier(),
      seed: this.seed,
      endsAt: this.endsAt,
      hostId: this.hostId,
      settings: this.settings,
      mutator: this.mutator,
      classic: this.classic,
      nightmare: this.nightmare,
      wide: this.wide,
      players: this.players.map((p) => ({
        id: p.id, name: p.name, hero: this.heroOf(p), hat: p.hat || null, isBot: p.isBot, connected: p.connected, alive: p.alive, score: p.score,
        badges: p.badges, kos: p.kos, place: p.place, bossDown: p.bossDown, targetMode: p.targetMode, target: p.target,
      })),
      spectators: this.spectators.map((s) => ({ id: s.id, name: s.name })),
      you: you ? { id: you.id, hero: this.heroOf(you), targetMode: you.targetMode, target: you.target, alive: you.alive, isHost: this.hostId === you.id } : { id: pid, spectator: true },
      chat: this.chat.slice(-20),
      feed: this.feed.slice(-8),
      results: this.results,
    };
  }

  minis() {
    return this.players.map((p) => ({ id: p.id, s: p.snap }));
  }

  destroy() {
    this.onChange = () => {};
    this.onEvent = () => {};
  }
}

function cleanName(name, others = []) {
  let n = (typeof name === 'string' ? name : '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
  const taken = new Set(others.map((p) => p.name));
  if (taken.has(n)) {
    let i = 2;
    while (taken.has(`${n} ${i}`)) i++;
    n = `${n} ${i}`;
  }
  return n;
}

// a player's picture of their arena, trimmed to what the tiles draw (and nothing silly)
function sanitizeSnap(s) {
  const num = (v, max = 100000) => (Number.isFinite(v) ? Math.max(-1000, Math.min(max, Math.round(v))) : 0);
  const arr = (a, max) => (Array.isArray(a) ? a.slice(0, max).map((v) => num(v)) : []);
  const ids = (a, table, max) => (Array.isArray(a) ? [...new Set(a.filter((x) => R.own(table, x)))].slice(0, max) : []);
  return {
    t: Math.max(0, num(s.t, 1e9)), // (the arena's own clock in ms, for gliding between pictures)
    x: num(s.x), y: num(s.y), h: num(s.h, 10), mh: num(s.mh, 10), s: num(s.s, 5), sc: num(s.sc, 10_000_000), c: num(s.c, 1e6), lv: num(s.lv, 999),
    al: s.al ? 1 : 0, ph: String(s.ph || '').slice(0, 10), ch: num(s.ch, 9999), pw: R.own(R.POWERS, s.pw) ? s.pw : null,
    fx: Array.isArray(s.fx) ? s.fx.filter((x) => R.own(R.POWERS, x)).slice(0, 6) : [], e: arr(s.e, 160), f: arr(s.f, 120), // (Big Screen's pictures carry more)
    b: Array.isArray(s.b) && R.own(R.BOSSES, s.b[0]) ? [s.b[0], num(s.b[1]), num(s.b[2]), num(s.b[3], 100)] : null,
    w: s.w && typeof s.w === 'object' ? Object.fromEntries(Object.entries(s.w).filter(([k]) => R.own(R.WEAPONS, k)).map(([k, v]) => [k, num(v, 5)])) : {},
    st: s.st && typeof s.st === 'object' ? Object.fromEntries(Object.entries(s.st).filter(([k]) => R.own(R.WEAPONS, k)).map(([k, v]) => [k, Math.max(0, num(v, R.STARS.max))])) : {},
    gl: Math.max(0, num(s.gl, R.CLASSIC.gunMax)),
    rl: ids(s.rl, R.RELICS, 20), pc: ids(s.pc, R.PACTS, 6), sy: ids(s.sy, R.SYNERGIES, 8), ev: ids(s.ev, R.EVOLUTIONS, 9),
    // (each source once, as a share between 0 and 100)
    dm: Array.isArray(s.dm) ? [...new Map(s.dm.filter((d) => Array.isArray(d) && R.DMG_SOURCES.includes(d[0])).map((d) => [d[0], Math.max(0, num(d[1], 100))]))].slice(0, 5) : [],
    bc: Math.max(0, num(s.bc, 9999)), gz: Math.max(0, num(s.gz, 1e6)),
    m: Math.max(1, Math.min(5, Number(s.m) || 1)), bm: Math.max(1, Math.min(5, Number(s.bm) || 1)), k: num(s.k, 1e6), bo: num(s.bo, 10), asc: s.asc ? 1 : 0, hero: R.own(R.HEROES, s.hero) ? s.hero : null, sp: num(s.sp, 60),
    fl: Math.max(0, num(s.fl, 10)),
  };
}

module.exports = { EmojiGame, MAX_PLAYERS, MIN_PLAYERS, LENGTHS, MODES, TIMES, TARGET_MODES, EMOTES, sanitizeSnap };
