// Star Critters: how a robot trainer shops. It settles on a favourite element, buys pairs and its favourites,
// keeps some gold for interest (the better ones do), levels up on a schedule, and lines up tough critters in front
// and shooters behind.
const D = require('./data');

function newBrain(skill, random = Math.random) {
  return { skill, random, fav: null, delay: 800 + random() * 4000 };
}

function pickTrainer(p, random) {
  return p.trainerOffer[Math.floor(random() * p.trainerOffer.length)];
}

const value = (u, fav) => {
  const c = D.BY_ID[u.id];
  return u.star * 4 + c.tier * 1.2 + (c.type === fav ? 1.5 : 0) + (u.buff || 1) - 1;
};

function owned(p) {
  return [...p.board, ...p.bench.filter(Boolean)];
}

function shopTurn(g, p) {
  const b = p.brain;
  const skill = b.skill;
  const round = g.round;
  // a favourite element, from what the team already leans towards
  if (!b.fav || round % 5 === 0) {
    const count = {};
    for (const u of owned(p)) count[D.BY_ID[u.id].type] = (count[D.BY_ID[u.id].type] || 0) + u.star;
    const best = Object.entries(count).sort((x, y) => y[1] - x[1])[0];
    b.fav = best ? best[0] : D.TYPE_IDS[Math.floor(b.random() * D.TYPE_IDS.length)];
  }
  const act = (a) => {
    try {
      g.act(p.id, a);
      return true;
    } catch {
      return false;
    }
  };

  // a treat: a charm for the favourite, else something solid
  if (p.treatOffer) {
    const order = [`charm_${b.fav}`, 'hearty', 'spice', 'bag', 'coat', 'zoom', 'bowl', 'slot', 'battery', 'clover', 'twins', 'piggy', 'bandage'];
    const pick = order.find((t) => p.treatOffer.includes(t)) || p.treatOffer[0];
    act({ type: 'treat', id: pick });
  }
  // the trainer's power
  const tr = D.TRAINERS[p.trainer];
  if (tr && !tr.passive && p.gold >= tr.cost + 2) act({ type: 'power' });

  // level up on a schedule (the better robots stay a bit leaner)
  const want = Math.min(D.MAX_LEVEL, 2 + Math.floor(round / (2.1 + skill * 0.5)));
  let guard = 0;
  while (p.level < want && p.gold >= D.COST.xp + (round > 6 ? 6 * skill : 0) && guard++ < 10) act({ type: 'xp' });

  // buying: pairs first, then the favourite element, then whatever fills the field
  const keep = round > 4 ? Math.round(10 * skill + (round > 10 ? 10 * skill : 0)) : 0;
  const shopOnce = () => {
    const have = owned(p);
    const scored = p.shop
      .map((id, slot) => {
        if (!id) return null;
        const c = D.BY_ID[id];
        const copies = have.filter((u) => u.id === id && u.star < 3).length;
        let s = copies * 3 + (c.type === b.fav ? 2 : 0) + c.tier * 0.4;
        if (have.length < g.boardCap(p)) s += 2;
        return { slot, s, cost: c.tier };
      })
      .filter(Boolean)
      .sort((x, y) => y.s - x.s);
    let bought = false;
    for (const o of scored) {
      if (o.s < 2.2 - skill * 0.4) continue;
      if (p.gold - o.cost < keep && o.s < 5) continue;
      if (act({ type: 'buy', slot: o.slot })) bought = true;
    }
    return bought;
  };
  shopOnce();
  // rolling for upgrades: when rich, or when in danger
  let rolls = 0;
  const rollTo = p.hp < 25 ? 4 : 50 - 10 * skill;
  while (p.gold >= rollTo && p.gold >= D.COST.reroll + 1 && rolls++ < 8) {
    if (!act({ type: 'reroll' })) break;
    shopOnce();
  }
  // a full bench: sell what does not pair up
  if (!p.bench.includes(null)) {
    const have = owned(p);
    const loose = p.bench
      .map((u, i) => ({ u, i }))
      .filter(({ u }) => u && have.filter((x) => x.id === u.id).length === 1)
      .sort((x, y) => value(x.u, b.fav) - value(y.u, b.fav));
    for (const { i } of loose.slice(0, 2)) act({ type: 'sell', from: { bench: i } });
  }
  arrange(g, p);
  // items go on the best critters on the field
  let tries = 0;
  while (p.items.length && tries++ < 12) {
    const best = [...p.board].filter((u) => (u.items || []).length < D.MAX_ITEMS).sort((x, y) => value(y, b.fav) - value(x, b.fav))[0];
    if (!best) break;
    if (!act({ type: 'equip', item: 0, to: { c: best.c, r: best.r } })) break;
  }
}

// the best critters go on the field: the tough ones in front, shooters and mystics at the back
function arrange(g, p) {
  const all = owned(p).sort((x, y) => value(y, p.brain.fav) - value(x, p.brain.fav));
  const cap = g.boardCap(p);
  const team = all.slice(0, cap);
  const rest = all.slice(cap);
  const front = team.filter((u) => D.BASE[D.BY_ID[u.id].role].range === 1);
  const back = team.filter((u) => D.BASE[D.BY_ID[u.id].role].range > 1);
  const cols = [3, 2, 4, 1, 5, 0, 6];
  const spots = [];
  const place = (list, rows) => {
    let k = 0;
    for (const r of rows) for (const c of cols) {
      if (k >= list.length) return;
      if (spots.some((s) => s.c === c && s.r === r)) continue;
      spots.push({ u: list[k++], c, r });
    }
  };
  place(front, [0, 1]);
  place(back, [3, 2]);
  p.board = spots.map(({ u, c, r }) => Object.assign(u, { c, r }));
  const bench = Array(D.BENCH_SIZE).fill(null);
  rest.slice(0, D.BENCH_SIZE).forEach((u, i) => {
    delete u.c;
    delete u.r;
    bench[i] = u;
  });
  p.bench = bench;
  // anything that did not fit anywhere is sold
  for (const u of rest.slice(D.BENCH_SIZE)) {
    const copies = Math.pow(3, u.star - 1);
    g.pool[u.id] += copies;
    p.gold += D.BY_ID[u.id].tier * copies - (u.star > 1 ? 1 : 0);
  }
}

module.exports = { newBrain, pickTrainer, shopTurn, arrange };
