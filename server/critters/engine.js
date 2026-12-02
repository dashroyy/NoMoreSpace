// Star Critters: a match. Up to 8 trainers each build a team of critters from a shared shop (three copies evolve),
// and every round they are paired up to fight (wild critters and Gym Leaders on some rounds). Losing costs health;
// the last trainer standing wins. Treats (roguelite picks) come every few rounds.
const crypto = require('crypto');
const D = require('./data');
const { fight, synergies, seeded } = require('./combat');
const bots = require('./bots');

const MAX_PLAYERS = 8;
const BOT_NAMES = ['Pip', 'Mochi', 'Rusty', 'Juniper', 'Biscuit', 'Nova', 'Clementine', 'Waffles', 'Pebble', 'Sprout'];
const EMOTES = ['👋', '😂', '😭', '😡', '🥳', '😎', '🙏', '🔥'];

const newId = () => crypto.randomBytes(6).toString('hex');

class CrittersGame {
  constructor(code, { pace = 1, random = Math.random } = {}) {
    this.code = code;
    this.pace = pace;
    this.random = random;
    this.players = [];
    this.spectators = [];
    this.hostId = null;
    this.chat = [];
    this.onChange = () => {};
    this.onEvent = () => {};
    this.uidNext = 1;
    this.resetMatch();
  }

  resetMatch() {
    this.phase = 'lobby'; // lobby | pick | shop | fight | ended
    this.round = 0;
    this.endsAt = null;
    this.results = null;
    this.fights = null; // this round's fights, per player
    this.pool = {};
    for (const c of D.CRITTERS) this.pool[c.id] = D.POOL[c.tier];
    for (const p of this.players) this.resetPlayer(p);
  }

