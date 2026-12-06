// Star Critters: a fight. Two teams on one 7 x 8 hex field (each team's own 7 x 4 half), fought out in tenths of a
// second: critters walk to the nearest enemy, attack when in reach, fill their energy and use their power. The same
// teams and the same seed always give the same fight; the browser just replays the list of what happened.
const D = require('./data');

const COLS = 7;
const ROWS = 8;
const DT = 0.1;
const MAX_T = 30;

function seeded(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- the hex field ("odd-r": odd rows sit half a tile to the right) ----
function cube(c, r) {
  const x = c - (r - (r & 1)) / 2;
  return [x, r, -x - r];
}
function hexDist(a, b) {
  const [ax, ay, az] = cube(a.c, a.r);
  const [bx, by, bz] = cube(b.c, b.r);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by), Math.abs(az - bz));
}
const EVEN = [[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]];
const ODD = [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]];
function neighbours(c, r) {
  return (r & 1 ? ODD : EVEN).map(([dc, dr]) => ({ c: c + dc, r: r + dr })).filter((p) => p.c >= 0 && p.c < COLS && p.r >= 0 && p.r < ROWS);
}

// your half (row 0 is your front row) on the shared field: team "a" sits at the bottom, team "b" is turned round at the top
function toField(side, c, r) {
  return side === 'a' ? { c, r: 4 + r } : { c: COLS - 1 - c, r: 3 - r };
}

function typeMult(att, def) {
  if (D.TYPES[att].beats === def) return 1.5;
  if (D.TYPES[def].beats === att) return 0.75;
  return 1;
}

// How many different critters of each element and job a team has (charms count as one more).
function synergies(units, treats = []) {
  const seen = new Set();
  const count = {};
  for (const u of units) {
    if (seen.has(u.id)) continue;
    seen.add(u.id);
    const c = D.BY_ID[u.id];
    count[c.type] = (count[c.type] || 0) + 1;
    count[c.role] = (count[c.role] || 0) + 1;
  }
  for (const t of treats) if (D.TREATS[t]?.type) count[D.TREATS[t].type] = (count[D.TREATS[t].type] || 0) + 1;
  const level = {};
  for (const [k, n] of Object.entries(count)) {
    const def = D.TYPES[k] || D.ROLES[k];
    level[k] = def.bonus.filter((x) => n >= x).length; // 0, 1 or 2
  }
  return { count, level };
}

