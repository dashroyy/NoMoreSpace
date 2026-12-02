// The Emojii Game 2. The rules and the arena, shared: the browser runs your own arena with it, and the server
// runs the robots' arenas with the very same code. (A plain script, so both a <script> tag and Node's require load it.)
//
// Each player has their own arena (a tall playfield with a shop strip underneath). Your 😀 follows the pointer and its
// weapons fire by themselves, like an old vertical shooter with a dash of Vampire Survivors: enemies pour in from the
// top, kills drop XP gems and coins, levels turn into upgrade picks between rounds, and every round ends with a boss.
// Kill streaks, power-ups and the shop send nasty surprises into other players' arenas (the server delivers them).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EmojiRules = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Sizes (arena units)
  // ---------------------------------------------------------------------------
  const FIELD = { w: 640, h: 860 }; // where the fighting happens
  const DOCK_H = 120; // the shop strip under the field
  const AREA = { w: FIELD.w, h: FIELD.h + DOCK_H };
  const PLAYER = { r: 14, size: 58, hearts: 4, maxHearts: 8 };
  const DOCK_LIMIT = 5; // seconds you can stay docked before being pushed back out
  const BUY_HOLD = 0.2; // seconds to hover over a shop item to buy it (quick, so it works mid-fight)
  const CARD_HOLD = 0.45; // seconds to hover over an upgrade card to take it (in the break)
  const QUICK_HOLD = 0.3; // ...or over a quick-pick card mid-fight
  const CHAIN_WINDOW = 1.6; // kills this close together make a streak

  // ---------------------------------------------------------------------------
  // The cast
  // ---------------------------------------------------------------------------
  const ENEMIES = {
    poo: { icon: '💩', desc: "Wanders around the field. Bump into it and it hurts", hp: 3, r: 21, size: 50, pts: 10, xp: 1 },
    germ: { icon: '🦠', desc: "Tiny and fast, falls in wiggly lines", hp: 1, r: 15, size: 36, pts: 5, xp: 1 },
    ghost: { icon: '👻', desc: "Slowly floats after you, through everything", hp: 4, r: 19, size: 46, pts: 15, xp: 2 },
    invader: { icon: '👾', desc: "Marches in rows and drops shots", hp: 3, r: 19, size: 44, pts: 20, xp: 2 },
    ufo: { icon: '🛸', desc: "Flies across and aims shots at you", hp: 10, r: 27, size: 62, pts: 60, xp: 5 },
    aub: { icon: '🍆', desc: 'Tough, and chases you around', hp: 14, r: 25, size: 66, pts: 80, xp: 5 },
    bomb: { icon: '💣', desc: "Ticks, then explodes and leaves fire. Shoot it to defuse it", hp: 2, r: 26, size: 62, pts: 25, xp: 2 },
    bee: { icon: '🐝', desc: "Hovers, shows a red line, then dives along it", hp: 2, r: 16, size: 40, pts: 15, xp: 2 },
  };
  const ENEMY_KINDS = Object.keys(ENEMIES);

  const BOSSES = {
    // `rage`: the extra attacks a boss adds once it is down to half its health (ENRAGED!)
    meownicide: { icon: '😼', desc: "Throws yarn, pounces with paws, sends poos. Fish rings when enraged", hat: '👑', name: 'MEOWNICIDE', hp: 70, r: 58, size: 150, move: 'sway', attacks: [['spread', 1.5, { n: 5, spd: 230, icon: '🧶' }], ['aimed', 3.2, { n: 4, spd: 330, icon: '🐾' }], ['summon', 6, { kind: 'poo', n: 2 }]], rage: [['ring', 3.6, { n: 9, spd: 170, icon: '🐟' }]] },
    megabomb: { icon: '💣', desc: "Hops about firing rings and dropping bombs", name: 'Mega Bomb', hp: 115, r: 56, size: 140, move: 'hop', attacks: [['ring', 2.1, { n: 14, spd: 190 }], ['bombs', 4.2, { n: 2 }]], rage: [['spread', 2.8, { n: 5, spd: 240 }]] },
    clown: { icon: '🤡', desc: "Pies at you, balloon rings, and bees when enraged", name: 'Bonkers', hp: 190, r: 56, size: 140, move: 'sway', attacks: [['aimed', 1.1, { n: 3, spd: 320, icon: '🥧' }], ['ring', 3.2, { n: 10, spd: 170, icon: '🎈' }]], rage: [['summon', 5.5, { kind: 'bee', n: 3 }]] },
    mothership: { icon: '🛸', desc: "Sprays shots and beams down invaders", name: 'The Mothership', hp: 280, r: 64, size: 160, move: 'sway', attacks: [['spread', 1.15, { n: 7, spd: 250 }], ['summon', 3.6, { kind: 'invader', n: 3 }]], rage: [['ring', 2.8, { n: 12, spd: 190 }]] },
    octo: { icon: '🐙', desc: "Spins spirals of ink, then germ swarms", name: 'Octo-Doom', hp: 370, r: 60, size: 150, move: 'hop', attacks: [['spiral', 0.11, { arms: 4, spd: 210 }], ['aimed', 2, { n: 5, spd: 290 }]], rage: [['summon', 5, { kind: 'germ', n: 5 }]] },
    // the final boss: a giant aubergine, sweating buckets. It rains 💦 on you and spits out sweaty little aubergines.
    aubergine: { icon: '🍆', desc: "Dashes, rains sweat, spits sweaty mini aubergines. Beat it to ascend", name: 'THE SWEATY AUBERGINE', hp: 540, r: 60, size: 180, move: 'dash', final: true, sweat: true, attacks: [['rain', 1.9, { n: 6, spd: 330, icon: '💦', r: 11 }], ['ring', 2.7, { n: 14, spd: 200, icon: '💦', r: 11 }], ['summon', 8, { kind: 'aub', n: 1, life: 9 }]], rage: [['spiral', 0.24, { arms: 3, spd: 220, icon: '💦', r: 10 }]] },
  };

  // Six rounds; each ends with its boss. `spawns`: kind -> [seconds between, how many at most at once, group size]
  const ROUNDS = [
    { name: 'Warm-up', boss: 'meownicide', wave: 32, spawns: { poo: [2.4, 5, 1], germ: [1.5, 99, 2] } },
    { name: 'Stinky Skies', boss: 'megabomb', wave: 34, spawns: { poo: [2, 6, 1], germ: [1.15, 99, 3], ghost: [4.5, 3, 1], bomb: [6.5, 2, 1] } },
    { name: 'Invasion', boss: 'clown', wave: 36, spawns: { poo: [1.8, 6, 1], germ: [0.95, 99, 3], invader: [5.5, 10, 5], ghost: [3.2, 5, 1], bomb: [5, 2, 1], bee: [8, 2, 1] } },
    { name: 'Aubergine Mode', boss: 'mothership', wave: 38, spawns: { poo: [1.6, 7, 1], germ: [0.85, 99, 4], invader: [4.6, 12, 6], ufo: [9, 1, 1], ghost: [2.7, 6, 1], aub: [14, 1, 1], bomb: [4.5, 3, 1], bee: [6, 4, 2] } },
    { name: 'Maximum Chaos', boss: 'octo', wave: 38, spawns: { poo: [1.4, 8, 1], germ: [0.7, 99, 4], invader: [4, 14, 6], ufo: [7, 2, 1], ghost: [2.2, 8, 1], aub: [11, 2, 1], bomb: [3.8, 3, 1], bee: [5, 5, 3] } },
    { name: 'The Final Aubergine', boss: 'aubergine', wave: 28, spawns: { poo: [1.5, 8, 1], germ: [0.7, 99, 4], ghost: [2.2, 8, 1], invader: [4.5, 12, 6], bomb: [3.6, 4, 1], bee: [5, 4, 2] } },
  ];

  // Weapons fire by themselves; you collect them and level them up (5 levels each, 4 weapons at most)
  const WEAPONS = {
    beam: { icon: '✨', name: 'Smile Beam', max: 5, text: ['A beam of pure joy', 'Two beams', 'Faster beams', 'Three beams', 'Beams pierce'] },
    spread: { icon: '🌟', name: 'Star Spread', max: 5, text: ['A fan of 3 stars', 'Faster fans', 'A fan of 5', 'Faster again', 'A fan of 7'] },
    orbit: { icon: '🪐', name: 'Orbiters', max: 5, text: ['2 planets circle you', '3 planets', '4 planets, wider', '5 planets', '6 planets, faster'] },
    zap: { icon: '⚡', name: 'Zapper', max: 5, text: ['Lightning jumps 2 enemies', '3 jumps', '4 jumps, faster', '5 jumps', '6 jumps, harder'] },
    garlic: { icon: '🧄', name: 'Garlic', max: 5, text: ['A stinky aura hurts', 'Bigger aura', 'Stronger aura', 'Bigger again', 'Huge and strong'] },
    hearts: { icon: '💘', name: 'Love Missiles', max: 5, text: ['A homing heart', 'Faster hearts', 'Two hearts', 'Faster again', 'Three hearts'] },
  };
  const WEAPON_IDS = Object.keys(WEAPONS);

  // Evolutions (like Vampire Survivors): a weapon at level 5 plus its partner upgrade turns into something much bigger.
  const EVOLUTIONS = {
    beam: { with: 'might', icon: '😁', name: 'Mega Grin', text: 'Five huge piercing smile lasers' },
    spread: { with: 'rapid', icon: '💫', name: 'Supernova', text: 'Nine piercing stars, fast' },
    orbit: { with: 'magnet', icon: '🌌', name: 'Galaxy', text: 'Eight big planets, double damage' },
    zap: { with: 'luck', icon: '🌩️', name: 'Thunder God', text: 'Lightning everywhere, all the time' },
    garlic: { with: 'armor', icon: '🤢', name: 'Stink Cloud', text: 'A huge aura that shoves enemies back' },
    hearts: { with: 'heart', icon: '💞', name: 'Cupid Storm', text: 'Five big homing hearts' },
  };
  const MAX_WEAPONS = 4;

  const PASSIVES = {
    might: { icon: '💪', name: 'Might', max: 5, text: '+20% damage' },
    rapid: { icon: '⏩', name: 'Rapid Fire', max: 5, text: '+12% fire rate' },
    magnet: { icon: '🧲', name: 'Magnet', max: 5, text: 'Pull gems from further' },
    heart: { icon: '❤️', name: 'Big Heart', max: 3, text: '+1 heart, and heal' },
    greed: { icon: '🪙', name: 'Greed', max: 5, text: '+25% coins' },
    armor: { icon: '🛡️', name: 'Bubble', max: 3, text: 'A free shield every round' },
    luck: { icon: '🍀', name: 'Luck', max: 5, text: 'More power-ups and drops' },
    streak: { icon: '🔥', name: 'Hot Streak', max: 3, text: 'Streaks last longer' },
  };
  const PASSIVE_IDS = Object.keys(PASSIVES);
  const MAX_PASSIVES = 4;

  // Heroes: who you play. Each starts with its own weapon, has its own hearts, and has a special ability
  // (right-click, or E) that recharges.
  const HEROES = {
    classic: { icon: '😀', name: 'Smiley', weapon: 'beam', hearts: 4, special: { icon: '👋', name: 'High Five Frenzy', cd: 20, text: 'Hands rain down: high-five them all' } },
    wizard: { icon: '🧙', name: 'Wizard', weapon: 'zap', hearts: 3, might: 0.15, special: { icon: '☄️', name: 'Meteor Storm', cd: 18, text: 'Meteors hit everything on screen' } },
    knight: { icon: '🤺', name: 'Knight', weapon: 'orbit', also: 'beam', hearts: 5, special: { icon: '🛡️', name: 'Bulwark', cd: 16, text: '3 seconds untouchable, and a shockwave' } },
    archer: { icon: '🧝', name: 'Archer', weapon: 'spread', hearts: 4, rate: 0.15, special: { icon: '🏹', name: 'Arrow Volley', cd: 14, text: 'A storm of piercing arrows' } },
    ninja: { icon: '🥷', name: 'Ninja', weapon: 'beam', hearts: 4, special: { icon: '💨', name: 'Shadow Step', cd: 8, text: 'Blink to the pointer, wiping bullets around you' } },
    angel: { icon: '😇', name: 'Angel', weapon: 'hearts', hearts: 4, special: { icon: '✨', name: 'Blessing', cd: 28, text: 'Heal a heart and gain a shield' } },
    vampire: { icon: '🧛', name: 'Vampire', weapon: 'beam', hearts: 4, lifesteal: 45, special: { icon: '🦇', name: 'Bat Swarm', cd: 15, text: 'Ten bats hunt down enemies' } },
    super: { icon: '🦸', name: 'Super', weapon: 'garlic', also: 'beam', hearts: 4, special: { icon: '💥', name: 'Super Punch', cd: 12, text: 'Punch a hole straight up the screen' } },
  };
  const HERO_IDS = Object.keys(HEROES);

  // Mutators: one twist for the whole match, the same for everybody (picked at random unless the host chooses)
  const MUTATORS = {
    gold: { icon: '💰', name: 'Gold Rush', text: 'Double coins' },
    gifts: { icon: '🎁', name: 'Gift Party', text: 'Power-ups everywhere' },
    glass: { icon: '🩸', name: 'Glass Cannon', text: 'One heart less, +50% damage' },
    poo: { icon: '💩', name: 'Poo Party', text: 'Extra poos, double poo points' },
    giants: { icon: '🐘', name: 'Big Bosses', text: 'Tougher bosses, double boss points' },
    turbo: { icon: '⏩', name: 'Turbo', text: 'Faster shots, faster bullets' },
  };
  const MUTATOR_IDS = Object.keys(MUTATORS);

  // Power-ups (🎁): one held at a time, used with a click or Space. Attacks land in someone else's arena.
  const POWERS = {
    poos: { icon: '💩', desc: "Sends 3 poos into your target's arena", name: 'Poo Squad', attack: true, n: 3 },
    bombs: { icon: '💣', desc: "Drops 2 bombs into your target's arena", name: 'Bomb Rain', attack: true, n: 2 },
    aub: { icon: '🍆', desc: 'Sends a chasing aubergine at your target', name: 'Aubergine', attack: true, n: 1 },
    swarm: { icon: '🦠', desc: "Sends a rain of 6 germs at your target", name: 'Germ Swarm', attack: true, n: 6 },
    fog: { icon: '☁️', desc: "Your target can only see near themselves for 8 s", name: 'Fog', attack: true, dur: 8 },
    mirror: { icon: '🔄', desc: "Your target's left and right swap for 6 s", name: 'Mirror', attack: true, dur: 6 },
    slow: { icon: '🐢', desc: "Your target moves slowly for 7 s", name: 'Sticky', attack: true, dur: 7 },
    nuke: { icon: '☢️', desc: "Blasts every enemy and bullet on your screen", name: 'Nuke', attack: false },
    shield: { icon: '🛡️', desc: "Blocks the next hit (and keeps your multiplier)", name: 'Shield', attack: false },
    heal: { icon: '❤️', desc: "Gives back one heart", name: 'Heal', attack: false },
    overdrive: { icon: '🚀', desc: "Shoot 60% faster for 10 s", name: 'Overdrive', attack: false, dur: 10 },
    magnet: { icon: '🧲', desc: 'Pulls in every gem and coin for 15 s', name: 'Super Magnet', attack: false, dur: 15 },
  };
  const POWER_IDS = Object.keys(POWERS);
  const ATTACK_IDS = POWER_IDS.filter((k) => POWERS[k].attack);

  // The shop strip: three things for you, three to throw at somebody else (the ones on sale change every round)
  const SHOP_SELF = { shield: 5, heal: 6, overdrive: 6, magnet: 4, nuke: 10 };
  const SHOP_ATTACK = { poos: 4, swarm: 5, bombs: 6, slow: 7, fog: 7, aub: 9, mirror: 9 };

  // What a streak sends at your target, all by itself (like clearing lines in a falling-block battle)
  const STREAK_ATTACKS = [
    [15, 'poos', 2],
    [30, 'bombs', 1],
    [50, 'aub', 1],
  ];

  // The no-hit multiplier: every point is worth more the longer you go without losing a heart (seconds of fighting
  // without a hit -> multiplier). A hit drops it back to ×1; a shield that takes the hit for you saves it.
  const NO_HIT = [
    [0, 1],
    [10, 1.5],
    [22, 2],
    [36, 3],
    [52, 4],
    [70, 5],
  ];
  const SCORE = { hand: 50, boss: 500, survive: 100, ko: 300, ascend: 2000 };

  // is `k` really one of this table's own entries? (not something every object has, like "constructor" or "__proto__")
  const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const xpFor = (level) => 4 + level * 4 + Math.max(0, level - 4) ** 2 * 2; // XP needed to go from this level to the next (cheap at first)

  // The shop items on sale in a round (the same for everybody in that round)
  function shopFor(round) {
    const self = Object.keys(SHOP_SELF);
    const att = Object.keys(SHOP_ATTACK);
    const pick = (list, k) => [list[(round * 2) % list.length], list[(round * 2 + 1) % list.length], list[(round * 2 + 3) % list.length]].slice(0, k);
    const items = [...new Set(pick(self, 3))].concat([...new Set(pick(att, 3))]);
    return items.map((id) => ({ id, price: Math.round((SHOP_SELF[id] ?? SHOP_ATTACK[id]) * (1 + round * 0.12)) }));
  }

  // ---------------------------------------------------------------------------
  // The arena
  // ---------------------------------------------------------------------------
  class Arena {
    constructor({ random = Math.random, name = '', hero = 'classic', mutator = null } = {}) {
      this.random = random;
      this.mutator = own(MUTATORS, mutator) ? mutator : null;
      this.name = name;
      this.hero = own(HEROES, hero) ? hero : 'classic';
      this.events = []; // for whoever runs the arena: sounds, effects, attacks to send, a KO...
      this.nextId = 1;
      this.reset();
    }

    reset() {
      this.phase = 'idle'; // idle | wave | boss | cleared | break | dead | ascended
      this.round = 0;
      this.t = 0;
      this.phaseT = 0;
      this.player = { x: FIELD.w / 2, y: FIELD.h * 0.8, tx: FIELD.w / 2, ty: FIELD.h * 0.8, squash: 0, inv: 0, tilt: 0 };
      const hero = HEROES[this.hero];
      this.hearts = this.mutator === 'glass' ? Math.max(1, hero.hearts - 1) : hero.hearts;
      this.maxHearts = this.hearts;
      this.specialCd = 4;
      this.specialFx = 0; // seconds left of the special's own effect (the Knight's bulwark, the Archer's volley)
      this.shield = 0;
      this.coins = 0;
      this.score = 0;
      this.xp = 0;
      this.level = 1;
      this.picks = 0; // upgrade picks waiting for the break
      this.cards = null; // the three upgrade cards on offer
      this.cardHold = null;
      this.evolved = {}; // weapon id -> true once it has evolved
      this.weapons = { [hero.weapon]: 1 };
      if (hero.also) this.weapons[hero.also] = 1;
      this.passives = {};
      this.power = null; // the power-up being held
      this.effects = {}; // name -> seconds left (fog, mirror, slow, overdrive, magnet)
      this.chain = 0;
      this.chainT = 0;
      this.bestChain = 0;
      this.clean = 0; // seconds of fighting since you last lost a heart (the no-hit multiplier)
      this.bestMult = 1;
      this.streakSent = 0;
      this.kills = 0;
      this.bosses = 0;
      this.survived = 0;
      this.enemies = [];
      this.shots = []; // the player's bullets
      this.foes = []; // enemy bullets
      this.pickups = [];
      this.incoming = []; // sabotage on its way in: { kind, n, at, from }
      this.boss = null;
      this.spawnT = {};
      this.cool = {}; // weapon cooldowns
      this.orbitA = 0;
      this.garlicT = 0;
      this.zaps = []; // lightning to draw: { pts, life }
      this.handT = 3;
      this.boxT = 16;
      this.docked = false;
      this.dockT = 0;
      this.dockBan = 0;
      this.shop = shopFor(0);
      this.shopHold = null;
      this.alive = true;
    }

    emit(e) {
      this.events.push(e);
    }

    drain() {
      const out = this.events;
      this.events = [];
      return out;
    }

    rand(a = 0, b = 1) {
      return a + this.random() * (b - a);
    }

    // ---- the rhythm of a match (the server tells everybody when) ----

    startRound(i) {
      if (!this.alive) return;
      this.round = i;
      this.phase = 'wave';
      this.phaseT = 0;
      this.cards = null;
      this.cardHold = null;
      this.spawnT = {};
      this.shop = shopFor(i);
      this.handT = 2;
      if (this.passives.armor) this.shield = Math.max(this.shield, this.passives.armor);
      this.emit({ type: 'sfx', name: 'level' });
    }

    startBoss() {
      if (!this.alive) return;
      const def = BOSSES[ROUNDS[this.round].boss];
      this.phase = 'boss';
      this.phaseT = 0;
      // the small fry flee; the boss swoops in from the top
      for (const e of this.enemies) if (e.kind !== 'bomb') this.burst(e, 6);
      this.enemies = this.enemies.filter((e) => e.kind === 'bomb');
      this.boss = {
        id: ROUNDS[this.round].boss, def, x: FIELD.w / 2, y: -def.size, tx: FIELD.w / 2, ty: 170, hp: def.hp * (this.mutator === 'giants' ? 1.5 : 1), maxHp: def.hp * (this.mutator === 'giants' ? 1.5 : 1),
        r: def.r, t: 0, cd: def.attacks.map(([, every]) => every * 0.6), rcd: (def.rage || []).map(([, every]) => every * 0.5), flash: 0, enraged: false, spin: 0, dash: null, entering: true,
      };
      this.emit({ type: 'boss', boss: this.boss.id });
      this.emit({ type: 'sfx', name: 'warning' });
    }

    // The break between rounds: everything clears away, and the upgrade cards come out.
    startBreak() {
      if (!this.alive) return;
      if (this.phase === 'wave' || this.phase === 'boss' || this.phase === 'cleared') {
        this.survived += 1;
        this.addScore(SCORE.survive * (this.round + 1));
        this.picks += 1; // a pick for surviving the round
      }
      if (this.boss) this.boss = null;
      for (const e of this.enemies) this.burst(e, 5);
      this.enemies = [];
      this.foes = [];
      this.incoming = [];
      this.phase = 'break';
      this.phaseT = 0;
      this.effects = {};
      if (this.passives.heart) this.hearts = Math.min(this.maxHearts, this.hearts + 1); // a breather
      this.dealCards();
    }

    finish() {
      if (this.phase === 'dead') return;
      if (this.phase !== 'ascended') this.phase = 'idle';
    }

    // ---- upgrades ----

    cardOptions() {
      const opts = [];
      const nWeapons = Object.keys(this.weapons).length;
      for (const id of WEAPON_IDS) {
        const lv = this.weapons[id] || 0;
        if (lv >= WEAPONS[id].max) continue;
        if (!lv && nWeapons >= MAX_WEAPONS) continue;
        opts.push({ kind: 'weapon', id, level: lv + 1, w: (lv ? 3 : 2) * (this.round <= 2 ? 1.6 : 1) });
      }
      const nPass = Object.keys(this.passives).length;
      for (const id of PASSIVE_IDS) {
        const lv = this.passives[id] || 0;
        if (lv >= PASSIVES[id].max) continue;
        if (!lv && nPass >= MAX_PASSIVES) continue;
        opts.push({ kind: 'passive', id, level: lv + 1, w: id === 'heart' && this.hearts < 2 ? 4 : 1.5 });
      }
      for (const id of Object.keys(EVOLUTIONS)) if (this.canEvolve(id)) opts.push({ kind: 'evolve', id, level: 0, w: 40 });
      if (!opts.length) opts.push({ kind: 'coins', id: 'coins', level: 0, w: 1 }, { kind: 'heal', id: 'heal', level: 0, w: 1 });
      return opts;
    }

    canEvolve(id) {
      const ev = EVOLUTIONS[id];
      return !!ev && !this.evolved[id] && (this.weapons[id] || 0) >= WEAPONS[id].max && (this.passives[ev.with] || 0) >= 1;
    }

    dealCards() {
      if (this.picks <= 0) {
        this.cards = null;
        return;
      }
      const opts = this.cardOptions();
      const cards = [];
      while (cards.length < 3 && opts.length) {
        const total = opts.reduce((s, o) => s + o.w, 0);
        let r = this.random() * total;
        const i = opts.findIndex((o) => (r -= o.w) <= 0);
        cards.push(opts.splice(i < 0 ? 0 : i, 1)[0]);
      }
      this.cards = cards;
      this.cardHold = null;
    }

    cardRects() {
      if (!this.cards) return [];
      if (this.phase !== 'break') {
        // quick picks mid-fight: a strip of small cards across the top (fly up into one)
        const w = 150;
        const gap = 16;
        const x0 = (FIELD.w - (w * this.cards.length + gap * (this.cards.length - 1))) / 2;
        // (in a boss fight they sit low, above the shop, so they never hide the boss)
        const y = this.boss ? FIELD.h - 124 : 86;
        return this.cards.map((c, i) => ({ x: x0 + i * (w + gap), y, w, h: 104, card: c, quick: true }));
      }
      const w = 180;
      const gap = 20;
      const x0 = (FIELD.w - (w * this.cards.length + gap * (this.cards.length - 1))) / 2;
      return this.cards.map((c, i) => ({ x: x0 + i * (w + gap), y: 300, w, h: 250, card: c }));
    }

    take(card) {
      if (!card) return;
      if (card.kind === 'weapon') this.weapons[card.id] = (this.weapons[card.id] || 0) + 1;
      else if (card.kind === 'evolve') {
        this.evolved[card.id] = true;
        this.emit({ type: 'evolved', id: card.id });
      }
      else if (card.kind === 'passive') {
        this.passives[card.id] = (this.passives[card.id] || 0) + 1;
        if (card.id === 'heart') {
          this.maxHearts = Math.min(PLAYER.maxHearts, this.maxHearts + 1);
          this.hearts = Math.min(this.maxHearts, this.hearts + 1);
        }
        if (card.id === 'armor') this.shield = Math.max(this.shield, 1);
      } else if (card.kind === 'coins') this.coins += 10;
      else if (card.kind === 'heal') this.hearts = this.maxHearts;
      this.picks = Math.max(0, this.picks - 1);
      this.emit({ type: 'picked', card });
      this.emit({ type: 'sfx', name: 'pick' });
      this.dealCards();
    }

    // Nobody picked in time: take a card at random.
    autoPick() {
      let n = 0;
      while (this.picks > 0 && this.cards && n++ < 8) this.take(this.cards[Math.floor(this.random() * this.cards.length)]);
    }

    // ---- scoring and resources ----

    // points from playing are multiplied by the no-hit multiplier (`raw` for bonuses that come from outside)
    addScore(n, raw = false) {
      this.score += Math.round(raw ? n : n * this.noHitMult());
    }

    noHitMult() {
      let m = 1;
      for (const [secs, mult] of NO_HIT) if (this.clean >= secs) m = mult;
      return m;
    }

    // how far along to the next step of the multiplier (0..1), and what that next step is
    noHitProgress() {
      const i = NO_HIT.findIndex(([secs]) => this.clean < secs);
      if (i < 0) return { f: 1, next: null };
      const [from] = NO_HIT[i - 1];
      const [to, mult] = NO_HIT[i];
      return { f: (this.clean - from) / (to - from), next: mult };
    }

    gainXp(n) {
      this.xp += n;
      while (this.xp >= xpFor(this.level)) {
        this.xp -= xpFor(this.level);
        this.level += 1;
        this.picks += 1;
        // mid-fight, a level-up deals quick-pick cards straight away (no waiting for the break)
        if (!this.cards && ['wave', 'boss', 'cleared'].includes(this.phase)) this.dealCards();
        this.emit({ type: 'levelUp', level: this.level });
        this.emit({ type: 'sfx', name: 'levelup' });
      }
    }

    // The hero's own ability (right-click / E), when it has recharged.
    useSpecial(input = {}) {
      if (!this.alive || this.specialCd > 0 || this.phase === 'break' || this.phase === 'idle') return false;
      const hero = HEROES[this.hero];
      this.specialCd = hero.special.cd;
      const p = this.player;
      this.emit({ type: 'special', hero: this.hero });
      this.emit({ type: 'sfx', name: 'special' });
      if (this.hero === 'classic') {
        for (let i = 0; i < 4; i++) this.pickups.push({ id: this.nextId++, kind: 'hand', x: this.rand(60, FIELD.w - 60), y: this.rand(260, FIELD.h - 80), vx: 0, vy: 0, t: 0, life: 6 });
      } else if (this.hero === 'wizard') {
        for (const e of this.enemies.slice(0, 24)) this.emit({ type: 'blast', x: e.x, y: e.y });
        for (const e of this.enemies) this.damage(e, 6 * this.might(), true);
        if (this.boss) {
          this.emit({ type: 'blast', x: this.boss.x, y: this.boss.y, big: true });
          this.hurtBoss(18 * this.might());
        }
        this.emit({ type: 'meteors' });
        this.emit({ type: 'shake', n: 14 });
      } else if (this.hero === 'knight') {
        p.inv = Math.max(p.inv, 3);
        this.specialFx = 3;
        for (const e of this.enemies) {
          const d = Math.hypot(e.x - p.x, e.y - p.y);
          if (d < 220) {
            this.damage(e, 3 * this.might(), true);
            if (e.kind !== 'bomb' && e.kind !== 'poo') e.y -= 90;
          }
        }
        this.foes = this.foes.filter((f) => Math.hypot(f.x - p.x, f.y - p.y) > 220);
        this.emit({ type: 'shockwave', x: p.x, y: p.y });
      } else if (this.hero === 'archer') {
        this.specialFx = 1.5;
        this.volleyT = 0;
      } else if (this.hero === 'ninja') {
        const fromX = p.x;
        const fromY = p.y;
        if (input.x != null) {
          p.x = clamp(input.x, PLAYER.r, FIELD.w - PLAYER.r);
          p.y = clamp(input.y, PLAYER.r, FIELD.h - PLAYER.r - 4);
        }
        p.inv = Math.max(p.inv, 1);
        this.foes = this.foes.filter((f) => Math.hypot(f.x - p.x, f.y - p.y) > 170);
        // the blade cuts everything on the way
        for (const e of this.enemies) {
          const t = clamp(((e.x - fromX) * (p.x - fromX) + (e.y - fromY) * (p.y - fromY)) / (Math.hypot(p.x - fromX, p.y - fromY) ** 2 || 1), 0, 1);
          if (Math.hypot(e.x - (fromX + (p.x - fromX) * t), e.y - (fromY + (p.y - fromY) * t)) < e.r + 30) this.damage(e, 5 * this.might(), true);
        }
        this.emit({ type: 'blink', x: p.x, y: p.y, fromX, fromY });
      } else if (this.hero === 'angel') {
        this.hearts = Math.min(this.maxHearts, this.hearts + 1);
        this.shield = Math.min(3, this.shield + 1);
      } else if (this.hero === 'vampire') {
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i - 4.5) * 0.32;
          this.shots.push({ x: p.x, y: p.y - 10, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, dmg: 4 * this.might(), r: 12, pierce: 0, kind: 'bat', hit: new Set(), life: 3.5 });
        }
      } else if (this.hero === 'super') {
        p.inv = Math.max(p.inv, 0.8);
        const hitCol = (x, w = 85) => Math.abs(x - p.x) < w;
        for (const e of this.enemies) if (hitCol(e.x, 85 + e.r) && e.y < p.y + 40) this.damage(e, 10 * this.might(), true);
        if (this.boss && hitCol(this.boss.x, 85 + this.boss.r)) this.hurtBoss(30 * this.might());
        this.foes = this.foes.filter((f) => !(hitCol(f.x, 95) && f.y < p.y + 40));
        this.emit({ type: 'punch', x: p.x, y: p.y });
        this.emit({ type: 'shake', n: 12 });
      }
      return true;
    }

    tickSpecial(dt) {
      this.specialFx = Math.max(0, this.specialFx - dt);
      if (this.hero === 'archer') {
        this.volleyT -= dt;
        if (this.volleyT <= 0) {
          this.volleyT = 0.06;
          const p = this.player;
          const a = -Math.PI / 2 + this.rand(-0.5, 0.5);
          this.shots.push({ x: p.x + this.rand(-20, 20), y: p.y - 20, vx: Math.cos(a) * 1000, vy: Math.sin(a) * 1000, dmg: 2 * this.might(), r: 7, pierce: 4, kind: 'arrow', hit: new Set(), life: 1.4 });
        }
      }
    }

    usePower() {
      const p = this.power;
      if (!p || !this.alive) return false;
      this.power = null;
      this.activate(p, 'power');
      return true;
    }

    // A power-up or a shop item takes effect: on yourself, or sent at your target.
    activate(kind, via) {
      const def = POWERS[kind];
      if (!def) return;
      if (def.attack) {
        this.emit({ type: 'attack', kind, n: def.n || 1, dur: def.dur || 0, via });
        this.emit({ type: 'sfx', name: 'send' });
        return;
      }
      if (kind === 'shield') this.shield = Math.min(3, this.shield + 1);
      if (kind === 'heal') this.hearts = Math.min(this.maxHearts, this.hearts + 1);
      if (kind === 'overdrive') this.effects.overdrive = POWERS.overdrive.dur;
      if (kind === 'magnet') this.effects.magnet = POWERS.magnet.dur;
      if (kind === 'nuke') {
        for (const e of this.enemies) this.damage(e, 30);
        if (this.boss) this.hurtBoss(25);
        this.foes = [];
        this.emit({ type: 'flash' });
        this.emit({ type: 'sfx', name: 'boom' });
      }
      this.emit({ type: 'sfx', name: 'power' });
    }

    // Sabotage from another player lands here (after a moment's warning).
    applyAttack(kind, n = 1, from = null, dur = 0) {
      if (!this.alive || this.phase === 'break' || this.phase === 'idle') return;
      this.incoming.push({ kind, n, from, dur, at: this.t + 1.4 });
      this.emit({ type: 'incoming', kind, n, from });
      this.emit({ type: 'sfx', name: 'incoming' });
    }

    landAttack(a) {
      const def = POWERS[a.kind];
      if (!def) return;
      if (def.dur) {
        this.effects[a.kind] = Math.max(this.effects[a.kind] || 0, a.dur || def.dur);
        return;
      }
      const n = Math.min(14, a.n || def.n || 1);
      if (a.kind === 'poos') for (let i = 0; i < n; i++) this.spawn('poo', { sent: true });
      if (a.kind === 'swarm') for (let i = 0; i < n; i++) this.spawn('germ', { sent: true, x: this.rand(40, FIELD.w - 40) });
      if (a.kind === 'bombs') for (let i = 0; i < n; i++) this.spawn('bomb', { sent: true });
      if (a.kind === 'aub') {
        // at most two sent aubergines at a time (the rest arrive as poos)
        const have = this.enemies.filter((e) => e.kind === 'aub' && e.sent).length;
        for (let i = 0; i < n; i++) this.spawn(have + i < 2 ? 'aub' : 'poo', { sent: true, life: 10 });
      }
    }

    // ---- the frame ----

    // input: { x, y } where the pointer is (arena units), fire: use the held power-up
    update(dt, input = {}) {
      this.t += dt;
      this.phaseT += dt;
      for (const k of Object.keys(this.effects)) {
        this.effects[k] -= dt;
        if (this.effects[k] <= 0) delete this.effects[k];
      }
      this.zaps = this.zaps.filter((z) => (z.life -= dt) > 0);
      if (!this.alive || this.phase === 'idle') return;

      this.movePlayer(dt, input);
      if (input.fire) this.usePower();
      if (input.buy != null) this.buySlot(input.buy);
      if (input.pick != null) this.pickCard(input.pick);
      this.specialCd = Math.max(0, this.specialCd - dt);
      if (input.special) this.useSpecial(input);
      if (this.specialFx > 0) this.tickSpecial(dt);

      if (this.phase === 'break') {
        this.updateCards(dt);
        this.updateShop(dt);
        this.updatePickups(dt);
        return;
      }

      // sabotage arriving
      if (this.incoming.length) {
        for (const a of this.incoming) if (this.t >= a.at) this.landAttack(a);
        this.incoming = this.incoming.filter((a) => this.t < a.at);
      }

      if (this.phase === 'wave') {
        this.spawner(dt);
        if (this.mutator === 'poo') {
          this.pooT = (this.pooT ?? 1.4) - dt;
          if (this.pooT <= 0) {
            this.pooT = 1.4;
            if (this.enemies.filter((e) => e.kind === 'poo').length < 10) this.spawn('poo');
          }
        }
      }
      this.spawnExtras(dt);
      this.fire(dt);
      this.updateShots(dt);
      this.updateEnemies(dt);
      if (this.boss) this.updateBoss(dt);
      this.updateFoes(dt);
      this.updatePickups(dt);
      this.updateShop(dt);
      this.updateCards(dt);
      // the no-hit clock runs while you fight
      if (this.phase === 'wave' || this.phase === 'boss') {
        const before = this.noHitMult();
        this.clean += dt;
        const now = this.noHitMult();
        if (now > before) {
          this.bestMult = Math.max(this.bestMult, now);
          this.emit({ type: 'multUp', mult: now });
          this.emit({ type: 'sfx', name: 'levelup' });
        }
      }
      this.chainT -= dt;
      if (this.chainT <= 0 && this.chain) {
        this.chain = 0;
        this.streakSent = 0;
      }
      this.player.inv = Math.max(0, this.player.inv - dt);
      this.player.squash = Math.max(0, this.player.squash - dt * 4);
      this.player.recoil = Math.max(0, (this.player.recoil || 0) - dt * 12);
      this.garlicPulse = Math.max(0, (this.garlicPulse || 0) - dt * 4);
    }

    movePlayer(dt, input) {
      const p = this.player;
      if (input.x != null) {
        let x = input.x;
        if (this.effects.mirror) x = FIELD.w - x;
        p.tx = clamp(x, PLAYER.r, FIELD.w - PLAYER.r);
        p.ty = clamp(input.y, PLAYER.r, AREA.h - PLAYER.r);
      }
      // a docked stay has a limit; after that the strip pushes you out for a while
      if (this.dockBan > 0) {
        this.dockBan -= dt;
        p.ty = Math.min(p.ty, FIELD.h - PLAYER.r - 4);
      }
      const k = 1 - Math.pow(this.effects.slow ? 0.9 : 0.45, dt * 60);
      const ox = p.x;
      p.x += (p.tx - p.x) * k;
      p.y += (p.ty - p.y) * k;
      p.tilt += ((clamp((p.x - ox) / Math.max(dt, 0.001) / 900, -0.35, 0.35)) - p.tilt) * Math.min(1, dt * 10);
      const docked = p.y > FIELD.h - 2;
      if (docked && !this.docked) this.emit({ type: 'sfx', name: 'dock' });
      this.docked = docked;
      if (docked && this.phase !== 'break') {
        this.dockT += dt;
        if (this.dockT > DOCK_LIMIT) {
          this.dockBan = 3;
          this.dockT = 0;
          p.y = FIELD.h - PLAYER.r - 6;
          this.emit({ type: 'sfx', name: 'buzz' });
          this.emit({ type: 'text', text: 'DOCK CLOSED', x: p.x, y: p.y - 40, color: '#ff8a8a' });
        }
      } else if (!docked) this.dockT = Math.max(0, this.dockT - dt * 0.5);
    }

    // ---- spawning ----

    spawner(dt) {
      const r = ROUNDS[this.round];
      for (const [kind, [every, max, group]] of Object.entries(r.spawns)) {
        this.spawnT[kind] = (this.spawnT[kind] ?? every * this.rand(0.3, 1)) - dt;
        if (this.spawnT[kind] > 0) continue;
        this.spawnT[kind] = every * this.rand(0.8, 1.2);
        const have = this.enemies.filter((e) => e.kind === kind && !e.sent).length;
        if (have >= max) continue;
        const n = Math.min(group, max - have);
        if (kind === 'invader') {
          const y = -30;
          const span = Math.min(FIELD.w - 120, n * 70);
          for (let i = 0; i < n; i++) this.spawn('invader', { x: FIELD.w / 2 - span / 2 + (n > 1 ? (span * i) / (n - 1) : span / 2), y, row: this.rand(110, 300) });
        } else if (kind === 'germ') {
          const x = this.rand(60, FIELD.w - 60);
          for (let i = 0; i < n; i++) this.spawn('germ', { x: x + (i - n / 2) * 30, y: -20 - i * 34 });
        } else for (let i = 0; i < n; i++) this.spawn(kind);
      }
    }

    // hands to high-five and gift boxes, in every fighting phase
    spawnExtras(dt) {
      this.handT -= dt;
      if (this.handT <= 0 && !this.pickups.some((p) => p.kind === 'hand')) {
        this.handT = this.rand(4.5, 7);
        let x;
        let y;
        let n = 0;
        do {
          x = this.rand(50, FIELD.w - 50);
          y = this.rand(220, FIELD.h - 60);
        } while (Math.hypot(x - this.player.x, y - this.player.y) < 200 && n++ < 30);
        this.pickups.push({ id: this.nextId++, kind: 'hand', x, y, vx: 0, vy: 0, t: 0, life: 7 });
      }
      this.boxT -= dt * (1 + (this.passives.luck || 0) * 0.25) * (this.mutator === 'gifts' ? 3 : 1);
      if (this.boxT <= 0) {
        this.boxT = this.rand(15, 21);
        this.pickups.push({ id: this.nextId++, kind: 'box', x: this.rand(60, FIELD.w - 60), y: -20, vx: 0, vy: 70, t: 0, life: 14 });
      }
    }

    spawn(kind, o = {}) {
      const def = ENEMIES[kind];
      const hpScale = 1 + this.round * 0.36;
      const e = {
        id: this.nextId++, kind, x: o.x ?? this.rand(50, FIELD.w - 50), y: o.y ?? -30, vx: 0, vy: 0, hp: Math.ceil(def.hp * hpScale), maxHp: 0,
        r: def.r, t: 0, flash: 0, sent: !!o.sent, life: o.life || 0, hitT: {},
      };
      // now and then a golden elite: tougher, bigger, and it drops a lot more
      if (!o.sent && !o.minion && kind !== 'bomb' && kind !== 'germ' && this.round >= 1 && this.random() < 0.025 + this.round * 0.012) {
        e.elite = true;
        e.hp *= 3;
        e.r = Math.round(e.r * 1.25);
      }
      e.maxHp = e.hp;
      if (kind === 'bee') {
        // bees hover in, take aim, then dive straight through
        e.hoverY = this.rand(90, 280);
        e.vy = 220;
        e.stage = 'in';
        e.wob = this.rand(0, 6);
      }
      if (kind === 'poo') {
        // the original's poos: they wander from one spot to another, a little faster every round
        e.from = { x: e.x, y: e.y };
        e.to = { x: this.rand(40, FIELD.w - 40), y: this.rand(60, FIELD.h * 0.72) };
        e.k = 0;
        e.dur = Math.max(1.1, 3.2 - this.round * 0.35);
        e.wob = this.rand(0, 6);
      }
      if (kind === 'germ') {
        e.vy = this.rand(150, 210) + this.round * 12;
        e.wob = this.rand(0, 6);
      }
      if (kind === 'invader') {
        e.row = o.row ?? 160;
        e.vy = 140;
        e.dir = this.random() < 0.5 ? -1 : 1;
        e.shootT = this.rand(1, 2.5);
        e.leaveT = 14;
      }
      if (kind === 'ufo') {
        e.dir = this.random() < 0.5 ? -1 : 1;
        e.x = e.dir > 0 ? -40 : FIELD.w + 40;
        e.y = this.rand(90, 240);
        e.shootT = 1.2;
      }
      if (kind === 'bomb') {
        // the original's bombs: a fuse, a blast, then fire
        e.x = this.rand(60, FIELD.w - 60);
        e.y = this.rand(160, FIELD.h - 80);
        e.stage = 'fuse';
        e.timer = 2.4;
      }
      if (kind === 'aub' || kind === 'ghost') e.y = o.y ?? -40;
      if (o.minion) e.minion = true;
      this.enemies.push(e);
      return e;
    }

    // ---- weapons ----

    fireRate() {
      return (1 + (this.passives.rapid || 0) * 0.12 + (HEROES[this.hero].rate || 0)) * (this.effects.overdrive ? 1.6 : 1) * (this.mutator === 'turbo' ? 1.3 : 1);
    }

    might() {
      return (1 + (this.passives.might || 0) * 0.2 + (HEROES[this.hero].might || 0)) * (this.mutator === 'glass' ? 1.5 : 1);
    }

    fire(dt) {
      const p = this.player;
      const docked = this.docked;
      const rate = this.fireRate();
      const dmg = this.might();
      const cd = (id, every) => {
        this.cool[id] = (this.cool[id] ?? 0) - dt * rate;
        if (this.cool[id] > 0) return false;
        this.cool[id] = every;
        return true;
      };
      const shot = (x, y, vx, vy, d, extra = {}) => this.shots.push({ x, y, vx, vy, dmg: d * dmg, r: extra.r || 6, pierce: extra.pierce || 0, kind: extra.kind || 'beam', hit: new Set(), life: extra.life || 1.6 });
      // the orbiters and the garlic work even while docked (they are always around you)
      const W = this.weapons;
      const E = this.evolved;
      if (W.orbit) this.orbitA += dt * (2.8 + (W.orbit >= 5 ? 1.2 : 0) + (E.orbit ? 1 : 0));
      if (W.garlic) {
        this.garlicT -= dt;
        if (this.garlicT <= 0) {
          this.garlicT = 0.5;
          this.garlicPulse = 1; // the renderer throbs the aura on every tick
          const rad = this.garlicRadius();
          const d = (W.garlic >= 3 ? 1.5 : 1) * (W.garlic >= 5 ? 1.5 : 1) * (E.garlic ? 2 : 1) * dmg;
          for (const e of this.enemies) {
            const dist = Math.hypot(e.x - p.x, e.y - p.y);
            if (dist >= rad + e.r) continue;
            this.damage(e, d, true);
            // the Stink Cloud shoves things away (not bombs: they stay where they were dropped)
            if (E.garlic && e.kind !== 'bomb' && dist > 1) {
              const push = 26 / dist;
              e.x += (e.x - p.x) * push;
              e.y += (e.y - p.y) * push;
              if (e.from) e.from = { x: e.x, y: e.y };
            }
          }
          if (this.boss && Math.hypot(this.boss.x - p.x, this.boss.y - p.y) < rad + this.boss.r) this.hurtBoss(d);
        }
      }
      if (docked || this.phase === 'cleared') return;
      if (W.beam && cd('beam', E.beam ? 0.15 : W.beam >= 3 ? 0.18 : 0.24)) {
        const lanes = E.beam ? [-32, -16, 0, 16, 32] : W.beam >= 4 ? [-14, 0, 14] : W.beam >= 2 ? [-8, 8] : [0];
        p.recoil = 1;
        for (const o of lanes) shot(p.x + o, p.y - 26, 0, -1000, E.beam ? 1.6 : 1, E.beam ? { pierce: 5, kind: 'mega', r: 9 } : { pierce: W.beam >= 5 ? 2 : 0 });
        this.emit({ type: 'sfx', name: 'pew', quiet: true });
      }
      if (W.spread && cd('spread', E.spread ? 0.32 : W.spread >= 4 ? 0.42 : W.spread >= 2 ? 0.5 : 0.6)) {
        const n = E.spread ? 9 : W.spread >= 5 ? 7 : W.spread >= 3 ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (i - (n - 1) / 2) * (E.spread ? 0.17 : 0.2);
          p.recoil = 1;
          shot(p.x, p.y - 20, Math.cos(a) * (E.spread ? 820 : 720), Math.sin(a) * (E.spread ? 820 : 720), E.spread ? 1.4 : 1, { kind: 'star', r: E.spread ? 10 : 8, pierce: E.spread ? 1 : 0 });
        }
        this.emit({ type: 'sfx', name: 'twinkle', quiet: true });
      }
      if (W.zap && cd('zap', E.zap ? 0.55 : W.zap >= 3 ? 1.0 : 1.3)) {
        const jumps = E.zap ? 9 : 1 + W.zap;
        const pts = [{ x: p.x, y: p.y }];
        const hit = new Set();
        let from = p;
        for (let j = 0; j < jumps; j++) {
          let best = null;
          let bd = E.zap ? 340 : 270;
          for (const e of this.enemies) {
            if (hit.has(e)) continue;
            const d = Math.hypot(e.x - from.x, e.y - from.y);
            if (d < bd) {
              bd = d;
              best = e;
            }
          }
          if (this.boss && !hit.has(this.boss) && Math.hypot(this.boss.x - from.x, this.boss.y - from.y) < 300 && (!best || j === jumps - 1)) {
            hit.add(this.boss);
            pts.push({ x: this.boss.x, y: this.boss.y });
            this.hurtBoss((E.zap ? 4 : W.zap >= 5 ? 3 : 2) * dmg);
            break;
          }
          if (!best) break;
          hit.add(best);
          pts.push({ x: best.x, y: best.y });
          this.damage(best, (E.zap ? 4 : W.zap >= 5 ? 3 : 2) * dmg);
          from = best;
        }
        if (pts.length > 1) {
          this.zaps.push({ pts, life: 0.25 });
          this.emit({ type: 'sfx', name: 'zap', quiet: true });
        }
      }
      if (W.hearts && cd('hearts', E.hearts ? 0.6 : W.hearts >= 4 ? 0.7 : W.hearts >= 2 ? 0.85 : 1.0)) {
        const n = E.hearts ? 5 : W.hearts >= 5 ? 3 : W.hearts >= 3 ? 2 : 1;
        for (let i = 0; i < n; i++) shot(p.x + (i - (n - 1) / 2) * 18, p.y - 20, (i - (n - 1) / 2) * 120, -420, E.hearts ? 4 : 3, { kind: 'heart', r: E.hearts ? 13 : 10, life: 3 });
        this.emit({ type: 'sfx', name: 'boing', quiet: true });
      }
    }

    garlicRadius() {
      const L = this.weapons.garlic || 0;
      return L ? (58 + L * 13) * (this.evolved.garlic ? 1.6 : 1) : 0;
    }

    orbiters() {
      const L = this.weapons.orbit || 0;
      if (!L) return [];
      const n = this.evolved.orbit ? 8 : L + 1;
      const rad = this.evolved.orbit ? 120 : 62 + L * 7;
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = this.orbitA + (i / n) * Math.PI * 2;
        out.push({ x: this.player.x + Math.cos(a) * rad, y: this.player.y + Math.sin(a) * rad });
      }
      return out;
    }

    updateShots(dt) {
      for (const s of this.shots) {
        if (s.kind === 'heart' || s.kind === 'bat') {
          // homing: steer towards the nearest enemy (or the boss)
          let best = this.boss;
          let bd = best ? Math.hypot(best.x - s.x, best.y - s.y) : 1e9;
          for (const e of this.enemies) {
            const d = Math.hypot(e.x - s.x, e.y - s.y);
            if (d < bd) {
              bd = d;
              best = e;
            }
          }
          if (best) {
            const a = Math.atan2(best.y - s.y, best.x - s.x);
            const sp = s.kind === 'bat' ? 520 : 460;
            s.vx += (Math.cos(a) * sp - s.vx) * Math.min(1, dt * 5);
            s.vy += (Math.sin(a) * sp - s.vy) * Math.min(1, dt * 5);
          }
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        for (const e of this.enemies) {
          if (s.hit.has(e.id)) continue;
          if (Math.hypot(e.x - s.x, e.y - s.y) < e.r + s.r) {
            const v = Math.hypot(s.vx, s.vy) || 1;
            e.kx = s.vx / v;
            e.ky = s.vy / v;
            this.damage(e, s.dmg);
            s.hit.add(e.id);
            if (s.pierce-- <= 0) {
              s.life = 0;
              break;
            }
          }
        }
        const b = this.boss;
        if (s.life > 0 && b && !b.entering && Math.hypot(b.x - s.x, b.y - s.y) < b.r + s.r) {
          const crit = this.random() < 0.08;
          this.hurtBoss(s.dmg * (crit ? 2 : 1));
          this.emit({ type: 'dmg', x: s.x, y: s.y, n: s.dmg * (crit ? 2 : 1), crit, boss: true });
          s.life = 0;
        }
      }
      this.shots = this.shots.filter((s) => s.life > 0 && s.y > -40 && s.y < FIELD.h + 20 && s.x > -40 && s.x < FIELD.w + 40);
      // orbiters: contact damage, once in a while per enemy
      const orbs = this.orbiters();
      if (orbs.length) {
        const d = (this.weapons.orbit >= 3 ? 2 : 1.5) * (this.evolved.orbit ? 2 : 1) * this.might();
        for (const o of orbs) {
          for (const e of this.enemies) {
            if (Math.hypot(e.x - o.x, e.y - o.y) < e.r + 14 && (e.hitT.orbit || 0) <= this.t) {
              e.hitT.orbit = this.t + 0.35;
              this.damage(e, d);
            }
          }
          const b = this.boss;
          if (b && !b.entering && Math.hypot(b.x - o.x, b.y - o.y) < b.r + 14 && (b.orbitT || 0) <= this.t) {
            b.orbitT = this.t + 0.3;
            this.hurtBoss(d);
          }
        }
      }
    }

    damage(e, d, quiet = false) {
      if (e.hp <= 0) return;
      const crit = !quiet && this.random() < 0.08; // now and then a critical hit: double damage, a big number
      if (crit) d *= 2;
      e.hp -= d;
      e.flash = 0.12;
      if (!quiet) this.emit({ type: 'dmg', x: e.x, y: e.y - e.r, n: d, crit });
      if (e.hp <= 0) this.kill(e);
    }

    kill(e) {
      const def = ENEMIES[e.kind];
      e.hp = 0;
      this.kills += 1;
      this.chain += 1;
      this.chainT = CHAIN_WINDOW + (this.passives.streak || 0) * 0.5;
      this.bestChain = Math.max(this.bestChain, this.chain);
      const mult = (1 + Math.min(this.chain, 50) * 0.04) * (e.elite ? 3 : 1);
      this.addScore(def.pts * mult * (this.mutator === 'poo' && e.kind === 'poo' ? 2 : 1));
      const steal = HEROES[this.hero].lifesteal;
      if (steal && this.kills % steal === 0 && this.hearts < this.maxHearts) {
        this.hearts += 1;
        this.emit({ type: 'text', text: '🩸 +1 ❤️', x: this.player.x, y: this.player.y - 50, color: '#ff6b81' });
      }
      if (e.elite) {
        for (let i = 0; i < 4; i++) this.pickups.push({ id: this.nextId++, kind: 'coin', value: 2, x: e.x + this.rand(-30, 30), y: e.y, vx: this.rand(-120, 120), vy: this.rand(-200, -60), t: 0, life: 10 });
        if (this.random() < 0.3) this.pickups.push({ id: this.nextId++, kind: 'box', x: e.x, y: e.y, vx: 0, vy: 40, t: 0, life: 12 });
        this.emit({ type: 'text', text: 'ELITE!', x: e.x, y: e.y - 30, color: '#ffd23f', big: true });
      }
      // a defused bomb: no blast
      if (e.kind === 'bomb' && e.stage === 'fuse') this.emit({ type: 'text', text: 'DEFUSED!', x: e.x, y: e.y - 30, color: '#7dffb0' });
      this.burst(e, 14);
      this.emit({ type: 'sfx', name: e.kind === 'bomb' ? 'pop' : 'kill', quiet: true });
      // drops: XP always, sometimes a coin, now and then a gift
      const luck = this.passives.luck || 0;
      this.pickups.push({ id: this.nextId++, kind: def.xp >= 5 || e.elite ? 'gem5' : 'gem', value: def.xp * (e.elite ? 3 : 1), x: e.x, y: e.y, vx: this.rand(-40, 40), vy: this.rand(-80, -20), t: 0, life: 12 });
      if (this.random() < 0.32 + luck * 0.04 || def.xp >= 5) this.pickups.push({ id: this.nextId++, kind: 'coin', value: def.xp >= 5 ? 3 : 1, x: e.x + 10, y: e.y, vx: this.rand(-60, 60), vy: this.rand(-120, -40), t: 0, life: 10 });
      if (this.random() < 0.012 + luck * 0.006) this.pickups.push({ id: this.nextId++, kind: 'box', x: e.x, y: e.y, vx: 0, vy: 40, t: 0, life: 12 });
      // streaks send things at your target all by themselves
      for (const [at, kind, n] of STREAK_ATTACKS) {
        if (this.chain >= at && this.streakSent < at) {
          this.streakSent = at;
          this.emit({ type: 'attack', kind, n, via: 'streak' });
          this.emit({ type: 'text', text: `${this.chain} STREAK!`, x: this.player.x, y: this.player.y - 60, color: '#ffd23f', big: true });
        }
      }
      if (this.chain >= 50 && this.chain % 25 === 0 && this.streakSent < this.chain) {
        this.streakSent = this.chain;
        this.emit({ type: 'attack', kind: 'aub', n: 1, via: 'streak' });
      }
    }

    hurtBoss(d) {
      const b = this.boss;
      if (!b || b.hp <= 0 || b.entering) return;
      b.hp -= d;
      b.flash = 0.1;
      if (!b.enraged && b.hp < b.maxHp / 2) {
        b.enraged = true;
        this.emit({ type: 'text', text: b.def.sweat ? 'SWEATY MODE! 💦' : 'ENRAGED!', x: b.x, y: b.y - 90, color: b.def.sweat ? '#7fd8ff' : '#ff5a5a', big: true });
        this.emit({ type: 'sfx', name: 'roar' });
      }
      if (b.hp <= 0) this.bossDown();
    }

    bossDown() {
      const b = this.boss;
      this.bosses += 1;
      this.addScore(SCORE.boss * (this.round + 1) * (this.mutator === 'giants' ? 2 : 1));
      this.burst(b, 60, true);
      this.emit({ type: 'bossDown', boss: b.id });
      this.emit({ type: 'sfx', name: 'bossdown' });
      this.emit({ type: 'flash' });
      // a shower of loot
      for (let i = 0; i < 14; i++) this.pickups.push({ id: this.nextId++, kind: i % 3 ? 'gem5' : 'coin', value: i % 3 ? 5 : 3, x: b.x + this.rand(-60, 60), y: b.y + this.rand(-40, 40), vx: this.rand(-160, 160), vy: this.rand(-200, 0), t: 0, life: 14 });
      this.boss = null;
      this.foes = [];
      if (b.def.final) {
        this.addScore(SCORE.ascend);
        this.ascended = true;
        this.emit({ type: 'ascended' });
      }
      this.phase = 'cleared';
    }

    // ---- enemies ----

    updateEnemies(dt) {
      const p = this.player;
      for (const e of this.enemies) {
        e.t += dt;
        e.flash = Math.max(0, e.flash - dt);
        switch (e.kind) {
          case 'poo': {
            e.k += dt / e.dur;
            const k = easeInOut(Math.min(1, e.k));
            e.x = e.from.x + (e.to.x - e.from.x) * k;
            e.y = e.from.y + (e.to.y - e.from.y) * k;
            if (e.k >= 1) {
              e.from = { x: e.x, y: e.y };
              e.to = { x: this.rand(40, FIELD.w - 40), y: this.rand(60, FIELD.h - 40) };
              e.k = 0;
            }
            break;
          }
          case 'germ':
            e.y += e.vy * dt;
            e.x += Math.sin(e.t * 5 + e.wob) * 90 * dt;
            break;
          case 'ghost':
          case 'aub': {
            const a = Math.atan2(p.y - e.y, p.x - e.x);
            const sp = e.kind === 'aub' ? (e.sent ? 96 + this.round * 10 : 120 + this.round * 14) : 70 + this.round * 8;
            e.x += Math.cos(a) * sp * dt;
            e.y += Math.sin(a) * sp * dt;
            e.ang = a;
            if (e.life && e.t > e.life) e.gone = true;
            break;
          }
          case 'bee':
            if (e.stage === 'in') {
              e.y += e.vy * dt;
              e.x += Math.sin(e.t * 9 + e.wob) * 60 * dt;
              if (e.y >= e.hoverY) {
                e.stage = 'aim';
                e.aimT = 0.9;
              }
            } else if (e.stage === 'aim') {
              e.aimT -= dt;
              e.x += Math.sin(e.t * 30) * 40 * dt;
              e.ang = Math.atan2(p.y - e.y, p.x - e.x);
              if (e.aimT <= 0) {
                const sp = 430 + this.round * 20;
                e.vx = Math.cos(e.ang) * sp;
                e.vy = Math.sin(e.ang) * sp;
                e.stage = 'dive';
              }
            } else {
              e.x += e.vx * dt;
              e.y += e.vy * dt;
              if (e.x < -60 || e.x > FIELD.w + 60 || e.y < -80) e.gone = true;
            }
            break;
          case 'invader':
            if (e.y < e.row) e.y += e.vy * dt;
            else {
              e.x += e.dir * 70 * dt;
              if (e.x < 40 || e.x > FIELD.w - 40) e.dir *= -1;
              e.shootT -= dt;
              if (e.shootT <= 0) {
                e.shootT = this.rand(2, 3.4);
                this.foes.push({ x: e.x, y: e.y + 20, vx: 0, vy: 260, r: 7, life: 5 });
              }
            }
            e.leaveT -= dt;
            if (e.leaveT <= 0) e.y += 160 * dt;
            break;
          case 'ufo':
            e.x += e.dir * 120 * dt;
            e.shootT -= dt;
            if (e.shootT <= 0) {
              e.shootT = 1.6;
              const a = Math.atan2(p.y - e.y, p.x - e.x);
              this.foes.push({ x: e.x, y: e.y, vx: Math.cos(a) * 270, vy: Math.sin(a) * 270, r: 8, life: 5 });
            }
            if ((e.dir > 0 && e.x > FIELD.w + 60) || (e.dir < 0 && e.x < -60)) e.gone = true;
            break;
          case 'bomb':
            e.timer -= dt;
            if (e.timer <= 0) {
              if (e.stage === 'fuse') {
                e.stage = 'boom';
                e.timer = 0.9;
                this.emit({ type: 'sfx', name: 'boom' });
                this.emit({ type: 'shake', n: 10 });
                this.burst(e, 30);
              } else if (e.stage === 'boom') {
                e.stage = 'fire';
                e.timer = 2.6;
              } else e.gone = true;
            }
            break;
          default:
            break;
        }
        // touching an enemy hurts (a fizzing bomb does not; its blast and its fire do)
        const reach = e.kind === 'bomb' ? (e.stage === 'boom' ? 82 : e.stage === 'fire' ? 44 : -999) : e.r;
        if (reach > 0 && Math.hypot(e.x - p.x, e.y - p.y) < reach + PLAYER.r) this.hurtPlayer(e.kind);
      }
      this.enemies = this.enemies.filter((e) => e.hp > 0 && !e.gone && e.y < FIELD.h + 60);
    }

    updateBoss(dt) {
      const b = this.boss;
      const p = this.player;
      b.t += dt;
      b.flash = Math.max(0, b.flash - dt);
      if (b.entering) {
        b.y += (b.ty - b.y) * Math.min(1, dt * 1.6);
        if (b.t > 2.2) b.entering = false;
        return;
      }
      const speed = b.enraged ? 1.4 : 1;
      if (b.def.move === 'sway') {
        b.x = FIELD.w / 2 + Math.sin(b.t * 0.7 * speed) * (FIELD.w / 2 - b.r - 20);
        b.y = b.ty + Math.sin(b.t * 1.3) * 26;
      } else if (b.def.move === 'hop') {
        if (!b.hopTo || b.t > b.hopAt) {
          b.hopTo = { x: this.rand(b.r + 20, FIELD.w - b.r - 20), y: this.rand(110, 330) };
          b.hopAt = b.t + 2.4 / speed;
        }
        b.x += (b.hopTo.x - b.x) * Math.min(1, dt * 2.2);
        b.y += (b.hopTo.y - b.y) * Math.min(1, dt * 2.2);
      } else if (b.def.move === 'dash') {
        // the Aubergine: hovers, then dashes at you, bouncing off the walls (the original's finale)
        if (!b.dash || b.t > b.dash.until) {
          const at = this.random() < 0.55;
          const a = at ? Math.atan2(p.y - b.y, p.x - b.x) + this.rand(-0.3, 0.3) : this.rand(0, Math.PI * 2);
          const sp = this.rand(260, 520) * speed;
          b.dash = { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, until: b.t + this.rand(0.5, 1.1) };
        }
        b.x += b.dash.vx * dt;
        b.y += b.dash.vy * dt;
        if (b.x < b.r || b.x > FIELD.w - b.r) b.dash.vx *= -1;
        if (b.y < b.r || b.y > FIELD.h - b.r - 40) b.dash.vy *= -1;
        b.x = clamp(b.x, b.r, FIELD.w - b.r);
        b.y = clamp(b.y, b.r, FIELD.h - b.r - 40);
      }
      // attacks
      b.def.attacks.forEach(([kind, every, o], i) => {
        b.cd[i] -= dt * speed;
        if (b.cd[i] > 0) return;
        b.cd[i] = every;
        this.bossAttack(b, kind, o);
      });
      if (b.enraged && b.def.rage) {
        b.def.rage.forEach(([kind, every, o], i) => {
          b.rcd[i] -= dt;
          if (b.rcd[i] > 0) return;
          b.rcd[i] = every;
          this.bossAttack(b, kind, o);
        });
      }
      if (Math.hypot(b.x - p.x, b.y - p.y) < b.r + PLAYER.r - 6) this.hurtPlayer('boss');
    }

    bossAttack(b, kind, o) {
      const p = this.player;
      const icon = o.icon || null;
      const bullet = (a, spd) => this.foes.push({ x: b.x + Math.cos(a) * b.r * 0.6, y: b.y + Math.sin(a) * b.r * 0.6, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: o.r || (icon ? 13 : 8), icon, life: 7 });
      if (kind === 'spread') {
        const aim = Math.atan2(p.y - b.y, p.x - b.x);
        for (let i = 0; i < o.n; i++) bullet(aim + (i - (o.n - 1) / 2) * 0.22, o.spd);
      } else if (kind === 'ring') {
        const off = this.rand(0, Math.PI);
        for (let i = 0; i < o.n; i++) bullet(off + (i / o.n) * Math.PI * 2, o.spd);
      } else if (kind === 'aimed') {
        const aim = Math.atan2(p.y - b.y, p.x - b.x);
        for (let i = 0; i < o.n; i++) setTimeoutLike(this, i * 0.12, () => this.boss === b && bullet(aim + this.rand(-0.06, 0.06), o.spd));
      } else if (kind === 'spiral') {
        b.spin += 0.32;
        for (let i = 0; i < o.arms; i++) bullet(b.spin + (i / o.arms) * Math.PI * 2, o.spd);
      } else if (kind === 'rain') {
        // drops fall from the top all across the field, with one gap to slip through
        const gap = this.rand(80, FIELD.w - 80);
        for (let i = 0; i < o.n; i++) {
          let x = this.rand(20, FIELD.w - 20);
          if (Math.abs(x - gap) < 70) x = gap + (x < gap ? -70 : 70);
          this.foes.push({ x, y: -10 - this.rand(0, 120), vx: this.rand(-15, 15), vy: o.spd * this.rand(0.85, 1.15), r: o.r || 10, icon, life: 5 });
        }
      } else if (kind === 'summon') {
        for (let i = 0; i < o.n; i++) {
          const e = this.spawn(o.kind, { x: b.x + (i - (o.n - 1) / 2) * 60, y: b.y + 30, minion: true, life: o.life });
          if (o.kind === 'invader') e.row = b.y + 90;
        }
      } else if (kind === 'bombs') {
        for (let i = 0; i < o.n; i++) this.spawn('bomb');
      }
      if (kind !== 'spiral') this.emit({ type: 'sfx', name: 'bossfire', quiet: true });
    }

    updateFoes(dt) {
      const p = this.player;
      if (this.later) {
        for (const l of this.later) l.t -= dt;
        for (const l of this.later.filter((x) => x.t <= 0)) l.fn();
        this.later = this.later.filter((x) => x.t > 0);
      }
      const fs = this.mutator === 'turbo' ? 1.15 : 1;
      for (const f of this.foes) {
        f.x += f.vx * dt * fs;
        f.y += f.vy * dt * fs;
        f.life -= dt;
        // the shop strip is out of reach of enemy fire
        if (f.y > FIELD.h - 4) f.life = 0;
        if (f.life > 0 && Math.hypot(f.x - p.x, f.y - p.y) < f.r + PLAYER.r - 3) {
          f.life = 0;
          this.hurtPlayer('bullet');
        }
      }
      this.foes = this.foes.filter((f) => f.life > 0 && f.x > -30 && f.x < FIELD.w + 30 && f.y > -150);
    }

    // After a hit: the bullets around you vanish and the enemies touching you are knocked away, so one mistake
    // does not turn into two or three hits in a row.
    breathingRoom(radius) {
      const p = this.player;
      this.foes = this.foes.filter((f) => Math.hypot(f.x - p.x, f.y - p.y) > radius);
      for (const e of this.enemies) {
        if (e.kind === 'bomb') continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d > radius * 0.9 || d < 1) continue;
        const push = (radius * 0.9 - d + 40) / d;
        e.x = clamp(e.x + (e.x - p.x) * push, 20, FIELD.w - 20);
        e.y = clamp(e.y + (e.y - p.y) * push, -20, FIELD.h - 20);
        if (e.from) e.from = { x: e.x, y: e.y };
        if (e.kind === 'bee' && e.stage === 'dive') e.gone = true;
      }
    }

    hurtPlayer(by) {
      const p = this.player;
      if (p.inv > 0 || !this.alive || this.docked) return;
      if (this.shield > 0) {
        this.shield -= 1;
        p.inv = 1.2;
        this.breathingRoom(110);
        this.emit({ type: 'shieldPop' });
        this.emit({ type: 'sfx', name: 'shield' });
        return;
      }
      this.hearts -= 1;
      p.inv = 2;
      if (this.noHitMult() > 1) this.emit({ type: 'multLost', mult: this.noHitMult() });
      this.clean = 0;
      this.breathingRoom(150);
      p.squash = 1;
      this.chain = 0;
      this.streakSent = 0;
      this.emit({ type: 'hurt', by, hearts: this.hearts });
      this.emit({ type: 'shake', n: 16 });
      this.emit({ type: 'sfx', name: 'hurt' });
      if (this.hearts <= 0) {
        this.alive = false;
        this.phase = 'dead';
        this.deathBy = by;
        this.burst({ x: p.x, y: p.y }, 40, true);
        this.emit({ type: 'ko', by });
        this.emit({ type: 'sfx', name: 'ko' });
      }
    }

    // ---- loot ----

    updatePickups(dt) {
      const p = this.player;
      const magnet = this.effects.magnet ? 900 : 80 + (this.passives.magnet || 0) * 35;
      for (const k of this.pickups) {
        k.t += dt;
        if (k.kind === 'hand') {
          if (Math.hypot(k.x - p.x, k.y - p.y) < 44) this.collect(k);
          if (k.t > k.life) k.gone = true;
          continue;
        }
        const d = Math.hypot(k.x - p.x, k.y - p.y);
        if (k.kind !== 'box' && d < magnet) {
          const a = Math.atan2(p.y - k.y, p.x - k.x);
          const sp = 320 + (magnet - d) * 3;
          k.vx = Math.cos(a) * sp;
          k.vy = Math.sin(a) * sp;
        } else {
          k.vx *= Math.pow(0.1, dt);
          k.vy = k.kind === 'box' ? 70 : k.vy * Math.pow(0.1, dt) + 30 * dt;
        }
        k.x = clamp(k.x + k.vx * dt, 10, FIELD.w - 10);
        k.y += k.vy * dt;
        if (d < PLAYER.r + 20) this.collect(k);
        if (k.t > k.life || k.y > FIELD.h + 20) k.gone = true;
      }
      this.pickups = this.pickups.filter((k) => !k.gone);
    }

    collect(k) {
      k.gone = true;
      if (k.kind === 'gem' || k.kind === 'gem5') {
        this.gainXp(k.value || 1);
        this.emit({ type: 'sfx', name: 'gem', quiet: true });
      } else if (k.kind === 'coin') {
        const v = Math.round((k.value || 1) * (1 + (this.passives.greed || 0) * 0.25) * (this.mutator === 'gold' ? 2 : 1));
        this.coins += v;
        this.emit({ type: 'sfx', name: 'coin', quiet: true });
      } else if (k.kind === 'hand') {
        // the original game: high-five the hand
        this.chain += 1;
        this.chainT = CHAIN_WINDOW + 1;
        this.addScore(SCORE.hand * (1 + Math.min(this.chain, 50) * 0.04));
        this.coins += 2;
        this.player.squash = 1;
        // every second high-five heals a heart
        if (this.hearts < this.maxHearts) {
          this.fives = (this.fives || 0) + 1;
          if (this.fives >= 2) {
            this.fives = 0;
            this.hearts += 1;
            this.emit({ type: 'healed', x: k.x, y: k.y });
          } else this.emit({ type: 'halfHeal', x: k.x, y: k.y });
        }
        this.emit({ type: 'highfive', x: k.x, y: k.y });
        this.emit({ type: 'sfx', name: 'pop' });
      } else if (k.kind === 'box') {
        const pool = this.random() < 0.6 ? ATTACK_IDS : POWER_IDS.filter((x) => !POWERS[x].attack);
        this.power = pool[Math.floor(this.random() * pool.length)];
        this.emit({ type: 'power', kind: this.power });
        this.emit({ type: 'sfx', name: 'powerup' });
      }
    }

    // ---- the shop strip, and the upgrade cards ----

    shopRects() {
      const n = this.shop.length;
      const w = FIELD.w / n;
      return this.shop.map((item, i) => ({ x: i * w, y: FIELD.h, w, h: DOCK_H, item }));
    }

    // Keyboard shortcuts: buy a shop item from anywhere (no need to fly down), or take an upgrade card.
    buySlot(i) {
      const item = this.shop[i];
      if (!item || !this.alive || this.phase === 'idle') return false;
      if (this.coins < item.price) {
        this.emit({ type: 'text', text: `🪙 ${item.price} needed`, x: this.player.x, y: this.player.y - 50, color: '#ff8a8a' });
        this.emit({ type: 'sfx', name: 'buzz' });
        return false;
      }
      this.coins -= item.price;
      this.emit({ type: 'bought', item: item.id, price: item.price, slot: i });
      this.emit({ type: 'sfx', name: 'buy' });
      this.activate(item.id, 'shop');
      return true;
    }

    pickCard(i) {
      const card = this.cards && this.cards[i];
      if (!card || !this.alive) return false;
      this.take(card);
      return true;
    }

    updateShop(dt) {
      if (!this.docked) {
        this.shopHold = null;
        return;
      }
      const p = this.player;
      const slot = this.shopRects().find((r) => p.x >= r.x && p.x < r.x + r.w);
      if (!slot) return;
      if (!this.shopHold || this.shopHold.id !== slot.item.id) this.shopHold = { id: slot.item.id, t: 0, done: false };
      if (this.shopHold.done) return;
      if (this.coins < slot.item.price) {
        this.shopHold.t = 0;
        return;
      }
      this.shopHold.t += dt;
      if (this.shopHold.t >= BUY_HOLD) {
        this.shopHold.done = true;
        this.coins -= slot.item.price;
        this.emit({ type: 'bought', item: slot.item.id, price: slot.item.price });
        this.emit({ type: 'sfx', name: 'buy' });
        this.activate(slot.item.id, 'shop');
      }
    }

    updateCards(dt) {
      if (!this.cards) return;
      const p = this.player;
      const r = this.cardRects().find((c) => p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h);
      if (!r) {
        this.cardHold = null;
        return;
      }
      if (!this.cardHold || this.cardHold.card !== r.card) this.cardHold = { card: r.card, t: 0 };
      this.cardHold.t += dt;
      if (this.cardHold.t >= (this.phase === 'break' ? CARD_HOLD : QUICK_HOLD)) this.take(r.card);
    }

    // ---- effects ----

    burst(at, n, big = false) {
      this.emit({ type: 'burst', x: at.x, y: at.y, n, big, kind: at.kind || null });
    }

    // A small picture of the arena for everybody else's screen: the face, the boss, the nearest enemies and bullets.
    snapshot() {
      const p = this.player;
      const e = [];
      const near = this.enemies.length > 26 ? [...this.enemies].sort((a, b) => Math.abs(a.y - p.y) - Math.abs(b.y - p.y)).slice(0, 26) : this.enemies;
      for (const x of near) e.push(ENEMY_KINDS.indexOf(x.kind), Math.round(x.x), Math.round(x.y));
      const f = [];
      for (const x of this.foes.slice(0, 30)) f.push(Math.round(x.x), Math.round(x.y));
      const b = this.boss;
      return {
        x: Math.round(p.x), y: Math.round(p.y), h: this.hearts, mh: this.maxHearts, s: this.shield, sc: this.score, c: this.coins, lv: this.level,
        al: this.alive ? 1 : 0, ph: this.phase, ch: this.chain, pw: this.power, fx: Object.keys(this.effects), e, f,
        b: b ? [b.id, Math.round(b.x), Math.round(b.y), Math.round((b.hp / b.maxHp) * 100)] : null,
        w: this.weapons, m: this.noHitMult(), bm: this.bestMult, k: this.kills, bo: this.bosses, asc: this.ascended ? 1 : 0, hero: this.hero, sp: Math.ceil(this.specialCd),
      };
    }
  }

  // a delayed action that follows the arena's own clock (so it works the same in the browser and on the server)
  function setTimeoutLike(arena, seconds, fn) {
    (arena.later ||= []).push({ t: seconds, fn });
  }

  return {
    FIELD, DOCK_H, AREA, PLAYER, DOCK_LIMIT, BUY_HOLD, CARD_HOLD, QUICK_HOLD, CHAIN_WINDOW,
    ENEMIES, ENEMY_KINDS, BOSSES, ROUNDS, WEAPONS, WEAPON_IDS, MAX_WEAPONS, PASSIVES, PASSIVE_IDS, MAX_PASSIVES,
    EVOLUTIONS, MUTATORS, MUTATOR_IDS, HEROES, HERO_IDS, POWERS, POWER_IDS, ATTACK_IDS, SHOP_SELF, SHOP_ATTACK, STREAK_ATTACKS, SCORE, NO_HIT, shopFor, xpFor, own, Arena,
  };
});