  resetPlayer(p) {
    Object.assign(p, {
      hp: D.START_HEALTH, gold: 0, xp: 0, level: 1, shop: [], frozen: false, bench: Array(D.BENCH_SIZE).fill(null), board: [],
      treats: [], treatOffer: null, twins: 0, items: [], streak: 0, alive: true, place: null, trainer: null, trainerOffer: null, powerUsed: false,
      lastOpp: null, lastResult: null, wins: 0, losses: 0, bestStar: 1, evolutions: 0,
    });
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

  // ---- seats ----

  addPlayer(name) {
    if (this.players.length >= MAX_PLAYERS) throw new Error('This match is full.');
    if (this.phase !== 'lobby') throw new Error('The match has started.');
    const p = { id: newId(), token: newId() + newId(), name: cleanName(name, this.players), isBot: false, connected: true };
    this.resetPlayer(p);
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    this.changed();
    return p;
  }

  addSpectator(name) {
    const s = { id: newId(), token: newId() + newId(), name: cleanName(name, this.players), connected: true };
    this.spectators.push(s);
    this.changed();
    return s;
  }

  addBot(byId) {
    if (byId) this.requireHost(byId);
    if (this.phase !== 'lobby') throw new Error('Only in the lobby.');
    const taken = new Set(this.players.map((p) => p.name));
    const p = this.addPlayer(BOT_NAMES.find((n) => !taken.has(n)) || `Bot ${this.players.length + 1}`);
    p.isBot = true;
    p.skill = 0.4 + this.random() * 0.6;
    p.brain = bots.newBrain(p.skill, this.random);
    return p;
  }

  removePlayer(pid) {
    const i = this.players.findIndex((p) => p.id === pid);
    if (i >= 0) {
      const p = this.players[i];
      if (this.phase === 'lobby') this.players.splice(i, 1);
      else if (!p.isBot) {
        p.isBot = true; // a robot keeps their team going
        p.skill = 0.6;
        p.brain = bots.newBrain(0.6, this.random);
        p.name = `${p.name} 🤖`;
      }
    }
    this.spectators = this.spectators.filter((s) => s.id !== pid);
    if (this.hostId === pid) this.hostId = this.players.find((x) => !x.isBot)?.id || null;
    this.changed();
  }

  rename(pid, name) {
    const p = this.get(pid);
    if (!p || this.phase !== 'lobby') return;
    p.name = cleanName(name, this.players.filter((x) => x !== p));
    this.changed();
  }

  // ---- the clock ----

  start(pid, now = Date.now()) {
    if (pid) this.requireHost(pid);
    if (this.phase !== 'lobby' && this.phase !== 'ended') throw new Error('Already playing.');
    if (this.players.length < 2) throw new Error('Add at least one more trainer (or a robot).');
    this.resetMatch();
    // each trainer is offered three trainers to be (nobody gets the same three)
    const ids = shuffle([...D.TRAINER_IDS], this.random);
    this.players.forEach((p, i) => {
      p.trainerOffer = [0, 1, 2].map((k) => ids[(i * 3 + k) % ids.length]);
      if (new Set(p.trainerOffer).size < 3) p.trainerOffer = shuffle([...D.TRAINER_IDS], this.random).slice(0, 3);
    });
    this.setPhase('pick', D.TIMES.pick, now);
  }

  setPhase(phase, seconds, now) {
    this.phase = phase;
    this.endsAt = seconds == null ? null : now + (seconds * 1000) / this.pace;
    this.phaseStart = now;
    this.onEvent('phase', { phase, round: this.round, endsAt: this.endsAt }, null);
    this.changed();
  }

  tick(now = Date.now()) {
    if (this.phase === 'lobby' || this.phase === 'ended') return;
    this.runBots(now);
    const over = this.endsAt != null && now >= this.endsAt;
    // everybody human has finished: no need to wait
    const humans = this.players.filter((p) => !p.isBot && p.alive && p.connected);
    const allReady = humans.length > 0 && humans.every((p) => p.ready);
    if (this.phase === 'pick' && (over || this.players.every((p) => p.trainer))) {
      for (const p of this.players) if (!p.trainer) p.trainer = p.trainerOffer[0];
      this.startShop(now);
    } else if (this.phase === 'shop' && (over || (allReady && now - this.phaseStart > 2500))) {
      this.startFights(now);
    } else if (this.phase === 'fight' && over) {
      this.finishFights(now);
    }
  }

  // ---- a round: shopping ----

  startShop(now) {
    this.round += 1;
    const r = this.round;
    for (const p of this.players) {
      p.ready = false;
      if (!p.alive) continue;
      p.powerUsed = false;
      // money: the round's pay, interest (1 per 10, up to 5), streaks, and trainers and treats
      const interest = Math.min(5, Math.floor(p.gold / 10));
      const s = Math.abs(p.streak);
      const streakPay = s >= 5 ? 3 : s >= 4 ? 2 : s >= 2 ? 1 : 0;
      const pay = D.roundPay(r) + (r > 1 ? interest + streakPay : 0) + (p.trainer === 'comet' ? 1 : 0) + (p.treats.includes('bowl') ? 2 : 0);
      p.gold += pay;
      p.lastPay = pay;
      if (r > 1) this.gainXp(p, 2 + (p.trainer === 'nova' ? 2 : 0));
      if (p.frozen) p.frozen = false;
      else this.rollShop(p);
      if (D.TREAT_ROUNDS.includes(r)) p.treatOffer = this.treatOffer(p);
    }
    this.setPhase('shop', r === 1 ? D.TIMES.firstShop : D.TIMES.shop, now);
  }

  treatOffer(p) {
    const pool = D.TREAT_IDS.filter((t) => !p.treats.includes(t) || ['piggy', 'bandage', 'twins', 'bag'].includes(t));
    // a charm for an element you already have is more likely
    const syn = synergies(p.board, []);
    const weights = pool.map((t) => (D.TREATS[t].type ? (syn.count[D.TREATS[t].type] ? 2 : 0.4) : 1));
    const out = [];
    while (out.length < 3 && pool.length) {
      const total = weights.reduce((a, b) => a + b, 0);
      let x = this.random() * total;
      let i = weights.findIndex((w) => (x -= w) <= 0);
      if (i < 0) i = 0;
      out.push(pool.splice(i, 1)[0]);
      weights.splice(i, 1);
    }
    return out;
  }

  oddsFor(p) {
    const base = D.ODDS[p.level];
    if (!p.treats.includes('clover')) return base;
    // the clover moves 10 points from the cheapest tier up to the next level's odds
    const next = D.ODDS[Math.min(D.MAX_LEVEL, p.level + 1)];
    return base.map((v, i) => Math.round((v + next[i]) / 2));
  }

  rollTier(p) {
    const odds = this.oddsFor(p);
    let x = this.random() * odds.reduce((a, b) => a + b, 0);
    for (let i = 0; i < odds.length; i++) if ((x -= odds[i]) <= 0) return i + 1;
    return 1;
  }

  drawCritter(tier) {
    for (let t = tier; t >= 1; t--) {
      const list = D.CRITTERS.filter((c) => c.tier === t && this.pool[c.id] > 0);
      const total = list.reduce((s, c) => s + this.pool[c.id], 0);
      if (!total) continue;
      let x = this.random() * total;
      for (const c of list) if ((x -= this.pool[c.id]) <= 0) return c.id;
      return list[0].id;
    }
    return null;
  }

  rollShop(p) {
    p.shop = Array.from({ length: D.SHOP_SIZE }, () => this.drawCritter(this.rollTier(p)));
  }

  gainXp(p, n) {
    if (p.level >= D.MAX_LEVEL) return;
    p.xp += n;
    while (p.level < D.MAX_LEVEL && p.xp >= D.XP_TO_NEXT[p.level]) {
      p.xp -= D.XP_TO_NEXT[p.level];
      p.level += 1;
      this.onEvent('levelUp', { level: p.level }, p.id);
    }
    if (p.level >= D.MAX_LEVEL) p.xp = 0;
  }

  boardCap(p) {
    return p.level + (p.treats.includes('slot') ? 1 : 0);
  }

  // ---- what a trainer can do ----

  act(pid, a = {}) {
    const p = this.get(pid);
    if (!p || !p.alive) throw new Error('You are out of this match.');
    if (!['shop', 'fight'].includes(this.phase)) throw new Error('Not now.');
    const fighting = this.phase === 'fight';
    switch (a.type) {
      case 'buy':
        return this.buy(p, Number(a.slot));
      case 'sell':
        return this.sell(p, a.from, fighting);
      case 'move':
        return this.move(p, a.from, a.to, fighting);
      case 'reroll':
        if (p.gold < D.COST.reroll) throw new Error('Not enough gold.');
        p.gold -= D.COST.reroll;
        p.frozen = false;
        this.rollShop(p);
        break;
      case 'xp':
        if (p.level >= D.MAX_LEVEL) throw new Error('Already at the top level.');
        if (p.gold < D.COST.xp) throw new Error('Not enough gold.');
        p.gold -= D.COST.xp;
        this.gainXp(p, D.COST.xpGain);
        break;
      case 'freeze':
        p.frozen = !p.frozen;
        break;
      case 'power':
        this.usePower(p);
        break;
      case 'treat':
        this.takeTreat(p, String(a.id));
        break;
      case 'equip':
        this.equip(p, Number(a.item), a.to, fighting);
        break;
      case 'ready':
        p.ready = !!a.on;
        break;
      default:
        throw new Error('Unknown action.');
    }
    this.changed();
    return {};
  }

  pickTrainer(pid, id) {
    const p = this.get(pid);
    if (!p || this.phase !== 'pick' || !p.trainerOffer?.includes(id)) throw new Error('Not one of your trainers.');
    p.trainer = id;
    this.changed();
  }

  copiesOf(p, id, star) {
    const out = [];
    p.board.forEach((u) => u.id === id && u.star === star && out.push(u));
    p.bench.forEach((u) => u && u.id === id && u.star === star && out.push(u));
    return out;
  }

  buy(p, slot) {
    const id = p.shop[slot];
    if (!id) throw new Error('That slot is empty.');
    const c = D.BY_ID[id];
    if (p.gold < c.tier) throw new Error('Not enough gold.');
    if (this.pool[id] <= 0) throw new Error('None left!');
    const free = p.bench.indexOf(null);
    const merges = this.copiesOf(p, id, 1).length >= 2;
    if (free < 0 && !merges) throw new Error('Your bench is full.');
    p.gold -= c.tier;
    p.shop[slot] = null;
    this.pool[id] -= 1;
    this.addUnit(p, id);
    if (p.twins > 0 && this.pool[id] > 0) {
      p.twins -= 1;
      this.pool[id] -= 1;
      if (p.bench.includes(null) || this.copiesOf(p, id, 1).length >= 2) this.addUnit(p, id);
      else this.pool[id] += 1;
    }
    this.changed();
    return {};
  }

  addUnit(p, id) {
    const u = { uid: this.uidNext++, id, star: 1, buff: 1, items: [] };
    const free = p.bench.indexOf(null);
    if (free >= 0) p.bench[free] = u;
    else p.bench.push(u); // only for a moment: the merge below makes room
    this.merge(p, id, 1);
    p.bench = p.bench.slice(0, Math.max(D.BENCH_SIZE, p.bench.length));
    while (p.bench.length > D.BENCH_SIZE && p.bench[p.bench.length - 1] === null) p.bench.pop();
  }

  // three of a kind (same star) become one of the next star: on the field if one was there
  merge(p, id, star) {
    if (star >= 3) return;
    const copies = this.copiesOf(p, id, star);
    if (copies.length < 3) return;
    const three = copies.slice(0, 3);
    const keep = three.find((u) => p.board.includes(u)) || three[0];
    for (const u of three) {
      if (u === keep) continue;
      const bi = p.bench.indexOf(u);
      if (bi >= 0) p.bench[bi] = null;
      p.board = p.board.filter((x) => x !== u);
    }
    keep.star = star + 1;
    keep.buff = Math.max(...three.map((u) => u.buff || 1));
    // the evolved critter keeps up to two of the three's items; the rest go back in your bag
    const held = three.flatMap((u) => u.items || []);
    keep.items = held.slice(0, D.MAX_ITEMS);
    this.giveItems(p, held.slice(D.MAX_ITEMS));
    p.evolutions += 1;
    p.bestStar = Math.max(p.bestStar, keep.star);
    if (p.trainer === 'kit') p.gold += 2;
    this.onEvent('evolve', { uid: keep.uid, id, star: keep.star }, p.id);
    this.merge(p, id, star + 1);
  }

  findUnit(p, from) {
    if (from && from.bench != null) {
      const i = Number(from.bench);
      return { unit: p.bench[i] || null, where: 'bench', i };
    }
    if (from && from.c != null) {
      const u = p.board.find((x) => x.c === Number(from.c) && x.r === Number(from.r));
      return { unit: u || null, where: 'board' };
    }
    return { unit: null };
  }

  sell(p, from, fighting) {
    const f = this.findUnit(p, from);
    if (!f.unit) throw new Error('Nothing there.');
    if (f.where === 'board' && fighting) throw new Error('Not while they are fighting.');
    const u = f.unit;
    const copies = Math.pow(3, u.star - 1);
    p.gold += D.BY_ID[u.id].tier * copies - (u.star > 1 ? 1 : 0);
    this.pool[u.id] += copies;
    if (f.where === 'bench') p.bench[f.i] = null;
    else p.board = p.board.filter((x) => x !== u);
    this.giveItems(p, u.items || []);
    this.changed();
    return {};
  }

  // ---- held items ----

  giveItems(p, list) {
    for (const it of list) if (D.ITEMS[it] && p.items.length < 10) p.items.push(it);
  }

  randomItem() {
    return D.ITEM_IDS[Math.floor(this.random() * D.ITEM_IDS.length)];
  }

  equip(p, index, to, fighting) {
    const it = p.items[index];
    if (!it) throw new Error('No such item.');
    const f = this.findUnit(p, to);
    if (!f.unit) throw new Error('Drop it on a critter.');
    if (fighting && f.where === 'board') throw new Error('Not while they are fighting.');
    f.unit.items = f.unit.items || [];
    if (f.unit.items.length >= D.MAX_ITEMS) throw new Error(`A critter can hold ${D.MAX_ITEMS} items.`);
    f.unit.items.push(it);
    p.items.splice(index, 1);
    this.onEvent('equip', { uid: f.unit.uid, item: it }, p.id);
    this.changed();
    return {};
  }

  move(p, from, to, fighting) {
    const f = this.findUnit(p, from);
    if (!f.unit) throw new Error('Nothing there.');
    const toBoard = to && to.c != null;
    if (fighting && (f.where === 'board' || toBoard)) throw new Error('Not while they are fighting.');
    if (toBoard) {
      const c = Number(to.c);
      const r = Number(to.r);
      if (!(c >= 0 && c < D.BOARD.cols && r >= 0 && r < D.BOARD.rows)) throw new Error('Off the field.');
      const there = p.board.find((x) => x.c === c && x.r === r);
      if (f.where === 'bench') {
        if (!there && p.board.length >= this.boardCap(p)) throw new Error(`Only ${this.boardCap(p)} on the field at your level.`);
        p.bench[f.i] = there || null;
        if (there) {
          delete there.c;
          delete there.r;
          p.board = p.board.filter((x) => x !== there);
        }
        Object.assign(f.unit, { c, r });
        p.board.push(f.unit);
      } else {
        if (there) Object.assign(there, { c: f.unit.c, r: f.unit.r });
        Object.assign(f.unit, { c, r });
      }
    } else if (to && to.bench != null) {
      const i = Number(to.bench);
      if (!(i >= 0 && i < D.BENCH_SIZE)) throw new Error('Off the bench.');
      const there = p.bench[i];
      if (f.where === 'bench') {
        p.bench[i] = f.unit;
        p.bench[f.i] = there;
      } else {
        if (there) {
          Object.assign(there, { c: f.unit.c, r: f.unit.r });
          p.board.push(there);
        }
        p.board = p.board.filter((x) => x !== f.unit);
        delete f.unit.c;
        delete f.unit.r;
        p.bench[i] = f.unit;
      }
    } else throw new Error('Put it somewhere.');
    this.changed();
    return {};
  }

  usePower(p) {
    const t = D.TRAINERS[p.trainer];
    if (!t || t.passive) throw new Error('Your trainer works all by themselves.');
    if (p.powerUsed) throw new Error('Once a round.');
    if (p.gold < t.cost) throw new Error('Not enough gold.');
    if (p.trainer === 'chef' && !p.board.length) throw new Error('Put a critter on the field first.');
    p.gold -= t.cost;
    p.powerUsed = true;
    if (p.trainer === 'angler') {
      const cur = p.shop[0] ? D.BY_ID[p.shop[0]].tier : 1;
      p.shop[0] = this.drawCritter(Math.min(5, cur + 1));
      this.onEvent('power', { trainer: 'angler', id: p.shop[0] }, p.id);
    } else if (p.trainer === 'chef') {
      const u = p.board[Math.floor(this.random() * p.board.length)];
      u.buff = (u.buff || 1) * 1.1;
      this.onEvent('power', { trainer: 'chef', uid: u.uid }, p.id);
    } else if (p.trainer === 'lou') {
      const roll = 1 + Math.floor(this.random() * 6);
      p.gold += roll;
      this.onEvent('power', { trainer: 'lou', roll }, p.id);
    }
  }

  takeTreat(p, id) {
    if (!p.treatOffer || !p.treatOffer.includes(id)) throw new Error('Not on offer.');
    p.treatOffer = null;
    if (id === 'piggy') p.gold += 12;
    else if (id === 'bandage') p.hp = Math.min(D.START_HEALTH, p.hp + 15);
    else if (id === 'twins') p.twins += 3;
    else if (id === 'bag') this.giveItems(p, [this.randomItem(), this.randomItem()]);
    else p.treats.push(id);
    this.onEvent('treat', { id }, p.id);
  }

  // ---- a round: fighting ----

  // before a fight, an empty space on the field is filled from the bench (melee in front, shooters behind)
  autoFill(p) {
    const cap = this.boardCap(p);
    while (p.board.length < cap) {
      const i = p.bench.findIndex((u) => u);
      if (i < 0) break;
      const u = p.bench[i];
      const back = D.BASE[D.BY_ID[u.id].role].range > 1;
      const rows = back ? [3, 2, 1, 0] : [0, 1, 2, 3];
      let spot = null;
      for (const r of rows) {
        for (const c of [3, 2, 4, 1, 5, 0, 6]) if (!p.board.some((x) => x.c === c && x.r === r)) {
          spot = { c, r };
          break;
        }
        if (spot) break;
      }
      if (!spot) break;
      p.bench[i] = null;
      Object.assign(u, spot);
      p.board.push(u);
    }
  }

  teamOf(p) {
    return { units: p.board.map((u) => ({ uid: u.uid, id: u.id, star: u.star, c: u.c, r: u.r, buff: u.buff, items: u.items || [] })), treats: p.treats, trainer: p.trainer };
  }

  wildTeam(round) {
    const w = D.WILD[round];
    return { units: w.units.map(([id, star, c, r], i) => ({ uid: 100000 + i, id, star, c, r })), treats: [], trainer: null };
  }

  startFights(now) {
    const alive = this.players.filter((p) => p.alive);
    for (const p of alive) {
      this.autoFill(p);
      if (p.treatOffer) this.takeTreat(p, p.treatOffer[Math.floor(this.random() * p.treatOffer.length)]);
    }
    const seed = Math.floor(this.random() * 1e9);
    this.fights = {};
    const wild = D.WILD[this.round];
    if (wild) {
      for (const p of alive) {
        const f = fight(this.teamOf(p), this.wildTeam(this.round), seed + alive.indexOf(p));
        this.fights[p.id] = { you: 'a', opp: { wild: true, gym: !!wild.gym, name: wild.name, icon: wild.icon || '🌳' }, ...f };
      }
    } else {
      // pairs; nobody meets the same trainer twice in a row if it can be helped; an odd one out meets a ghost
      let order = shuffle([...alive], this.random);
      for (let k = 0; k < 6; k++) {
        if (!order.some((p, i) => i % 2 === 0 && order[i + 1] && order[i + 1].id === p.lastOpp)) break;
        order = shuffle([...alive], this.random);
      }
      for (let i = 0; i < order.length; i += 2) {
        const p = order[i];
        const q = order[i + 1];
        if (q) {
          const f = fight(this.teamOf(p), this.teamOf(q), seed + i);
          this.fights[p.id] = { you: 'a', opp: { id: q.id, name: q.name, trainer: q.trainer }, ...f };
          this.fights[q.id] = { you: 'b', opp: { id: p.id, name: p.name, trainer: p.trainer }, ...f, shared: p.id };
          p.lastOpp = q.id;
          q.lastOpp = p.id;
        } else {
          const others = this.players.filter((x) => x !== p && (x.alive || x.board.length));
          const g = others[Math.floor(this.random() * others.length)];
          const f = fight(this.teamOf(p), g ? this.teamOf(g) : { units: [] }, seed + i);
          this.fights[p.id] = { you: 'a', opp: { id: g?.id, name: g ? g.name : 'Nobody', trainer: g?.trainer, ghost: true }, ...f };
        }
      }
    }
    // everybody gets their own fight to watch
    let longest = 0;
    for (const [pid, f] of Object.entries(this.fights)) {
      longest = Math.max(longest, f.duration);
      this.onEvent('fight', { round: this.round, you: f.you, opp: f.opp, start: f.start, events: f.events, winner: f.winner, duration: f.duration }, pid);
    }
    this.setPhase('fight', Math.min(D.TIMES.fightMax, longest + D.TIMES.afterFight), now);
  }

  damageFrom(f, side) {
    // the winner's survivors hurt: a little for the round, and more for each critter left standing
    const left = f.survivors[side];
    const base = 1 + Math.floor(this.round / 6);
    return base + left.reduce((s, u) => s + 1 + Math.floor((D.BY_ID[u.id].tier - 1) / 2) + (u.star - 1), 0);
  }

  finishFights(now) {
    const wild = D.WILD[this.round];
    for (const p of this.players.filter((x) => x.alive)) {
      const f = this.fights?.[p.id];
      if (!f) continue;
      const me = f.you;
      const them = me === 'a' ? 'b' : 'a';
      const won = f.winner === me;
      const lost = f.winner === them || f.winner === 'draw';
      p.lastResult = won ? 'win' : f.winner === 'draw' ? 'draw' : 'loss';
      if (wild) {
        // wild critters always drop something; beating them (or a Gym Leader) drops more
        const items = [this.randomItem()];
        if (won && wild.gym) items.push(this.randomItem());
        const gold = won ? (wild.gym ? 5 : 1 + Math.floor(this.random() * 2)) : 0;
        p.gold += gold;
        this.giveItems(p, items);
        this.onEvent('loot', { gold, items, gym: !!wild.gym }, p.id);
      }
      if (won) {
        p.wins += 1;
        p.streak = p.streak > 0 ? p.streak + 1 : 1;
      }
      if (lost) {
        p.losses += 1;
        if (!wild) p.streak = p.streak < 0 ? p.streak - 1 : -1;
        let dmg = this.damageFrom(f, them === 'a' ? 'a' : 'b');
        if (f.winner === 'draw') dmg = 1 + Math.floor(this.round / 6);
        if (wild && !wild.gym) dmg = Math.min(dmg, 4);
        if (p.trainer === 'starling') dmg = Math.max(1, dmg - 3);
        p.hp -= dmg;
        p.lastDamage = dmg;
        this.onEvent('hurt', { dmg }, p.id);
      }
    }
    // knocked out: the order they fall in is their place
    const falling = this.players.filter((p) => p.alive && p.hp <= 0).sort((a, b) => a.hp - b.hp);
    for (const p of falling) {
      p.alive = false;
      p.place = this.players.filter((x) => x.alive).length + 1;
      this.returnToPool(p);
      this.onEvent('out', { id: p.id, place: p.place }, null);
    }
    const alive = this.players.filter((p) => p.alive);
    if (alive.length <= 1 || this.round >= D.MAX_ROUNDS) return this.end(now);
    this.startShop(now);
  }

  returnToPool(p) {
    for (const u of [...p.board, ...p.bench.filter(Boolean)]) this.pool[u.id] += Math.pow(3, u.star - 1);
  }

  end(now = Date.now()) {
    const alive = this.players.filter((p) => p.alive).sort((a, b) => b.hp - a.hp);
    alive.forEach((p, i) => (p.place = i + 1));
    this.phase = 'ended';
    this.endsAt = null;
    this.results = [...this.players]
      .sort((a, b) => a.place - b.place)
      .map((p) => ({ id: p.id, name: p.name, isBot: p.isBot, trainer: p.trainer, place: p.place, hp: Math.max(0, p.hp), wins: p.wins, board: p.board.map((u) => ({ id: u.id, star: u.star })), bestStar: p.bestStar }));
    this.onEvent('phase', { phase: 'ended' }, null);
    this.changed();
    void now;
  }

  toLobby(pid) {
    if (pid) this.requireHost(pid);
    if (this.phase !== 'ended') throw new Error('The match is still on.');
    this.resetMatch();
    this.changed();
  }

  // ---- robots ----

  runBots(now) {
    if (this.phase === 'pick') {
      for (const p of this.players) if (p.isBot && !p.trainer && this.random() < 0.05) p.trainer = bots.pickTrainer(p, this.random);
      return;
    }
    if (this.phase !== 'shop') return;
    for (const p of this.players) {
      if (!p.isBot || !p.alive || p.ready) continue;
      if (now - this.phaseStart < (600 + p.brain.delay) / this.pace) continue;
      bots.shopTurn(this, p);
      p.ready = true;
      this.changed();
    }
  }

  // ---- talk ----

  addChat(pid, text) {
    const who = this.get(pid) || this.spectators.find((s) => s.id === pid);
    const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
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

  viewFor(pid) {
    const you = this.get(pid);
    const pub = (p) => ({
      id: p.id, name: p.name, isBot: p.isBot, connected: p.connected, trainer: p.trainer, hp: Math.max(0, p.hp), level: p.level, alive: p.alive,
      place: p.place, streak: p.streak, lastResult: p.lastResult, ready: !!p.ready,
      board: p.board.map((u) => ({ id: u.id, star: u.star, c: u.c, r: u.r, items: u.items || [] })),
      treats: p.treats,
    });
    let me = null;
    if (you) {
      const syn = synergies(you.board, you.treats);
      me = {
        id: you.id, isHost: this.hostId === you.id, gold: you.gold, xp: you.xp, xpNext: D.XP_TO_NEXT[you.level] || 0, level: you.level, cap: this.boardCap(you),
        shop: you.shop, frozen: you.frozen, bench: you.bench, board: you.board, trainer: you.trainer, trainerOffer: you.trainerOffer, powerUsed: you.powerUsed,
        treats: you.treats, treatOffer: you.treatOffer, twins: you.twins, items: you.items, hp: you.hp, alive: you.alive, place: you.place, streak: you.streak,
        odds: this.oddsFor(you), syn: syn.count, ready: !!you.ready, lastPay: you.lastPay || 0,
      };
    }
    return {
      code: this.code,
      phase: this.phase,
      round: this.round,
      endsAt: this.endsAt,
      hostId: this.hostId,
      wild: D.WILD[this.round] ? { name: D.WILD[this.round].name, gym: !!D.WILD[this.round].gym, icon: D.WILD[this.round].icon || '🌳' } : null,
      nextWild: D.WILD[this.round + 1] ? { name: D.WILD[this.round + 1].name, gym: !!D.WILD[this.round + 1].gym } : null,
      players: this.players.map(pub),
      spectators: this.spectators.map((s) => ({ id: s.id, name: s.name })),
      you: me || { id: pid, spectator: true },
      chat: this.chat.slice(-20),
      results: this.results,
    };
  }

  destroy() {
    this.onChange = () => {};
    this.onEvent = () => {};
  }
}

function shuffle(a, random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function cleanName(name, others = []) {
  let n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Trainer';
  const taken = new Set(others.map((p) => p.name));
  if (taken.has(n)) {
    let i = 2;
    while (taken.has(`${n} ${i}`)) i++;
    n = `${n} ${i}`;
  }
  return n;
}

module.exports = { CrittersGame, MAX_PLAYERS, EMOTES, seeded };