// A team going into a fight: { units: [{ uid, id, star, c, r, buff }], treats: [], trainer }
function buildUnits(side, team) {
  const syn = synergies(team.units, team.treats);
  const L = syn.level;
  const tr = new Set(team.treats || []);
  return team.units.map((u) => {
    const def = D.BY_ID[u.id];
    const s = D.statsOf(u.id, u.star);
    const buff = u.buff || 1;
    let hp = s.hp * buff;
    let atk = s.atk * buff;
    let as = s.as;
    let red = 0;
    let mana = 0;
    let power = s.power;
    const t = def.type;
    const ro = def.role;
    if (t === 'blaze' && L.blaze) atk *= L.blaze >= 2 ? 1.45 : 1.2;
    if (t === 'rock' && L.rock) red = L.rock >= 2 ? 0.35 : 0.18;
    if (t === 'zap' && L.zap) as *= L.zap >= 2 ? 1.45 : 1.2;
    if (t === 'splash' && L.splash) mana += L.splash >= 2 ? 50 : 25;
    if (ro === 'guard' && L.guard) hp += L.guard >= 2 ? 750 : 300;
    if (ro === 'brawler' && L.brawler) hp *= L.brawler >= 2 ? 1.45 : 1.2;
    if (ro === 'shooter' && L.shooter) as *= L.shooter >= 2 ? 1.45 : 1.2;
    if (ro === 'mystic' && L.mystic) power *= L.mystic >= 2 ? 1.8 : 1.35;
    if (tr.has('spice')) atk *= 1.15;
    if (tr.has('zoom')) as *= 1.15;
    if (tr.has('hearty')) hp *= 1.18;
    if (tr.has('coat')) red = 1 - (1 - red) * 0.88;
    if (tr.has('battery')) mana += 35;
    // held items
    const it = new Set();
    const items = (u.items || []).filter((x) => D.ITEMS[x]);
    for (const x of items) it.add(x);
    const count = (x) => items.filter((y) => y === x).length;
    atk *= Math.pow(1.25, count('berry'));
    hp *= Math.pow(1.3, count('apple'));
    as *= Math.pow(1.25, count('banana'));
    mana += 40 * count('juice');
    for (let i = 0; i < count('helmet'); i++) red = 1 - (1 - red) * 0.8;
    power *= Math.pow(1.4, count('orb'));
    const pos = toField(side, u.c, u.r);
    return {
      uid: u.uid, id: u.id, star: u.star, side, type: t, role: ro, c: pos.c, r: pos.r,
      hp: Math.round(hp), maxHp: Math.round(hp), atk, as, range: s.range + (it.has('boots') ? 1 : 0), red, items,
      fast: it.has('boots'), double: 0.25 * count('scarf'), thorns: 0.25 * count('thorns'), mana: Math.min(mana, s.mana - 1), maxMana: s.mana, power,
      shield: team.trainer === 'warden' && u.r === 0 ? 350 : 0,
      burn: 0, stun: 0, atkT: 0.35, moveT: 0, target: null, alive: true, rally: 0, rallyMult: 1,
      regen: (t === 'sprout' && L.sprout ? (L.sprout >= 2 ? 0.06 : 0.03) : 0) + 0.03 * count('bell'),
      steal: (ro === 'brawler' && L.brawler ? (L.brawler >= 2 ? 0.15 : 0.08) : 0) + 0.15 * count('honey'),
      burnOnHit: (t === 'blaze' && L.blaze >= 2) || it.has('charcoal'),
      manaOnHit: (t === 'splash' && L.splash >= 2 ? 3 : 0) + 2 * count('juice'),
    };
  });
}

