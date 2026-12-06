// How a robot flies its arena: every few tenths of a second it looks at a ring of spots around itself and moves to
// the safest one that is also under something to shoot and near the loot. A robot's skill sets how often it looks,
// how far ahead it sees bullets coming, and how wobbly its aim is, so robots die in all sorts of rounds.
const R = require('../../public/js/emoji/rules.js');

const { FIELD, AREA } = R;

function newBrain(skill = 0.6, random = Math.random) {
  return {
    skill, // 0 (hopeless) .. 1 (very good)
    random,
    think: 0,
    goal: { x: FIELD.w / 2, y: FIELD.h * 0.8 },
    shopping: null,
  };
}

// danger at a spot, looking `ahead` seconds into the future
function danger(a, x, y, ahead) {
  if (a.unstoppable()) return 0; // (a Mega Burger or a Rainbow Rush: nothing can hurt it)
  let d = 0;
  // where each bullet will be over the next moment (sampled), not just where it is now
  for (const f of a.foes) {
    if (f.lob) {
      // ⛄ a snowball in the air: keep out of the yellow circle where it lands (the sooner it lands, the more it matters)
      const L = f.lob;
      const dist = Math.hypot(L.x1 - x, L.y1 - y);
      const reach = R.SNOW.splat + 30;
      if (dist < reach) d += (reach - dist) * (L.t > L.dur * 0.5 ? 6 : 1.5);
      continue;
    }
    for (const k of [0, 0.5, 1]) {
      const fx = f.x + f.vx * ahead * k;
      const fy = f.y + f.vy * ahead * k;
      const dist = Math.hypot(fx - x, fy - y);
      if (dist < 60) d += (60 - dist) * 6;
    }
  }
  for (const e of a.enemies) {
    let reach = e.r + 46;
    if (e.kind === 'bomb') reach = e.stage === 'fuse' ? (e.timer < 1 ? 120 : 30) : e.stage === 'boom' ? 120 : 75;
    // (a squid's yellow ring: get out of it before the shock; a puffing puffer: back off before the spines)
    const ring = (e.kind === 'squid' && e.stage === 'charge' && !(e.frozen > 0)) || (e.kind === 'puffer' && e.stage === 'puff');
    if (ring) reach = e.kind === 'squid' ? R.SQUID.reach + 40 : e.r + 110;
    if (e.kind === 'flake') reach = e.r + 22; // (❄️ only chills: not worth much of a detour)
    const dist = Math.hypot(e.x - x, e.y - y);
    if (dist < reach) d += (reach - dist) * (e.kind === 'bomb' || ring ? 4 : e.kind === 'flake' ? 1 : 2.5);
    // 🐧 a penguin's yellow lane: get off its row before it slides
    if (e.kind === 'penguin' && (e.stage === 'aim' || e.stage === 'slide') && !(e.frozen > 0)) {
      const off = Math.abs(y - e.y);
      const ahead = e.dir * (x - e.x) > -e.r;
      if (ahead && off < e.r + 36) d += (e.r + 36 - off) * (e.stage === 'slide' ? 12 : 7);
    }
  }
  if (a.boss) {
    const dist = Math.hypot(a.boss.x - x, a.boss.y - y);
    if (dist < a.boss.r + 90) d += (a.boss.r + 90 - dist) * 4;
    // a shark's lunge: the yellow line from where it is to where it will be
    const L = a.boss.lunge;
    if (L && L.t < L.warn + L.go) {
      const vx = L.x1 - L.x0;
      const vy = L.y1 - L.y0;
      const u = Math.max(0, Math.min(1, ((x - L.x0) * vx + (y - L.y0) * vy) / (vx * vx + vy * vy || 1)));
      const off = Math.hypot(x - (L.x0 + vx * u), y - (L.y0 + vy * u));
      const w = a.boss.r + 50;
      if (off < w) d += (w - off) * 14;
    }
  }
  // a laser's yellow line (stay out of it), and the cone under a tractor beam
  for (const bm of a.beams || []) {
    if (bm.t >= bm.warn + bm.dur) continue;
    if (bm.kind === 'laser') {
      const dx = x - bm.x0;
      const dy = y - bm.y0;
      const along = dx * Math.cos(bm.ang) + dy * Math.sin(bm.ang);
      const across = Math.abs(-dx * Math.sin(bm.ang) + dy * Math.cos(bm.ang));
      if (along > 0 && across < bm.w / 2 + 44) d += (bm.w / 2 + 44 - across) * 12;
    } else if (bm.kind === 'tractor') {
      const depth = y - bm.y0;
      if (depth > 0 && Math.abs(x - bm.x0) < 70 + depth * 0.32) d += 260;
    } else if (bm.kind === 'avalanche' && !bm.fired) {
      // snowballs about to roll down from the yellow arrows: keep out of their columns near the top
      for (const bx of bm.xs) {
        const off = Math.abs(x - bx);
        if (off < 42 && y < a.F.h * 0.45) d += (42 - off) * 6;
      }
    } else if (bm.kind === 'rise' && !bm.fired) {
      // bubbles about to rise from the yellow arrows: keep out of their columns near the bottom
      for (const bx of bm.xs) {
        const off = Math.abs(x - bx);
        if (off < 40 && y > a.F.h * 0.55) d += (40 - off) * 6;
      }
    } else if (bm.kind === 'bolt' && !bm.fired) {
      // a Thunderbolt's mark: once it stops following, get out from under it
      const off = Math.abs(x - bm.x0);
      if (off < bm.w / 2 + 50) d += (bm.w / 2 + 50 - off) * (bm.t >= bm.track ? 16 : 3);
    }
  }
  return d;
}

// The robot's hand on the mouse this frame (leaning into a 🌨️ blizzard, a good robot almost exactly).
function botInput(a, brain, dt) {
  const input = steer(a, brain, dt);
  if (a.windOff && input.x != null) input.x -= a.windOff * (0.4 + brain.skill * 0.6);
  return input;
}

function steer(a, brain, dt) {
  const p = a.player;
  const input = { x: brain.goal.x, y: brain.goal.y };
  if (a.power) input.fire = brain.random() < dt * 0.8; // uses a power-up soon after picking it up
  // (Classic has no specials: every button is the bomb there)
  if (!a.classic && (a.specialCd <= 0 || a.meter >= R.BEAT.max) && (a.boss || a.enemies.length > 7 || a.hearts <= 1)) input.special = brain.random() < dt * 2;
  // ⚡ the timing game: strike as a beat ring closes (a good robot close to the beat, a poor one all over the place,
  // and now and then it is not paying attention), and parry a pink bullet now and then
  if (!a.classic && a.beats) {
    const r = a.beats[0];
    if (r) {
      if (brain.beatId !== r.id) {
        brain.beatId = r.id;
        const sd = 0.07 + (1 - brain.skill) * 0.16; // (about an average player's timing: a PERFECT a third of the time)
        brain.beatOff = (brain.random() + brain.random() + brain.random() - 1.5) * sd * 2;
        brain.beatSkip = brain.random() < 0.3 - brain.skill * 0.15;
      }
      if (!brain.beatSkip && a.t >= r.at + brain.beatOff) input.strike = true;
    }
    for (const f of a.foes) {
      if (!f.pink || f.life <= 0) continue;
      if (Math.hypot(f.x - p.x, f.y - p.y) - (R.PLAYER.r + f.r) > R.BEAT.parry * 0.7) continue;
      if (!brain.pinks) brain.pinks = new WeakMap();
      if (!brain.pinks.has(f)) brain.pinks.set(f, brain.random() < 0.15 + brain.skill * 0.3);
      if (brain.pinks.get(f)) input.strike = true;
    }
  }
  // a smart bomb when it gets thick around it (sooner on its last heart)
  if (a.bombs > 0 && (a.phase === 'wave' || a.phase === 'boss')) {
    let near = 0;
    for (const f of a.foes) if (Math.hypot(f.x - p.x, f.y - p.y) < 110) near++;
    if (near >= 5 + Math.round((1 - brain.skill) * 4) || (a.hearts <= 1 && near >= 3)) input.bomb = brain.random() < 0.5;
  }
  brain.think -= dt;
  if (brain.think > 0) return input;
  brain.think = 0.28 - brain.skill * 0.2 + brain.random() * 0.05;

  // the break: pick cards, and shop
  if (a.phase === 'break' || a.phase === 'cleared') {
    if (a.cards) {
      const rect = a.cardRects()[0];
      brain.goal = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
      return input;
    }
    const want = a.shopRects().find((r) => a.coins >= a.priceOf(r.item) && ['heal', 'shield'].includes(r.item.id) && (r.item.id !== 'heal' || a.hearts < a.maxHearts));
    const attack = a.shopRects().find((r) => a.coins >= a.priceOf(r.item) + 6 && R.POWERS[r.item.id]?.attack);
    const pick = want || attack;
    if (pick && a.phase === 'break') brain.goal = { x: pick.x + pick.w / 2, y: pick.y + pick.h / 2 };
    else brain.goal = { x: a.F.w / 2 + Math.sin(a.t) * 120, y: a.F.h * 0.7 };
    return input;
  }

  // mid-fight shopping: a quick dash for a heal when it is quiet near the bottom
  if (a.hearts <= 1 && a.dockBan <= 0) {
    const heal = a.shopRects().find((r) => r.item.id === 'heal' && a.coins >= a.priceOf(r.item));
    if (heal && !a.foes.some((f) => f.y > a.F.h - 200)) {
      brain.goal = { x: heal.x + heal.w / 2, y: a.F.h + 60 };
      return { ...input, x: brain.goal.x, y: brain.goal.y };
    }
  }

  // what to shoot: the boss, else the lowest enemy
  // (Classic's one gun only shoots up, so an aubergine coming for the robot gets lined up and shot first)
  let aim = a.boss;
  if (a.classic) for (const e of a.enemies) if (e.kind === 'aub' && e.y < p.y && Math.hypot(e.x - p.x, e.y - p.y) < 280) aim = e;
  if (!aim) for (const e of a.enemies) if (e.kind !== 'bomb' && (!aim || e.y > aim.y)) aim = e;
  const prefX = aim ? aim.x : a.F.w / 2;
  // (unstoppable, it charges right into whatever it is shooting at)
  const prefY = a.unstoppable() && aim ? Math.max(80, aim.y) : a.F.h * (0.72 + 0.08 * brain.skill);
  const ahead = 0.2 + brain.skill * 0.4;
  let best = null;
  let bestCost = Infinity;
  for (let ring = 0; ring <= 3; ring++) {
    const n = ring ? 10 : 1;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const x = Math.min(a.F.w - 20, Math.max(20, p.x + Math.cos(ang) * ring * 45));
      const y = Math.min(a.F.h - 20, Math.max(80, p.y + Math.sin(ang) * ring * 45));
      let cost = danger(a, x, y, ahead) * (0.6 + brain.skill);
      cost += Math.abs(x - prefX) * 0.35 + Math.abs(y - prefY) * 0.25 + ring * 4;
      for (const k of a.pickups) {
        const d = Math.hypot(k.x - x, k.y - y);
        // (hands, gifts, chests and hearts are worth a detour; a shrine only with the coins for it; a 🆙 most of all)
        const pull = k.kind === 'up' ? 0.9 : k.kind === 'chest' ? 0.8 : k.kind === 'hand' || k.kind === 'box' || k.kind === 'heart' ? 0.5 : k.kind === 'shrine' ? (a.coins >= k.cost ? 0.6 : 0) : 0.15;
        if (d < 160) cost -= (160 - d) * pull;
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = { x, y };
      }
    }
  }
  const wobble = (1 - brain.skill) * 40;
  brain.goal = { x: best.x + (brain.random() - 0.5) * wobble, y: best.y + (brain.random() - 0.5) * wobble };
  return { ...input, x: brain.goal.x, y: brain.goal.y };
}

// a robot's upgrade taste: weapons it has first, then new weapons, then passives
function botPick(a) {
  if (!a.cards) return;
  // relics are always good; a deal is a gamble only some robots take
  const deal = Math.random() < 0.3;
  const rank = { legendary: 3, rare: 2, common: 1 };
  const score = (c) => (c.kind === 'relic' ? 10 + (rank[c.rarity] || 0) : c.kind === 'pact' ? (deal ? 12 : 0) : c.kind === 'evolve' ? 9 : c.kind === 'weapon' ? (a.weapons[c.id] ? 3 : 2) : c.kind === 'star' ? 2.5 : c.id === 'heart' && a.hearts < 2 ? 4 : 1) + Math.random();
  const best = [...a.cards].sort((x, y) => score(y) - score(x))[0];
  a.take(best);
}

module.exports = { newBrain, botInput, botPick, danger, AREA };