// The fight. Returns the starting line-up, what happened (events), who won and who is still standing.
function fight(teamA, teamB, seed = 1) {
  const rnd = seeded(seed);
  const units = [...buildUnits('a', teamA), ...buildUnits('b', teamB)];
  const events = [];
  let t = 0;
  const occupied = (c, r, except) => units.some((u) => u.alive && u !== except && u.c === c && u.r === r);
  // two critters put on the same tile (or the same mirrored tile) slide to the nearest free one
  for (const u of units) {
    if (!occupied(u.c, u.r, u)) continue;
    const free = [];
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) if (!occupied(c, r, u)) free.push({ c, r });
    free.sort((a, b) => hexDist(a, u) - hexDist(b, u));
    if (free[0]) Object.assign(u, free[0]);
  }
  const start = units.map((u) => ({ uid: u.uid, id: u.id, star: u.star, side: u.side, items: u.items, c: u.c, r: u.r, hp: u.hp, maxHp: u.maxHp, mana: u.mana, maxMana: u.maxMana, shield: u.shield }));
  const enemiesOf = (u) => units.filter((x) => x.alive && x.side !== u.side);
  const friendsOf = (u) => units.filter((x) => x.alive && x.side === u.side);
  const ev = (e) => events.push({ t: Math.round(t * 10) / 10, ...e });

  function hurt(src, v, amount, kind) {
    if (!v.alive) return 0;
    let d = amount * typeMult(src.type, v.type) * (1 - v.red);
    d = Math.max(1, Math.round(d));
    let dealt = d;
    if (v.shield > 0) {
      const s = Math.min(v.shield, d);
      v.shield -= s;
      d -= s;
    }
    v.hp -= d;
    v.mana = Math.min(v.maxMana, v.mana + 5);
    if (src.steal && kind === 'hit') src.hp = Math.min(src.maxHp, src.hp + dealt * src.steal);
    if (src.burnOnHit && kind === 'hit') {
      if (v.burn <= 0) ev({ k: 'burn', u: v.uid, d: 3 });
      v.burn = 3;
    }
    // a cactus coat pricks whoever hits it
    if (v.thorns && kind === 'hit' && src.alive) {
      src.hp -= dealt * v.thorns;
      if (src.hp <= 0) {
        src.hp = 0;
        src.alive = false;
        ev({ k: 'die', u: src.uid, by: v.uid });
      }
    }
    if (v.hp <= 0) {
      v.hp = 0;
      v.alive = false;
      ev({ k: 'die', u: v.uid, by: src.uid });
    }
    return dealt;
  }

  function nearest(u, list) {
    let best = null;
    let bd = 1e9;
    for (const x of list) {
      const d = hexDist(u, x);
      if (d < bd || (d === bd && x.uid < best.uid)) {
        bd = d;
        best = x;
      }
    }
    return best;
  }

  function cast(u) {
    const p = u.power;
    const def = D.BY_ID[u.id].power;
    const fx = [];
    const hitOne = (v, amount) => {
      const d = hurt(u, v, amount, 'power');
      fx.push({ v: v.uid, d, hp: Math.round(v.hp), sh: Math.round(v.shield) });
    };
    const enemies = enemiesOf(u);
    const target = u.target && u.target.alive ? u.target : nearest(u, enemies);
    let to = null;
    switch (def.kind) {
      case 'bolt':
        if (target) hitOne(target, p);
        break;
      case 'nova':
        for (const v of enemies) if (hexDist(u, v) <= 2) hitOne(v, p);
        break;
      case 'heal': {
        const friends = friendsOf(u);
        const list = def.all ? friends : [friends.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.uid - b.uid)[0]];
        for (const f of list) {
          f.hp = Math.min(f.maxHp, f.hp + p);
          fx.push({ v: f.uid, h: Math.round(p), hp: Math.round(f.hp), sh: Math.round(f.shield) });
        }
        break;
      }
      case 'shield':
        u.shield += p;
        fx.push({ v: u.uid, s: Math.round(p), hp: Math.round(u.hp), sh: Math.round(u.shield) });
        break;
      case 'rally':
        for (const f of friendsOf(u))
          if (hexDist(u, f) <= 2) {
            f.rally = 4;
            f.rallyMult = 1 + p;
            fx.push({ v: f.uid, r: 1, hp: Math.round(f.hp), sh: Math.round(f.shield) });
          }
        break;
      case 'stun': {
        const list = def.all ? enemies : target ? [target] : [];
        for (const v of list) {
          hitOne(v, p);
          v.stun = Math.max(v.stun, def.stun);
          fx[fx.length - 1].st = def.stun;
        }
        break;
      }
      case 'chain': {
        let from = target;
        const hit = new Set();
        for (let i = 0; i < def.n && from; i++) {
          hit.add(from);
          hitOne(from, p);
          from = nearest(from, enemiesOf(u).filter((x) => !hit.has(x)));
        }
        break;
      }
      case 'rain': {
        const pool = [...enemies];
        for (let i = 0; i < def.n && pool.length; i++) {
          const v = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
          hitOne(v, p);
        }
        break;
      }
      case 'leap': {
        let far = null;
        let fd = -1;
        for (const v of enemies) {
          const d = hexDist(u, v);
          if (d > fd || (d === fd && v.uid < far.uid)) {
            fd = d;
            far = v;
          }
        }
        if (far) {
          const spot = neighbours(far.c, far.r).find((n) => !occupied(n.c, n.r, u));
          if (spot) {
            u.c = spot.c;
            u.r = spot.r;
            to = spot;
          }
          u.target = far;
          hitOne(far, p);
        }
        break;
      }
      default:
    }
    ev({ k: 'cast', u: u.uid, kind: def.kind, fx, ...(to ? { c: to.c, r: to.r } : {}) });
  }

  let nextTick = 1;
  while (t < MAX_T) {
    const a = units.some((u) => u.alive && u.side === 'a');
    const b = units.some((u) => u.alive && u.side === 'b');
    if (!a || !b) break;
    t += DT;
    for (const u of units) {
      if (!u.alive) continue;
      if (u.burn > 0) {
        u.burn -= DT;
        u.hp -= u.maxHp * 0.02 * DT;
        if (u.hp <= 0) {
          u.hp = 0;
          u.alive = false;
          ev({ k: 'die', u: u.uid });
          continue;
        }
      }
      if (u.regen) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * u.regen * DT);
      u.rally = Math.max(0, u.rally - DT);
      if (u.stun > 0) {
        u.stun -= DT;
        continue;
      }
      u.atkT -= DT;
      u.moveT -= DT;
      if (!u.target || !u.target.alive) u.target = nearest(u, enemiesOf(u));
      const v = u.target;
      if (!v) continue;
      if (u.mana >= u.maxMana) {
        u.mana = 0;
        cast(u);
        u.atkT = Math.max(u.atkT, 0.3);
        continue;
      }
      if (hexDist(u, v) <= u.range) {
        if (u.atkT <= 0) {
          const as = u.as * (u.rally > 0 ? u.rallyMult : 1);
          u.atkT = 1 / as;
          const d = hurt(u, v, u.atk, 'hit');
          u.mana = Math.min(u.maxMana, u.mana + 10 + u.manaOnHit);
          ev({ k: 'at', u: u.uid, v: v.uid, d, hp: Math.round(v.hp), sh: Math.round(v.shield), m: Math.round(u.mana) });
          // a lucky scarf: sometimes a second hit straight after
          if (u.double && v.alive && u.alive && rnd() < u.double) {
            const d2 = hurt(u, v, u.atk, 'hit');
            ev({ k: 'at', u: u.uid, v: v.uid, d: d2, hp: Math.round(v.hp), sh: Math.round(v.shield), m: Math.round(u.mana), x2: 1 });
          }
        }
      } else if (u.moveT <= 0) {
        // one step towards the target, onto a free tile
        let best = null;
        let bd = hexDist(u, v);
        for (const n of neighbours(u.c, u.r)) {
          if (occupied(n.c, n.r, u)) continue;
          const d = hexDist(n, v);
          if (d < bd) {
            bd = d;
            best = n;
          }
        }
        if (!best) {
          // blocked: try a sideways step that keeps the distance (so a crowd flows round)
          const side = neighbours(u.c, u.r).filter((n) => !occupied(n.c, n.r, u) && hexDist(n, v) === hexDist(u, v));
          if (side.length) best = side[Math.floor(rnd() * side.length)];
        }
        if (best) {
          u.c = best.c;
          u.r = best.r;
          u.moveT = u.fast ? 0.22 : 0.45;
          ev({ k: 'mv', u: u.uid, c: u.c, r: u.r, ...(u.fast ? { f: 1 } : {}) });
        } else u.moveT = 0.2;
      }
    }
    // a health update now and then (for regeneration and burning, which happen every tenth)
    if (t >= nextTick) {
      nextTick += 1;
      ev({ k: 'hp', list: units.filter((u) => u.alive).map((u) => [u.uid, Math.round(u.hp), Math.round(u.shield)]) });
    }
  }
  const aLeft = units.filter((u) => u.alive && u.side === 'a');
  const bLeft = units.filter((u) => u.alive && u.side === 'b');
  const winner = aLeft.length && !bLeft.length ? 'a' : bLeft.length && !aLeft.length ? 'b' : 'draw';
  return {
    start,
    events,
    winner,
    duration: Math.round(t * 10) / 10,
    survivors: { a: aLeft.map((u) => ({ id: u.id, star: u.star })), b: bLeft.map((u) => ({ id: u.id, star: u.star })) },
  };
}

module.exports = { fight, synergies, hexDist, neighbours, toField, typeMult, seeded, COLS, ROWS };
