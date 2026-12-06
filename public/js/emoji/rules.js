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
  // 🖥️ Big Screen mode: the Party game on a field as wide as a widescreen, so your fight is the whole screen.
  // The field and its strip together are 16:9; the shop sits in the middle of the strip, your hearts and kit either
  // side of it. Height is unchanged (bullets take as long to reach you), so the width is filled in: more enemies
  // (`spawn`), and whatever covers the whole field (rain, meteors, a storm) keeps the same density (see fill()).
  const WIDE_FIELD = { w: 1744, h: FIELD.h };
  const WIDE_AREA = { w: WIDE_FIELD.w, h: WIDE_FIELD.h + DOCK_H };
  const WIDE = {
    spawn: 2, // enemies on screen at once (and in a group), times this
    hunt: 1, // ...but the ones that come for you (HUNTERS), only this many times: wherever they start, they all end up
    // where you are, so twice as many of them was twice the danger (robot runs: about a fifth fewer hits in their waves)
    hearts: 1, // hearts more to start with (robot runs: even with the field's quirks fixed, many fewer won than in Party)
    shopW: 150, // each shop item's width (the shop is centred in the strip)
    sway: 420, // how far a swaying boss strays from the middle, at most
    swayRate: 1.75, // ...and it sways this much slower (as quick across the screen as on the normal field)
    hop: 400, // how far a hopping boss hops, at most
    leash: 0.6, // the Sweaty Aubergine turns back your way once it is this many normal fields' widths from you
    finalHp: 0.85, // ...and has this much of its health (you can't keep under it as much: robot runs, its fight lasted
    // as long as in Party, and as many won it)
    cards: 1.35, // the break's upgrade cards, this much bigger
    // a butterfly squadron forms up above you (not over the middle of the wide screen, which had them diving at you from
    // far off), or, called by Lady Bugzilla, flies along with her; and a diving butterfly swings sideways at most this
    // fast (500 on the normal field). Robot runs: her fight knocked out 9% here and 4% on the normal field; now 4%
    dive: 320,
  };
  // enemies that come for you (chase you, dive or aim at you), rather than fill the field
  const HUNTERS = new Set(['ghost', 'aub', 'bee', 'butterfly', 'ufo', 'snowman']);
  const PLAYER ={ r: 14, size: 58, hearts: 4, maxHearts: 8 };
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
    bee: { icon: '🐝', desc: "Hovers, shows a yellow line, then dives along it", hp: 2, r: 16, size: 40, pts: 15, xp: 2 },
    // the arcade gang (the Extended stages): Galaga-style swoopers, mines that burst, rocks that split
    butterfly: { icon: '🦋', desc: 'Swoops in with its squadron, waits in formation, then dives at you', hp: 2, r: 17, size: 42, pts: 20, xp: 2 },
    mine: { icon: '🧿', desc: 'Drifts down and bursts into a ring of bullets when it dies: shoot it from afar', hp: 3, r: 18, size: 42, pts: 25, xp: 2 },
    rock: { icon: '🌑', desc: 'A big space rock that splits in two when you break it', hp: 6, r: 30, size: 72, pts: 30, xp: 3 },
    // the deep (Deep Dive): a puffer that bursts if you let it, a squid that shocks, a sea serpent in pieces
    puffer: { icon: '🐡', desc: 'Puffs up when you come close (a yellow ring), then bursts into spines: pop it first', hp: 4, r: 22, size: 54, pts: 25, xp: 2 },
    squid: { icon: '🦑', desc: 'Swims in spurts; now and then a yellow ring grows round it, then it gives off a shock', hp: 5, r: 21, size: 54, pts: 30, xp: 3 },
    snake: { icon: '🐍', desc: 'A sea serpent in seven pieces: break one in the middle and it swims on as two', hp: 3, r: 17, size: 46, pts: 15, xp: 1 },
    // the snow (Snow Day): a snowman that lobs snowballs, a penguin that belly-slides across, snowflakes that chill
    snowman: { icon: '⛄', desc: 'Stops and lobs snowballs at you: a yellow circle shows where each one lands', hp: 5, r: 22, size: 56, pts: 30, xp: 3 },
    penguin: { icon: '🐧', desc: 'Waddles in from the side, shows a yellow lane, then belly-slides across it', hp: 3, r: 17, size: 44, pts: 20, xp: 2 },
    flake: { icon: '❄️', desc: "Drifts down. It doesn't hurt, but touching one chills you (slower for a moment)", hp: 1, r: 15, size: 38, pts: 5, xp: 1 },
  };
  // 🦑 a squid's shock: how long its yellow ring grows first, and how far the shock reaches
  const SQUID = { warn: 0.8, reach: 92 };
  // ⛄ a lobbed snowball: how long it flies, how far its splat reaches, its icy shards; ❄️ a chill; 🌨️ a blizzard
  // (how far it blows you off your pointer, and how fast the bullets drift with it)
  const SNOW = { lob: 0.95, splat: 40, shards: 6, shardSpd: 150, shardLife: 1.2, chill: 1.6, chillMax: 3, gustPush: 110, gustDrift: 80 };
  // 🐧 a penguin: how long its yellow lane shows, and how fast it slides
  const PENGUIN = { warn: 0.75, speed: 600 };
  const ENEMY_KINDS = Object.keys(ENEMIES);

  const BOSSES = {
    // `rage`: the extra attacks a boss adds once it is down to half its health (ENRAGED!)
    meownicide: { color: '#ffb347', icon: '😼', desc: "Throws yarn, pounces with paws, sends poos. Fish rings when enraged", hat: '👑', name: 'MEOWNICIDE', hp: 70, r: 58, size: 150, move: 'sway', attacks: [['spread', 1.5, { n: 5, spd: 230, icon: '🧶' }], ['aimed', 3.2, { n: 4, spd: 330, icon: '🐾' }], ['summon', 6, { kind: 'poo', n: 2 }]], rage: [['ring', 3.6, { n: 9, spd: 170, icon: '🐟' }]] },
    megabomb: { color: '#ff5a3c', icon: '💣', desc: "Hops about firing rings and dropping bombs", name: 'Mega Bomb', hp: 115, r: 56, size: 140, move: 'hop', attacks: [['ring', 2.1, { n: 14, spd: 190 }], ['bombs', 4.2, { n: 2 }]], rage: [['spread', 2.8, { n: 5, spd: 240 }]] },
    clown: { color: '#ff7ad9', icon: '🤡', desc: "Pies at you, balloon rings, and bees when enraged", name: 'Bonkers', hp: 190, r: 56, size: 140, move: 'sway', attacks: [['aimed', 1.1, { n: 3, spd: 320, icon: '🥧' }], ['ring', 3.2, { n: 10, spd: 170, icon: '🎈' }]], rage: [['summon', 5.5, { kind: 'bee', n: 3 }]] },
    mothership: { color: '#5ee6ff', icon: '🛸', desc: "Sprays shots and beams down invaders", name: 'The Mothership', hp: 280, r: 64, size: 160, move: 'sway', attacks: [['spread', 1.15, { n: 7, spd: 250 }], ['summon', 3.6, { kind: 'invader', n: 3 }]], rage: [['ring', 2.8, { n: 12, spd: 190 }]] },
    octo: { color: '#b06cff', icon: '🐙', desc: "Spins spirals of ink, then germ swarms", name: 'Octo-Doom', hp: 370, r: 60, size: 150, move: 'hop', attacks: [['spiral', 0.11, { arms: 4, spd: 210 }], ['aimed', 2, { n: 5, spd: 290 }]], rage: [['summon', 5, { kind: 'germ', n: 5 }]] },
    // the final boss: a giant aubergine, sweating buckets. It rains 💦 on you and spits out sweaty little aubergines.
    aubergine: { color: '#7fd8ff', icon: '🍆', desc: "Dashes, rains sweat, spits sweaty mini aubergines. Beat it to ascend", name: 'THE SWEATY AUBERGINE', hp: 540, r: 60, size: 180, move: 'dash', final: true, sweat: true, attacks: [['rain', 1.9, { n: 6, spd: 330, icon: '💦', r: 11 }], ['ring', 2.7, { n: 14, spd: 200, icon: '💦', r: 11 }], ['summon', 8, { kind: 'aub', n: 1, life: 9 }]], rage: [['spiral', 0.24, { arms: 3, spd: 220, icon: '💦', r: 10 }]] },
    // the Extended bosses, straight out of the arcades
    bugzilla: { color: '#ff4d6d', icon: '🐞', desc: 'Calls butterfly squadrons, throws petals, and grabs you with a tractor beam', name: 'LADY BUGZILLA', hp: 230, r: 58, size: 150, move: 'sway', attacks: [['spread', 1.7, { n: 6, spd: 240, icon: '🌸' }], ['summon', 6.5, { kind: 'butterfly', n: 5 }], ['tractor', 8, { dur: 2.4 }]], rage: [['ring', 3, { n: 12, spd: 180, icon: '🌸' }]] },
    watcher: { color: '#ffe14d', icon: '👁️', desc: 'Stares lasers at you (a yellow line shows where first), cries rings of tears and drops mines', name: 'THE WATCHER', hp: 400, r: 60, size: 150, move: 'hop', attacks: [['laser', 3.4, { n: 1 }], ['ring', 2.4, { n: 10, spd: 200, icon: '💧' }], ['summon', 7, { kind: 'mine', n: 2 }]], rage: [['laser', 3.2, { n: 3, spread: 0.34 }]] },
    // the deep: a shark that lunges (a yellow line first), spits teeth and sends bubbles up from below
    shark: { color: '#5ec8ff', icon: '🦈', desc: 'Lunges at you (a yellow line shows where), spits teeth, and sends bubbles up from below (yellow arrows first)', name: 'THE FIN-ISHER', hp: 330, r: 62, size: 165, move: 'sway', attacks: [['aimed', 1.8, { n: 3, spd: 320, icon: '🦷' }], ['rise', 3.4, { n: 7, spd: 230 }], ['summon', 7.5, { kind: 'puffer', n: 2 }]], rage: [['lunge', 4.4, { warn: 0.8 }]] },
    // the snow: a mammoth that stomps about, lobs snowballs, rolls avalanches and, once angry, blows a blizzard
    mammoth: { color: '#bfe6ff', icon: '🦣', desc: 'Lobs snowballs (yellow circles show where), rolls avalanches down (yellow arrows first) and, when angry, blows a blizzard that pushes you sideways', name: 'THE WOOLLY BULLY', hp: 440, r: 64, size: 170, move: 'hop', attacks: [['aimed', 2, { n: 3, spd: 310, icon: '🧊' }], ['lob', 3, { n: 3 }], ['avalanche', 4.6, { n: 6, spd: 190 }]], rage: [['gust', 7, { dur: 2.6 }], ['summon', 8, { kind: 'penguin', n: 2 }]] },
    dragoon: { color: '#ff7a1c', icon: '🐉', desc: 'Sweeps fire across the sky and calls down meteors', name: 'DRAGOON', hp: 560, r: 64, size: 170, move: 'sway', attacks: [['sweep', 4, { n: 16, spd: 290, icon: '🔥', arc: 1.6 }], ['rain', 2.8, { n: 7, spd: 300, icon: '☄️', r: 13 }], ['aimed', 2.2, { n: 4, spd: 340, icon: '🔥' }]], rage: [['spiral', 0.2, { arms: 2, spd: 240, icon: '🔥', r: 11 }]] },
  };

  // Six rounds; each ends with its boss. `spawns`: kind -> [seconds between, how many at most at once, group size]
  const ROUNDS = [
    { name: 'Warm-up', music: 'wave', boss: 'meownicide', wave: 32, spawns: { poo: [2.4, 5, 1], germ: [1.5, 99, 2] } },
    { name: 'Stinky Skies', music: 'funk', boss: 'megabomb', wave: 34, spawns: { poo: [2, 6, 1], germ: [1.15, 99, 3], ghost: [4.5, 3, 1], bomb: [6.5, 2, 1] } },
    { name: 'Invasion', music: 'chip', boss: 'clown', wave: 36, spawns: { poo: [1.8, 6, 1], germ: [0.95, 99, 3], invader: [5.5, 10, 5], ghost: [3.2, 5, 1], bomb: [5, 2, 1], bee: [8, 2, 1] } },
    { name: 'Aubergine Mode', music: 'dark', boss: 'mothership', wave: 38, spawns: { poo: [1.6, 7, 1], germ: [0.85, 99, 4], invader: [4.6, 12, 6], ufo: [9, 1, 1], ghost: [2.7, 6, 1], aub: [14, 1, 1], bomb: [4.5, 3, 1], bee: [6, 4, 2] } },
    { name: 'Maximum Chaos', music: 'chaos', boss: 'octo', wave: 38, spawns: { poo: [1.4, 8, 1], germ: [0.7, 99, 4], invader: [4, 14, 6], ufo: [7, 2, 1], ghost: [2.2, 8, 1], aub: [11, 2, 1], bomb: [3.8, 3, 1], bee: [5, 5, 3] } },
    { name: 'The Final Aubergine', music: 'dark', boss: 'aubergine', wave: 28, spawns: { poo: [1.5, 8, 1], germ: [0.7, 99, 4], ghost: [2.2, 8, 1], invader: [4.5, 12, 6], bomb: [3.6, 4, 1], bee: [5, 4, 2] } },
    // Extended only (played in between the others; `tier` is how hard they are meant to be)
    { name: 'Butterfly Swarm', music: 'chip', tier: 2, boss: 'bugzilla', wave: 36, spawns: { germ: [1.2, 99, 3], butterfly: [5.5, 12, 5], poo: [2.4, 5, 1], bee: [9, 2, 1] } },
    { name: 'Asteroid Belt', music: 'space', tier: 4, boss: 'watcher', wave: 38, spawns: { rock: [3.4, 6, 1], mine: [4.6, 4, 1], germ: [1, 99, 3], ufo: [9, 1, 1], butterfly: [8, 10, 5] } },
    { name: 'Solar Storm', music: 'rock', tier: 6, boss: 'dragoon', wave: 38, spawns: { poo: [1.7, 7, 1], germ: [0.8, 99, 4], butterfly: [6, 12, 6], mine: [4.2, 5, 1], rock: [4.4, 5, 1], bee: [6, 4, 2], ghost: [3.2, 5, 1] } },
    // the deep (Party only: it turns up in the shuffled middle of a game)
    { name: 'Deep Dive', music: 'sea', tier: 3, boss: 'shark', wave: 36, spawns: { puffer: [3, 5, 1], squid: [4.4, 3, 1], snake: [9, 7, 1], germ: [1.1, 99, 3] } },
    // the snow (Party only, in the shuffled middle too)
    { name: 'Snow Day', music: 'snow', tier: 3, boss: 'mammoth', wave: 36, spawns: { snowman: [3.1, 4, 1], penguin: [2.5, 4, 1], flake: [0.95, 99, 3], germ: [1, 99, 3] } },
  ];

  // How hard a round is: Quick and Full go by which round it is (as they always have); Extended keeps climbing, one
  // step per round played, so its later rounds (with nine rounds of upgrades behind you) get properly tough.
  function tierFor(rounds, idx) {
    const n = rounds ? rounds.length : 0;
    if (!n) return 0;
    const i = Math.max(0, Math.min(n - 1, idx | 0));
    return n === 3 ? [0, 2, 3][i] : i; // (Quick jumps ahead, though not to the top; Full and Extended climb a step a round)
  }

  // ---------------------------------------------------------------------------
  // Procedural games. Every match gets a seed; the order of the stages, every wave's enemies and surprise events,
  // every boss's attacks and twists, the look and the music all come from it. So no two games are the same, but
  // everybody in a match (robots included) plays the very same game.
  // ---------------------------------------------------------------------------
  function rng32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // (a proper hash, so seeds next to each other give completely different games)
  function mix(a, b) {
    let h = ((a >>> 0) ^ Math.imul((b >>> 0) + 0x9e3779b9, 0x85ebca6b)) >>> 0;
    h ^= h >>> 16;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
  }

  // Warm-up always opens and the Sweaty Aubergine always closes; the stages in between are drawn and shuffled
  const MIDDLE = [1, 2, 3, 4, 6, 7, 8, 9, 10];
  function stageOrder(seed, count) {
    const r = rng32(mix(seed, 7));
    const mid = [...MIDDLE];
    for (let i = mid.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [mid[i], mid[j]] = [mid[j], mid[i]];
    }
    return [0, ...mid.slice(0, Math.max(0, count - 2)), 5];
  }

  // what each stage always brings, the usual rates (seconds between, most at once, group), and how far into a
  // game an enemy can turn up uninvited
  const ROSTERS = { 0: ['poo', 'germ'], 1: ['poo', 'bomb', 'ghost'], 2: ['invader', 'germ'], 3: ['aub', 'ghost', 'poo'], 4: ['germ', 'invader', 'bomb'], 5: ['poo', 'ghost', 'bee'], 6: ['butterfly', 'germ'], 7: ['rock', 'mine'], 8: ['rock', 'butterfly', 'bomb'], 9: ['puffer', 'squid', 'snake'], 10: ['snowman', 'penguin', 'flake'] };
  const SPAWN_BASE = { poo: [2, 6, 1], germ: [1.3, 99, 2], ghost: [4, 4, 1], bomb: [6, 2, 1], butterfly: [6, 10, 5], invader: [5.5, 10, 5], bee: [8, 3, 1], rock: [3.8, 5, 1], mine: [5, 4, 1], ufo: [9, 1, 1], aub: [14, 1, 1], puffer: [3.6, 5, 1], squid: [4.8, 3, 1], snake: [10, 7, 1], snowman: [3.8, 4, 1], penguin: [3.2, 3, 1], flake: [1.2, 99, 3] };
  const ENEMY_MIN_TIER = { poo: 0, germ: 0, ghost: 1, bomb: 1, butterfly: 1, invader: 2, bee: 2, rock: 2, mine: 3, ufo: 3, aub: 4, puffer: 1, squid: 2, snake: 3, snowman: 2, penguin: 1, flake: 1 };

  // surprise events in the middle of a wave
  const EVENTS = {
    storm: { icon: '🦠', name: 'GERM STORM', desc: 'Germs pour down from the sky', min: 0 },
    hands: { icon: '👋', name: 'HIGH FIVE RAIN', desc: 'Hands everywhere: points, coins and healing', good: true, min: 0 },
    coins: { icon: '🪙', name: 'COIN RAIN', desc: 'Coins shower down', good: true, min: 0 },
    gifts: { icon: '🎁', name: 'GIFT DROP', desc: 'Three power-ups fall from the sky', good: true, min: 1 },
    golden: { icon: '👑', name: 'GOLDEN HOUR', desc: 'Golden elites everywhere for a while: big points', good: true, min: 1 },
    squadron: { icon: '🦋', name: 'SQUADRON!', desc: 'Two butterfly squadrons swoop in', min: 1 },
    bombs: { icon: '💣', name: 'BOMB DROP', desc: 'Four bombs land around you', min: 1 },
    meteors: { icon: '☄️', name: 'METEOR SHOWER', desc: 'Meteors rain down (with gaps to slip through)', min: 2 },
    rockslide: { icon: '🌑', name: 'ROCK SLIDE', desc: 'Big rocks tumble in', min: 2 },
    invaders: { icon: '👾', name: 'INVADERS!', desc: 'Two rows of invaders march in', min: 2 },
    blackout: { icon: '🔦', name: 'LIGHTS OUT', desc: 'For a few seconds you can only see near yourself', min: 4 },
    // (`stage`: a surprise only that stage has)
    blizzard: { icon: '🌨️', name: 'BLIZZARD', desc: 'The wind blows you (and the bullets) sideways for a while', min: 0, stage: 10 },
    shrine: { icon: '⛩️', name: 'SHRINE', desc: 'A shrine appears: hover over it to pay coins for a blessing (a relic, gifts, a heal... or nothing)', good: true, min: 1 },
  };

  // boss twists: every game each boss gets a few of these (the warm-up boss gets a gentle one at most)
  const BOSS_MODS = {
    swift: { icon: '⚡', name: 'Swift', desc: 'Moves and attacks faster', speed: 1.3, hp: 0.9, gentle: true },
    giant: { icon: '🍄', name: 'Giant', desc: 'Huge, tougher and a little slower', size: 1.35, hp: 1.35, speed: 0.88, gentle: true },
    tiny: { icon: '🐜', name: 'Tiny', desc: 'Small, quick and hard to hit', size: 0.7, hp: 0.8, speed: 1.2, gentle: true },
    spinner: { icon: '🌪️', name: 'Spinning', desc: 'Sprays a spiral of bullets', gentle: true },
    summoner: { icon: '🥚', name: 'Summoner', desc: 'Keeps calling for backup', gentle: true },
    blink: { icon: '🌀', name: 'Blinking', desc: 'Teleports around the sky', gentle: true },
    shadow: { icon: '👤', name: 'Shadow', desc: 'Fades in and out of sight', gentle: true },
    shielded: { icon: '🛡️', name: 'Shielded', desc: 'Now and then a bubble makes it untouchable' },
    explosive: { icon: '💥', name: 'Explosive', desc: 'Its shots burst into three' },
    sniper: { icon: '🎯', name: 'Sniper', desc: 'Fires lasers (a yellow line shows where first)' },
    berserk: { icon: '💢', name: 'Berserk', desc: 'Gets angry early and fights even faster' },
    regen: { icon: '💚', name: 'Regenerating', desc: 'Heals itself if you stop hitting it' },
    frost: { icon: '🧊', name: 'Frosty', desc: 'Its shots slow you down' },
    magnetic: { icon: '🧲', name: 'Magnetic', desc: 'Pulls you towards it' },
  };

  // what each boss can throw instead (bullet looks), and attacks it can swap in
  const BOSS_ALTS = {
    meownicide: { icons: ['🧶', '🐟', '🐭', '🐾'], alt: [['ring', 2.8, { n: 10, spd: 180, icon: '🐟' }], ['rain', 3.2, { n: 5, spd: 280, icon: '🐾' }], ['sweep', 4, { n: 10, spd: 240, icon: '🧶', arc: 1.2 }]] },
    megabomb: { icons: ['💣', '🧨'], alt: [['rain', 3, { n: 6, spd: 300, icon: '🧨' }], ['aimed', 2.4, { n: 4, spd: 320 }]] },
    clown: { icons: ['🥧', '🎈', '🃏', '🤹'], alt: [['sweep', 3.6, { n: 12, spd: 260, icon: '🎈', arc: 1.4 }], ['spiral', 0.2, { arms: 3, spd: 200, icon: '🃏' }]] },
    mothership: { icons: [], alt: [['laser', 4, { n: 1 }], ['ring', 2.6, { n: 14, spd: 190 }]] },
    octo: { icons: ['💧', '🐚'], alt: [['ring', 2.4, { n: 12, spd: 190, icon: '💧' }], ['summon', 5, { kind: 'ghost', n: 2 }]] },
    aubergine: { icons: ['💦', '💧'], alt: [['sweep', 3.8, { n: 14, spd: 280, icon: '💦', arc: 1.6 }], ['laser', 4.2, { n: 2, spread: 0.5 }]] },
    bugzilla: { icons: ['🌸', '🌼', '🐞'], alt: [['rain', 3, { n: 6, spd: 260, icon: '🌸' }], ['aimed', 2, { n: 4, spd: 320, icon: '🐞' }]] },
    watcher: { icons: ['💧'], alt: [['spiral', 0.2, { arms: 3, spd: 200, icon: '💧' }], ['spread', 1.8, { n: 7, spd: 240, icon: '💧' }]] },
    mammoth: { icons: ['🧊'], alt: [['rain', 3, { n: 7, spd: 260, icon: '🧊', r: 11 }], ['ring', 2.6, { n: 12, spd: 180, icon: '🧊' }]] },
    dragoon: { icons: ['🔥', '☄️'], alt: [['ring', 2.4, { n: 14, spd: 220, icon: '🔥' }], ['laser', 3.6, { n: 1, w: 40 }]] },
  };

  function tweakAttack(r, [kind, every, o], icon) {
    const t = { ...o };
    if (t.n && !['summon', 'laser', 'bombs'].includes(kind)) t.n = Math.max(2, t.n + Math.floor(r() * 3) - 1);
    if (t.spd) t.spd = Math.round(t.spd * (0.92 + r() * 0.18));
    if (t.arms && r() < 0.3) t.arms += 1;
    if (t.icon) t.icon = icon(t.icon);
    return [kind, +(every * (0.88 + r() * 0.24)).toFixed(2), t];
  }

  function planBoss(r, id, tier, roster) {
    const def = BOSSES[id];
    const alts = BOSS_ALTS[id] || {};
    const icon = (ic) => (alts.icons && alts.icons.length && r() < 0.5 ? alts.icons[Math.floor(r() * alts.icons.length)] : ic);
    const attacks = def.attacks.map((a) => tweakAttack(r, a, icon));
    // usually one of its moves is swapped for another
    if (tier >= 1 && alts.alt && alts.alt.length && r() < 0.65) {
      const slots = attacks.map((a, i) => (a[0] === 'summon' ? -1 : i)).filter((i) => i >= 0);
      if (slots.length) attacks[slots[Math.floor(r() * slots.length)]] = tweakAttack(r, alts.alt[Math.floor(r() * alts.alt.length)], icon);
    }
    const rage = (def.rage || []).map((a) => tweakAttack(r, a, icon));
    // its twists for this game
    const n = def.final ? 2 + (tier >= 7 ? 1 : 0) : tier === 0 ? (r() < 0.6 ? 1 : 0) : tier < 4 ? 1 : 2;
    const pool = Object.keys(BOSS_MODS).filter((m) => tier > 0 || BOSS_MODS[m].gentle);
    const mods = [];
    while (mods.length < n && pool.length) {
      const m = pool.splice(Math.floor(r() * pool.length), 1)[0];
      if ((m === 'giant' && mods.includes('tiny')) || (m === 'tiny' && mods.includes('giant'))) continue;
      mods.push(m);
    }
    const light = roster.filter((k) => ['poo', 'germ', 'ghost', 'bee', 'butterfly'].includes(k));
    for (const m of mods) {
      if (m === 'summoner') attacks.push(['summon', 5.5, { kind: light.length ? light[Math.floor(r() * light.length)] : 'germ', n: 3 }]);
      if (m === 'sniper') attacks.push(['laser', 4.6, { n: 1 }]);
      if (m === 'spinner') attacks.push(['spiral', 0.24, { arms: 2, spd: 200 }]);
    }
    return { id, attacks, rage, mods };
  }

  // the whole plan for one round of one game
  function planRound(seed, idx, stage, tier) {
    const r = rng32(mix(seed >>> 0, idx * 131 + stage * 17 + 1));
    const base = ROUNDS[stage];
    // the enemies: the stage's own, plus a few more the further into the game you are
    const kinds = [...ROSTERS[stage]];
    const want = Math.min(7, 2 + Math.floor(tier * 0.6) + (r() < 0.4 ? 1 : 0));
    const pool = Object.keys(SPAWN_BASE).filter((k) => !kinds.includes(k) && ENEMY_MIN_TIER[k] <= tier);
    while (kinds.length < want && pool.length) kinds.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    const f = Math.max(0.47, 1.15 - tier * 0.066);
    const spawns = {};
    for (const k of kinds) {
      const [every, max, group] = SPAWN_BASE[k];
      const early = ENEMY_MIN_TIER[k] > tier ? 1.6 : 1; // (a stage's own tough enemy, met early: rarer)
      spawns[k] = [+(every * f * early * (0.85 + r() * 0.3)).toFixed(2), max === 99 ? 99 : max + Math.floor(tier / 2), k === 'germ' ? Math.min(5, group + Math.floor(tier / 2)) : group];
    }
    const wave = base.wave + Math.floor(r() * 7) - 3;
    // surprise events, spread through the wave
    const nEv = tier === 0 ? 1 : tier < 4 ? 2 : 3;
    const evPool = Object.keys(EVENTS).filter((id) => EVENTS[id].min <= tier && (EVENTS[id].stage == null || EVENTS[id].stage === stage));
    const happenings = [];
    for (let i = 0; i < nEv && evPool.length; i++) {
      const id = evPool.splice(Math.floor(r() * evPool.length), 1)[0];
      happenings.push({ id, at: +(wave * (0.18 + (0.62 * (i + r() * 0.8)) / nEv)).toFixed(1) });
    }
    const boss = planBoss(r, base.boss, tier, kinds);
    // the look and the music shift a little every game
    const look = { hue: Math.round((r() - 0.5) * 70), weather: r(), decor: Math.floor(r() * 4) };
    const music = { key: Math.floor(r() * 6) - 2, bpm: Math.floor(r() * 15) - 6, prog: Math.floor(r() * 4), seed: Math.floor(r() * 1e6) };
    return { stage, tier, wave, spawns, happenings, boss, look, music };
  }

  // the classic, hand-made round (when there is no seed: tests, and anything older)
  function classicPlan(stage, tier = stage) {
    const def = BOSSES[ROUNDS[stage].boss];
    return { stage, tier, wave: ROUNDS[stage].wave, spawns: ROUNDS[stage].spawns, happenings: [], boss: { id: ROUNDS[stage].boss, attacks: def.attacks, rage: def.rage || [], mods: [] }, look: null, music: null };
  }

  // (Nightmare) the same hand-made round, but its boss fires thicker patterns, more often, plus its extra attack
  function nightmarePlan(stage, tier = stage) {
    const plan = classicPlan(stage, tier);
    const thicker = ([kind, every, o]) => {
      const t = { ...o };
      // (a chasing aubergine gives up sooner: you cannot shoot down, so it is there to keep you moving, not to kill)
      if (kind === 'summon' && t.kind === 'aub') t.life = NIGHTMARE.chaserLife;
      if (t.n && ['spread', 'aimed', 'rain'].includes(kind)) t.n += 2;
      if (t.n && ['ring', 'sweep'].includes(kind)) t.n = Math.round(t.n * 1.4);
      // (its helpers still come at the usual pace: a swarm of chasers is not a pattern you can learn)
      return [kind, kind === 'summon' ? every : +(every / NIGHTMARE.bossRate).toFixed(2), t];
    };
    const extra = NIGHTMARE_ATTACKS[plan.boss.id];
    plan.boss = { ...plan.boss, attacks: [...plan.boss.attacks.map(thicker), ...(extra ? [extra] : [])], rage: plan.boss.rage.map(thicker) };
    return plan;
  }

  // Weapons fire by themselves; you collect them and level them up (5 levels each, 4 weapons at most)
  const WEAPONS = {
    beam: { icon: '✨', name: 'Smile Beam', max: 5, text: ['A beam of pure joy', 'Two beams', 'Faster beams', 'Three beams', 'Beams pierce'] },
    spread: { icon: '🌟', name: 'Star Spread', max: 5, text: ['A fan of 3 stars', 'Faster fans', 'A fan of 5', 'Faster again', 'A fan of 7'] },
    orbit: { icon: '🪐', name: 'Orbiters', max: 5, text: ['2 planets circle you', '3 planets', '4 planets, wider', '5 planets', '6 planets, faster'] },
    zap: { icon: '⚡', name: 'Zapper', max: 5, text: ['Lightning jumps 2 enemies', '3 jumps', '4 jumps, faster', '5 jumps', '6 jumps, harder'] },
    garlic: { icon: '🧄', name: 'Garlic', max: 5, text: ['A stinky aura hurts', 'Bigger aura', 'Stronger aura', 'Bigger again', 'Huge and strong'] },
    hearts: { icon: '💘', name: 'Love Missiles', max: 5, text: ['A homing heart', 'Faster hearts', 'Two hearts', 'Faster again', 'Three hearts'] },
    // arcade classics: options that trail you, a laser straight up, rockets that blow up
    wingmen: { icon: '🛩️', name: 'Wingmen', max: 5, text: ['A little plane follows you and shoots', 'Two planes', 'They shoot faster', 'Three planes', 'Four planes'] },
    rainbow: { icon: '🌈', name: 'Rainbow Laser', max: 5, text: ['A thin laser straight up', 'Wider', 'Stronger', 'Wider again', 'Huge and strong'] },
    rockets: { icon: '🧨', name: 'Firecrackers', max: 5, text: ['A rocket that explodes', 'Faster rockets', 'Two rockets', 'Bigger blasts', 'Three rockets'] },
    // the gun range (user: "more weapons and gun guns ... with good sound design to make it satisfying", "maybe a charge
    // attacks sniper lazer"): a shotgun, a sniper laser, a charge cannon and a minigun, each with its own big sound
    blaster: { icon: '🔫', name: 'Blaster', max: 5, text: ['A shotgun blast up close: shoves enemies back', 'Pumps faster', 'A blast of 7', 'Wider and faster', 'A blast of 9 that pierces'] },
    scope: { icon: '🔭', name: 'Sniper Laser', max: 5, text: ['Locks on, then one laser shot through everything', 'Harder shots', 'Locks on faster', 'Harder again', 'A wider laser, faster'] },
    moon: { icon: '🌕', name: 'Moon Cannon', max: 5, text: ['Charges up a full moon, then fires it through everything', 'Charges faster', 'A bigger moon', 'Charges faster again', 'A huge moon, a huge blast'] },
    popcorn: { icon: '🍿', name: 'Popcorn Gatling', max: 5, text: ['A minigun: bursts of popping corn', 'Longer bursts', 'Faster popping', 'Two barrels', 'Kernels pop into bits'] },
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
    wingmen: { with: 'streak', icon: '✈️', name: 'Squadron', text: 'Five jets, triple shots' },
    rainbow: { with: 'luck', icon: '🦄', name: 'Double Rainbow', text: 'Two huge rainbow lasers' },
    rockets: { with: 'bombbag', icon: '🎆', name: 'Fireworks Show', text: 'Rockets burst into a shower of sparks' },
    blaster: { with: 'zoom', icon: '🌊', name: 'Tidal Blaster', text: '14 pellets that pierce and wash enemies away' },
    scope: { with: 'luck', icon: '💠', name: 'Hyper Scope', text: 'Locks onto three at once, every shot a crit' },
    moon: { with: 'might', icon: '🌞', name: 'Sun Cannon', text: 'Charges twice as fast: a huge sun, a huge blast' },
    popcorn: { with: 'streak', icon: '🌽', name: 'Corn Storm', text: 'Never stops: three barrels, every kernel pops' },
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
    bombbag: { icon: '🎒', name: 'Bomb Bag', max: 3, text: '+1 smart bomb every round' },
    zoom: { icon: '👟', name: 'Zoomies', max: 3, text: 'Follow the pointer faster' },
  };
  const PASSIVE_IDS = Object.keys(PASSIVES);
  const MAX_PASSIVES = 5;

  // Heroes: who you play. Each starts with its own weapon, has its own hearts, and has a special ability
  // (right-click, or E) that recharges.
  const HEROES = {
    classic: { icon: '😀', name: 'Smiley', weapon: 'beam', hearts: 5, special: { icon: '👋', name: 'High Five Frenzy', cd: 20, text: 'Hands rain down: high-five them all' } },
    wizard: { icon: '🧙', name: 'Wizard', weapon: 'zap', hearts: 3, might: 0.15, special: { icon: '☄️', name: 'Meteor Storm', cd: 18, text: 'Meteors hit everything on screen' } },
    knight: { icon: '🤺', name: 'Knight', weapon: 'orbit', also: 'beam', hearts: 5, special: { icon: '🛡️', name: 'Bulwark', cd: 16, text: '3 seconds untouchable, and a shockwave' } },
    archer: { icon: '🧝', name: 'Archer', weapon: 'spread', hearts: 4, rate: 0.2, special: { icon: '🏹', name: 'Arrow Volley', cd: 14, text: 'A storm of piercing arrows' } },
    ninja: { icon: '🥷', name: 'Ninja', weapon: 'beam', hearts: 4, rate: 0.15, special: { icon: '💨', name: 'Shadow Step', cd: 8, text: 'Blink to the pointer, wiping bullets around you' } },
    angel: { icon: '😇', name: 'Angel', weapon: 'hearts', hearts: 4, special: { icon: '✨', name: 'Blessing', cd: 36, text: 'Heal a heart (or a shield, if you have them all)' } },
    vampire: { icon: '🧛', name: 'Vampire', weapon: 'beam', hearts: 4, lifesteal: 45, special: { icon: '🦇', name: 'Bat Swarm', cd: 15, text: 'Ten bats hunt down enemies' } },
    super: { icon: '🦸', name: 'Super', weapon: 'garlic', also: 'beam', hearts: 4, special: { icon: '💥', name: 'Super Punch', cd: 12, text: 'Punch a hole straight up the screen' } },
    robo: { icon: '🤖', name: 'Robo', weapon: 'wingmen', hearts: 4, special: { icon: '🔆', name: 'Wave Cannon', cd: 16, text: 'A giant beam melts everything above you' } },
    alien: { icon: '👽', name: 'Alien', weapon: 'rockets', hearts: 4, special: { icon: '🌀', name: 'Time Warp', cd: 22, text: 'Everything but you slows right down for 4 s' } },
    cowboy: { icon: '🤠', name: 'Cowboy', weapon: 'blaster', hearts: 4, special: { icon: '🕛', name: 'High Noon', cd: 16, text: 'Six sights lock on, then six shots ring out' } },
    astro: { icon: '🧑‍🚀', name: 'Astronaut', weapon: 'moon', hearts: 4, special: { icon: '🌝', name: 'Moonrise', cd: 14, text: 'A giant moon rolls up the whole screen' } },
  };
  const HERO_IDS = Object.keys(HEROES);
  // (the Cowboy's High Noon) the sights close in for `aim` s, then a shot every `gap` s
  const NOON = { aim: 0.45, gap: 0.08, dmg: 10, half: 9 };
  // (the Zapper) how far its lightning reaches up to a boss from you, and the extra damage each jump left adds there
  const ZAP_BOSS_REACH = 600;
  const ZAP_BOSS_PER_JUMP = 0.75;
  // (🧄 Garlic) the aura hurts everything inside it every `tick` s; its radius is `r0` + `rL` a level (×1.6 evolved)
  const GARLIC = { tick: 0.35, r0: 78, rL: 16 };
  // (🍿 the Popcorn Gatling) it spins up for `cool` s, then fires a burst for `burst` s (`burst2` from level 2); a kernel's damage (`edmg` evolved)
  const CORN = { cool: 0.9, burst: 1.4, burst2: 1.9, dmg: 0.85, edmg: 1 };
  // (🛩️ Wingmen) each plane fires every `gap` s (`gap3` from level 3, `egap` evolved), a shot's damage (`edmg` evolved)
  const WING = { gap: 0.34, gap3: 0.26, egap: 0.2, dmg: 1.15, edmg: 1.6 };
  // (Love Missiles) a heart's damage and the seconds between volleys (levels 1, 2-3, 4-5; evolved). Homing hearts
  // never miss, so they come slower than an aimed gun's shots
  const LOVE = { dmg: 2.4, evoDmg: 3.5, cd: [1.2, 1.0, 0.85], evoCd: 0.72 };
  const ECLIPSE_REACH = 110; // (the Eclipse synergy) how far round the moon it pulls enemies in

  // Mutators: one twist for the whole match, the same for everybody (picked at random unless the host chooses)
  const MUTATORS = {
    gold: { icon: '💰', name: 'Gold Rush', text: 'Double coins' },
    gifts: { icon: '🎁', name: 'Gift Party', text: 'Power-ups everywhere' },
    glass: { icon: '🩸', name: 'Glass Cannon', text: 'One heart less, +30% damage' },
    poo: { icon: '💩', name: 'Poo Party', text: 'Extra poos, double poo points' },
    giants: { icon: '🐘', name: 'Big Bosses', text: 'Tougher bosses, double boss points', bossHp: 1.1 },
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
    smart: { icon: '🎇', desc: 'One more smart bomb (press X): clears every bullet and blasts everything', name: 'Smart Bomb', attack: false },
    // the lucky ones: only from a 🎁 (never in the shop), and far likelier the further behind you are
    jackpot: { icon: '💰', desc: 'A shower of coins', name: 'Jackpot', attack: false, lucky: true },
    burger: { icon: '🍔', desc: 'Grow huge for 6 s: squash everything you touch, nothing can hurt you', name: 'Mega Burger', attack: false, dur: 6, lucky: true, big: true },
    unicorn: { icon: '🦄', desc: 'Rainbow power for 6 s: nothing can hurt you, you shoot almost twice as fast and burn what you touch', name: 'Rainbow Rush', attack: false, dur: 6, lucky: true, big: true },
    thunder: { icon: '⚡', desc: 'Lightning strikes whoever is in 1st place (they can dodge it)', name: 'Thunderbolt', attack: true, leader: true, lucky: true, big: true },
  };
  const POWER_IDS = Object.keys(POWERS);
  const ATTACK_IDS = POWER_IDS.filter((k) => POWERS[k].attack);

  // 🛟 The Warm-up (always the first round) is for warming up: nobody is knocked out in it (user: "you shouldnt die").
  // A hit that would take your last heart is caught instead (SAVED!: it still costs your multiplier and your streak),
  // and when the Warm-up is over you go into the next round with every heart back. Not in Nightmare.
  const WARMUP = { inv: 2.5, room: 220 };

  // The lucky boxes (🎁): a box spins like a slot machine before it shows what you got, and the further behind you
  // are, the luckier it is (like the item boxes of a kart race: the leader gets coins and shields, the last place
  // gets the big stuff). The luck: 0 = in the lead, 1 = near the front, 2 = behind, 3 = at the back.
  const LUCKY = {
    spin: 1.5, // seconds the box spins
    coins: 20, // in a Jackpot
    giant: 2.6, // how big a Mega Burger makes you
    crushEvery: 0.2, // seconds between squashes, for whatever you are touching
    crush: 8, // the damage of a squash (times your might)
    stomp: 0.004, // a boss you are touching loses this much of its health every squash (2% a second)
    rushRate: 1.8, // Rainbow Rush: your guns
    boltWarn: 1.4, // a Thunderbolt: seconds from the warning to the strike
    boltTrack: 0.8, // (for this long its mark follows you; after that it stays put: move!)
    boltW: 96, // how wide the strike is
  };
  // the weight of each item in a box, by luck [in the lead, near the front, behind, at the back]
  const BOX_ODDS = {
    // for you
    jackpot: [14, 7, 3, 1],
    shield: [12, 8, 5, 2],
    magnet: [6, 4, 2, 1],
    heal: [4, 6, 5, 4],
    overdrive: [6, 6, 5, 3],
    smart: [2, 4, 4, 4],
    nuke: [1, 2, 4, 6],
    unicorn: [1, 2, 5, 9],
    burger: [0, 2, 5, 9],
    // for somebody else (about half of every box, as before; the leader's are the small ones)
    poos: [16, 11, 6, 3],
    bombs: [12, 11, 7, 4],
    swarm: [10, 10, 8, 4],
    slow: [6, 7, 6, 4],
    fog: [6, 7, 7, 5],
    mirror: [2, 6, 7, 5],
    aub: [2, 5, 8, 7],
    thunder: [0, 1, 6, 12],
  };
  // the chance (0 to 1) of each item at a luck
  function boxOdds(luck) {
    const l = clamp(Math.round(luck) || 0, 0, 3);
    const total = Object.values(BOX_ODDS).reduce((s, w) => s + w[l], 0);
    const out = {};
    for (const [id, w] of Object.entries(BOX_ODDS)) if (w[l] > 0) out[id] = w[l] / total;
    return out;
  }
  // an item from a box at a luck (`r`: a random number from 0 to 1)
  function boxItem(luck, r) {
    let left = r;
    let last = null;
    for (const [id, p] of Object.entries(boxOdds(luck))) {
      last = id;
      if ((left -= p) < 0) return id;
    }
    return last;
  }
  // Where somebody stands among the players still in ({ place: 1 is the lead, of: how many, even: all level, as at
  // the start }): players are { id, score, alive }. Players level on points share the better place.
  function standingOf(players, id) {
    const live = players.filter((p) => p.alive || p.id === id);
    const me = live.find((p) => p.id === id);
    if (!me) return null;
    const above = live.filter((p) => p.score > me.score).length;
    const below = live.filter((p) => p.score < me.score).length;
    return { place: above + 1, of: live.length, even: !above && !below };
  }
  // how lucky your boxes are at a standing: by place, and one better when you are down to your last heart
  function luckFor(standing, hearts = 9) {
    let luck = 1;
    if (standing && standing.of > 1 && !standing.even) {
      const f = (standing.place - 1) / (standing.of - 1);
      luck = f <= 0 ? 0 : f < 0.4 ? 1 : f < 0.75 ? 2 : 3;
    }
    if (hearts <= 1) luck += 1;
    return Math.min(3, luck);
  }

  // The shop strip: three things for you, three to throw at somebody else (the ones on sale change every round)
  const SHOP_SELF = { shield: 5, heal: 6, overdrive: 6, smart: 6, magnet: 4, nuke: 10 };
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
  const SCORE = { hand: 50, boss: 500, survive: 100, ko: 300, ascend: 2000, graze: 4, bombBullet: 10 };
  const BOMBS = 2; // smart bombs you get every round (more with the Bomb Bag)

  // Classic mode: the game the way the old arcades played. Everybody flies the same ship (Smiley, with five hearts and
  // the Smile Beam), and that one gun powers up whenever you catch a 🆙: kills fill a bar that drops one (a longer bar every
  // level: `upFirst` kills, then `upStep` more each time), golden elites now and then drop one, and every beaten boss
  // gives one. Level 6 is the Mega Grin, and past it (user: "in classic can you do alot more upgrades to weapons") the
  // ship picks up more guns, like the options of the old shooters, up to MAX POWER at 12 (CLASSIC_EXTRAS; past the Mega
  // Grin each level takes `upLate` more kills, not `upStep`). A hit knocks a level off, but the 🆙 pops out and you
  // can catch it again.
  // No XP, cards, coins, shop, gifts, specials or treasure; the bomb is the only button; the same hand-made stages
  // every time; short breaks.
  const CLASSIC = { hearts: 5, bombs: 3, gunMax: 12, upFirst: 20, upStep: 20, upLate: 30, extraDmg: 0.25, eliteUp: 0.2, upBonus: 500, killPts: 0.75, megaDmg: 1.2, hpPerTier: 0.12, bossHp: 1, tierMax: 5, bossLow: 0.8, bombLock: 0.6 };
  // (Classic) the gun at levels 1..5: one more beam at every level, fanning out wider and wider (seconds between
  // volleys, then each beam's [sideways offset, sideways speed]). Level 6 is the Mega Grin.
  const CLASSIC_GUN = [
    [0.24, [[0, 0]]],
    [0.22, [[-8, 0], [8, 0]]],
    [0.2, [[-12, -70], [0, 0], [12, 70]]],
    [0.19, [[-7, 0], [7, 0], [-16, -120], [16, 120]]],
    [0.17, [[-20, -210], [-10, -90], [0, 0], [10, 90], [20, 210]]],
  ];
  // (Classic) levels 7..12: the Mega Grin, and more guns besides (their weapon levels); what the 🆙 says it brought
  const CLASSIC_EXTRAS = [
    { w: { spread: 1 }, icon: '🌟', name: 'Star Fan' },
    { w: { spread: 1, wingmen: 1 }, icon: '🛩️', name: 'Wingman' },
    { w: { spread: 3, wingmen: 1 }, icon: '🌟', name: 'Wider Fan' },
    { w: { spread: 3, wingmen: 2 }, icon: '🛩️', name: 'Two Wingmen' },
    { w: { spread: 5, wingmen: 3 }, icon: '🛩️', name: 'Three Wingmen' },
    { w: { spread: 5, wingmen: 4 }, icon: '💫', name: 'MAX POWER' },
  ];
  // ★ Power stars (Party and Big Screen; the same user, "and implement in the other game modes too"): a weapon at its
  // top level (or evolved) keeps going on the upgrade cards, ★1 to ★5: every star is `dmg` more damage and `rate` faster
  // firing for that weapon. `w`: how often the card turns up (a level-up of a weapon you have is 3, a new passive 1.5).
  const STARS = { max: 5, dmg: 0.2, rate: 0.06, w: 2 };

  // Nightmare mode 💀: Classic's ship and gun, thrown into a bullet hell. Three hearts and no healing: only a boss beaten
  // without a scratch gives one back. Only the glowing dot in the middle of your face can be hit (`hitR`), so you can
  // slip through gaps that would catch the whole face; a bullet that brushes past your face is a graze, which pays
  // `grazePts`, and every `grazeBomb` grazes earn a bomb (up to `bombMax`). Enemies shoot more often and aim at you, and
  // spit a bullet back when they die (never from right next to you: `revengeNear`). Bosses fire thicker patterns more
  // often (`bossRate`), glow for a moment (`tell`) before each big attack (the Aubergine shows an arrow before each
  // dash: `dashTell`), get angry sooner, and know two more attacks:
  // a stream of shots that follows you, and a ring that stops dead and then shoots at you. Same hand-made stages, in
  // the same order, every game (learn them!), and its own best score.
  const NIGHTMARE = { gunMax: 8, upLate: 30, extraDmg: 0.25, hearts: 3, bombs: 1, bombMax: 3, hitR: 4, grazeR: 30, grazePts: 20, grazeBomb: 40, tell: 0.45, dashTell: 0.5, chaserLife: 6, finalHp: 0.85, foeSpd: 1.1, bossRate: 1.22, rageAt: 0.6, revenge: 170, revengeNear: 130, killPts: 1, flawlessPts: 1000 };
  // (🍆 the last boss, outside Nightmare) its dash winds up for `dashTell` s first, a yellow arrow showing the way
  const FINALE = { dashTell: 0.3 };
  // (Nightmare) the no-hit multiplier climbs faster (it is much harder to stay clean)
  const NIGHTMARE_NO_HIT = [
    [0, 1],
    [6, 1.5],
    [14, 2],
    [24, 3],
    [36, 4],
    [50, 5],
  ];
  // (Nightmare) every boss's extra attack: a stream that follows you, or a ring that stops and then shoots at you
  const NIGHTMARE_ATTACKS = {
    meownicide: ['stream', 4.6, { n: 8, spd: 290, icon: '🐾' }],
    megabomb: ['bloom', 4.4, { n: 12, spd: 150 }],
    clown: ['stream', 3.8, { n: 10, spd: 320, icon: '🥧' }],
    mothership: ['bloom', 4, { n: 16, spd: 160 }],
    octo: ['bloom', 4.2, { n: 14, spd: 170, icon: '💧', r: 10 }],
    aubergine: ['stream', 3.6, { n: 12, spd: 340, icon: '💦', r: 10 }],
    watcher: ['stream', 3.4, { n: 10, spd: 330, icon: '💧' }],
    // (Lady Bugzilla's shooting squadrons and the Dragoon's fire are plenty, three hearts in, on their own)
  };
  // (Nightmare) the attacks a boss winds up first (a spiral is one long stream, and summons, lasers and tractor beams
  // have their own warnings)
  const TOLD = ['spread', 'ring', 'aimed', 'rain', 'sweep', 'stream', 'bloom', 'bombs'];

  // ---- roguelite treasures ----
  // Relics: treasures that last the whole game. A beaten boss drops a chest 🧰 (and shrines ⛩️ grant them): pick 1 of 3.
  const RARITY = {
    common: { name: 'COMMON', color: '#7fd8ff', w: 6 },
    rare: { name: 'RARE', color: '#c77dff', w: 3 },
    legendary: { name: 'LEGENDARY', color: '#ffd23f', w: 1 },
  };
  const RELICS = {
    clover: { icon: '🍀', name: 'Four-Leaf Clover', rarity: 'common', desc: 'Critical hits twice as often' },
    boots: { icon: '🥾', name: 'Rocket Boots', rarity: 'common', desc: 'You move faster' },
    battery: { icon: '🔋', name: 'Battery', rarity: 'common', desc: 'Your special recharges 30% faster' },
    piggy: { icon: '🐷', name: 'Piggy Bank', rarity: 'common', desc: '+6 coins at the start of every round' },
    glove: { icon: '🧤', name: 'Lucky Glove', rarity: 'common', desc: 'Every high five heals' },
    shades: { icon: '🕶️', name: 'Cool Shades', rarity: 'common', desc: 'Near misses pay triple and charge your special more' },
    teddy: { icon: '🧸', name: 'Teddy Bear', rarity: 'rare', desc: '1 hit in 7 does no harm' },
    bone: { icon: '🦴', name: 'Lucky Bone', rarity: 'rare', desc: 'Enemies now and then drop a heart' },
    volcano: { icon: '🌋', name: 'Volcano', rarity: 'rare', desc: 'Enemies erupt in fire when they die' },
    crystal: { icon: '🔮', name: 'Crystal Ball', rarity: 'rare', desc: 'Sabotage sent at you is halved' },
    pong: { icon: '🏓', name: 'Ping Pong', rarity: 'rare', desc: 'A third of the sabotage sent at you bounces to your target' },
    hourglass: { icon: '⏳', name: 'Hourglass', rarity: 'rare', desc: 'Losing a heart slows time down for 3 s' },
    crown: { icon: '👑', name: 'Golden Crown', rarity: 'legendary', desc: 'Every point is worth 25% more' },
    love: { icon: '💖', name: 'Big Love', rarity: 'legendary', desc: '+2 hearts (and room for them), and a full heal' },
    storm: { icon: '⛈️', name: 'Storm Cloud', rarity: 'legendary', desc: 'Lightning strikes an enemy every second' },
    wish: { icon: '🌠', name: 'Wishing Star', rarity: 'legendary', desc: 'Every weapon goes up a level' },
    chick: { icon: '🐣', name: 'Phoenix Egg', rarity: 'legendary', desc: 'Once a game: knocked out? Hatch back with 2 hearts' },
    // the deep's treasure
    donut: { icon: '🍩', name: 'Sprinkle Donut', rarity: 'common', desc: '+1 heart (and room for it)' },
    juice: { icon: '🧃', name: 'Juice Box', rarity: 'common', desc: 'Every boss you beat heals 2 hearts' },
    hedgehog: { icon: '🦔', name: 'Hedgehog', rarity: 'common', desc: 'Losing a heart shoots 16 spines out of you' },
    bullseye: { icon: '🎯', name: 'Bullseye', rarity: 'rare', desc: 'Critical hits do triple damage, not double' },
    tooth: { icon: '🦷', name: 'Shark Tooth', rarity: 'rare', desc: '+15% damage for every heart you are missing' },
    ice: { icon: '🧊', name: 'Ice Cube', rarity: 'rare', desc: 'Every 15th kill freezes everything near it for 2 s' },
    guitar: { icon: '🎸', name: 'Power Chord', rarity: 'legendary', desc: 'Every 6 s a power chord rings out: bullets near you vanish, enemies near you get hit' },
    // the snow's treasure
    scarf: { icon: '🧣', name: 'Woolly Scarf', rarity: 'common', desc: 'A free shield at the start of every round' },
    stocking: { icon: '🧦', name: 'Stocking', rarity: 'common', desc: 'A lucky box spins for you at the start of every round' },
    skates: { icon: '⛸️', name: 'Ice Skates', rarity: 'common', desc: 'You move faster, and nothing can slow you down' },
    bell: { icon: '🔔', name: 'Jingle Bell', rarity: 'rare', desc: 'Every 20th kill rings it: the bullets near you turn into coins' },
    buddy: { icon: '☃️', name: 'Snow Buddy', rarity: 'rare', desc: 'A little snowman rides with you and lobs snowballs at enemies' },
    sleigh: { icon: '🛷', name: 'Sleigh Ride', rarity: 'legendary', desc: 'Every 8 s a sleigh flies over, dropping presents on the enemies below' },
  };
  // 🎸 the Power Chord: how often, how far, how hard
  const CHORD = { every: 6, r: 150, dmg: 8 };
  // ☃️ the Snow Buddy, 🛷 the Sleigh Ride and 🔔 the Jingle Bell
  const BUDDY = { every: 1.4, dmg: 5, r: 52, fly: 0.6 };
  const SLEIGH = { every: 8, cross: 2.4, drops: 5, dmg: 9, r: 64, fly: 0.55, y: 122 };
  const BELL = { every: 20, r: 150 };
  const RELIC_IDS = Object.keys(RELICS);

  // Deals 😈: now and then the break offers a deal in place of a card. Something big, at a price.
  const PACTS = {
    blood: { icon: '🩸', name: 'Blood Deal', good: '+50% damage', bad: '-1 heart for good' },
    greed: { icon: '💸', name: 'Greedy Deal', good: 'Double coins', bad: 'The shop costs 50% more' },
    chaos: { icon: '🎲', name: 'Chaos Deal', good: 'Points ×1.3', bad: 'Enemies 30% tougher' },
    fever: { icon: '🔥', name: 'Fever Deal', good: 'Shoot 30% faster', bad: 'Enemy bullets 15% faster' },
    zombie: { icon: '🧟', name: 'Zombie Deal', good: '+2 hearts now', bad: 'High fives stop healing' },
    void: { icon: '🕳️', name: 'Void Deal', good: 'A legendary relic now', bad: 'Your no-hit bonus stops at ×3' },
  };
  const PACT_IDS = Object.keys(PACTS);
  const MAX_PACTS = 3;

  // Synergies: two things that work better together (you find one as soon as you have both)
  const SYNERGIES = {
    stinky: { icons: ['🧄', '🪐'], name: 'Stinky Planets', desc: 'Your planets hit twice as hard', needs: [['w', 'garlic'], ['w', 'orbit']] },
    prism: { icons: ['⚡', '🌈'], name: 'Prism', desc: 'Lightning jumps further, the rainbow gets wider', needs: [['w', 'zap'], ['w', 'rainbow']] },
    airstrike: { icons: ['🛩️', '🧨'], name: 'Air Strike', desc: 'Your wingmen fire rockets too', needs: [['w', 'wingmen'], ['w', 'rockets']] },
    starlight: { icons: ['✨', '🌟'], name: 'Starlight', desc: 'Your beams throw stars as well', needs: [['w', 'beam'], ['w', 'spread']] },
    gravity: { icons: ['🪐', '🧲'], name: 'Gravity Well', desc: 'Your planets eat enemy bullets', needs: [['w', 'orbit'], ['p', 'magnet']] },
    lovebomb: { icons: ['💘', '🧨'], name: 'Love Bombs', desc: 'Love missiles explode', needs: [['w', 'hearts'], ['w', 'rockets']] },
    railgun: { icons: ['⚡', '🔭'], name: 'Railgun', desc: 'Your laser shots jump to whatever is next to them', needs: [['w', 'zap'], ['w', 'scope']] },
    riot: { icons: ['🔫', '🛡️'], name: 'Riot Shield', desc: 'Your pellets knock bullets out of the air', needs: [['w', 'blaster'], ['p', 'armor']] },
    eclipse: { icons: ['🌕', '🪐'], name: 'Eclipse', desc: 'Your moon pulls enemies in as it passes', needs: [['w', 'moon'], ['w', 'orbit']] },
    caramel: { icons: ['🍿', '🪙'], name: 'Caramel Corn', desc: 'Popcorn kills drop coins', needs: [['w', 'popcorn'], ['p', 'greed']] },
  };
  const SYNERGY_IDS = Object.keys(SYNERGIES);

  // which weapon a bullet belongs to, and every place damage can come from (for the run summary)
  const SHOT_SRC = { beam: 'beam', mega: 'beam', star: 'spread', heart: 'hearts', option: 'wingmen', rocket: 'rockets', spark: 'rockets', bat: 'special', arrow: 'special', pellet: 'blaster', moon: 'moon', corn: 'popcorn', bit: 'popcorn' };
  const DMG_SOURCES = [...WEAPON_IDS, 'special', 'bomb', 'power', 'volcano', 'storm', 'perfect', 'chord', 'hedgehog', 'buddy', 'sleigh'];

  // ⚡ PERFECT! The timing game (Party), after the closing circles of rhythm games and the pink parries of
  // run-and-gun cartoons. Beat rings turn up on the boss and on tough enemies, numbered, each with a circle closing in
  // on it: strike (click, Space or Z) just as the circle closes. A PERFECT hits hard and fills a card of your super
  // meter; a whole chain of PERFECTs is a FULL COMBO. Now and then a bullet is pink: strike as it reaches you to
  // PARRY it (it flies back at whoever sent it). Five cards make your next special a SUPER: twice as strong, and it
  // goes off even while the special is still charging.
  const BEAT = {
    approach: 1.05, // seconds a ring's circle takes to close
    perfect: 0.075, // ± seconds round the moment it closes for a PERFECT
    great: 0.15, // ... a GREAT
    ok: 0.23, // ... an OK (any later and the ring is missed)
    early: 0.45, // a strike up to this early breaks the ring (MISS); earlier still does nothing
    gap: 0.42, // seconds between the rings of a chain
    every: { wave: [8, 13], boss: [5.5, 8.5] }, // seconds between chains
    first: { wave: 5, boss: 2.5 }, // before the first chain of a wave / a boss fight
    chain: { wave: [1, 3], boss: [3, 5] }, // rings in a chain
    bossDmg: { perfect: 0.015, great: 0.006, ok: 0.002 }, // a share of the boss's full health
    foeDmg: { perfect: 0.35, great: 0.2, ok: 0.1 }, // a share of an enemy's full health; the last ring of a chain,
    // struck PERFECT, finishes it (and the rings before the last never do, so the chain plays out)
    pts: { perfect: 100, great: 40, ok: 15, full: 200, parry: 80 }, // × (tier + 1), not multiplied by the no-hit bonus
    meter: { perfect: 0.5, great: 0.25, ok: 0, full: 1, parry: 1 }, // cards for the super meter (a parry is a whole one)
    max: 5, // cards in a full super meter
    superT: 2.5, // seconds of double damage a SUPER special gives
    pink: 0.45, // how many pink bullets a boss volley has, on average
    pinkWave: 0.07, // the chance an enemy's shot is pink
    parry: 34, // how far past touching it a pink bullet can still be parried
    buffer: 0.14, // a strike this soon before a pink bullet gets to you still parries it
  };

  // Hats: just for fun (they do nothing in the game). Every game wins tickets 🎟️ (like an arcade's prize counter): trade them for hats.
  const HATS = {
    cap: { icon: '🧢', name: 'Cap', tickets: 3 },
    bow: { icon: '🎀', name: 'Bow', tickets: 8 },
    top: { icon: '🎩', name: 'Top Hat', tickets: 15 },
    sun: { icon: '👒', name: 'Sun Hat', tickets: 25 },
    grad: { icon: '🎓', name: 'Graduate', tickets: 35 },
    helmet: { icon: '⛑️', name: 'Rescue Helmet', tickets: 50 },
    crown: { icon: '👑', name: 'Crown', tickets: 70 },
    // the rare ones: only from loot boxes 📦 (see LOOT)
    frog: { icon: '🐸', name: 'Frog Friend', loot: true, rarity: 'rare' },
    blossom: { icon: '🌸', name: 'Blossom', loot: true, rarity: 'rare' },
    cupcake: { icon: '🧁', name: 'Cupcake', loot: true, rarity: 'rare' },
    melon: { icon: '🍉', name: 'Melon Slice', loot: true, rarity: 'rare' },
    army: { icon: '🪖', name: 'Battle Helmet', loot: true, rarity: 'rare' },
    shroom: { icon: '🍄', name: 'Toadstool', loot: true, rarity: 'rare' },
    parrot: { icon: '🦜', name: 'Pirate Parrot', loot: true, rarity: 'epic' },
    octopus: { icon: '🐙', name: 'Octo Hat', loot: true, rarity: 'epic' },
    pumpkin: { icon: '🎃', name: 'Pumpkin Head', loot: true, rarity: 'epic' },
    crab: { icon: '🦀', name: 'Crab Hat', loot: true, rarity: 'epic' },
    fire: { icon: '🔥', name: 'Hot Head', loot: true, rarity: 'legendary' },
    diamond: { icon: '💎', name: 'Diamond', loot: true, rarity: 'legendary' },
    rainbow: { icon: '🌈', name: 'Rainbow', loot: true, rarity: 'legendary' },
    // the Sticker Book's: fill one of its pages (see STICKER_PAGES), or the whole book
    slayer: { icon: '🐲', name: 'Boss Slayer', book: 'bosses' },
    rosette: { icon: '🏵️', name: 'Rosette', book: 'wins' },
    bullseye: { icon: '🎯', name: 'Bullseye', book: 'skill' },
    clover: { icon: '🍀', name: 'Lucky Clover', book: 'luck' },
    planet: { icon: '🪐', name: 'Ringed Planet', book: 'build' },
    peacock: { icon: '🦚', name: 'Peacock', book: 'all' },
  };
  const HAT_IDS = Object.keys(HATS).filter((id) => !HATS[id].loot && !HATS[id].book); // (won with tickets, in order)
  const BOOK_HAT_IDS = Object.keys(HATS).filter((id) => HATS[id].book);
  const LOOT_HAT_IDS = Object.keys(HATS).filter((id) => HATS[id].loot);

  // Loot boxes 📦 (user: "rare cosmetic loot boxes ... the only way to get the rare ones ... players have to quickly
  // react to grab them and it rolls the cosmetic on the side"). Now and then one zips across your sky for a few
  // seconds: catch it and a rare hat rolls at the side of the screen while you play. Only your own arena gets them
  // (`loot`: the chance per round; the robots' arenas have none), in every mode, as they change nothing in the game.
  // A roll picks the rarity by its odds, then one of its hats; one you already have turns into tickets instead.
  const LOOT = { chance: 0.25, first: 0.6, after: [8, 26], life: 5.5, speed: 165, reach: 34 };
  const LOOT_RARITY = {
    rare: { odds: 0.7, color: '#4da6ff', tickets: 3, name: 'RARE' },
    epic: { odds: 0.25, color: '#b46bff', tickets: 6, name: 'EPIC' },
    legendary: { odds: 0.05, color: '#ffc83d', tickets: 15, name: 'LEGENDARY' },
  };
  function lootRoll(r1, r2, owned = []) {
    let left = r1;
    let rarity = 'rare';
    for (const [id, d] of Object.entries(LOOT_RARITY)) {
      rarity = id;
      if ((left -= d.odds) < 0) break;
    }
    const pool = LOOT_HAT_IDS.filter((id) => HATS[id].rarity === rarity);
    const hat = pool[Math.min(pool.length - 1, Math.floor(Math.max(0, r2) * pool.length))];
    const dupe = owned.includes(hat);
    return { hat, rarity, dupe, tickets: dupe ? LOOT_RARITY[rarity].tickets : 0 };
  }
  // the loot hats someone owns, from what their browser saved ("frog,fire"): anything unknown is dropped
  function lootOwned(saved) {
    return String(saved || '')
      .split(',')
      .filter((id, i, all) => own(HATS, id) && HATS[id].loot && all.indexOf(id) === i);
  }
  // tickets for one game: one for playing, more for points, for winning and for ascending
  function ticketsFor({ score = 0, rank = 99, ascended = false } = {}) {
    return Math.min(10, 1 + Math.floor(Math.max(0, score) / 50000) + (rank === 1 ? 3 : 0) + (ascended ? 3 : 0));
  }

  // ---- 📒 The Sticker Book: goals to play for (user: "continue developement") ----
  // Every sticker is one goal: beat a boss, ascend, a big combo, a lucky Mega Burger... Earn it once and it is stuck in
  // the book for good, with a few tickets 🎟️ for the hats; fill a whole page and that page's own hat is yours (and
  // the whole book: the 🦚). It all lives in the player's own browser, like the hats.
  // A `career` adds up every game played (careerAdd); the game being played counts as it goes (a Tally of it is added
  // to the career to check), so a sticker can slap onto the screen the moment it is earned.
  const STICKER_RARITY = {
    common: { tickets: 1, color: '#ffffff', name: 'Sticker' },
    rare: { tickets: 2, color: '#4da6ff', name: 'Shiny' },
    gold: { tickets: 5, color: '#ffc83d', name: 'Gold' },
  };
  const STICKER_PAGES = {
    bosses: { icon: '👑', name: 'Bosses', hat: 'slayer' },
    wins: { icon: '🏆', name: 'Big wins', hat: 'rosette' },
    skill: { icon: '🎯', name: 'Skill', hat: 'bullseye' },
    luck: { icon: '🍀', name: 'Luck', hat: 'clover' },
    build: { icon: '💪', name: 'Builds', hat: 'planet' },
  };
  // what a career counts: totals (games, kills...), bests in one game (the longest combo...), one-off feats, and
  // which bosses were beaten and which heroes played (how many times)
  const CAREER_COUNTS = ['games', 'wins', 'kills', 'hands', 'perfects', 'parries', 'supers', 'kos', 'loot'];
  const CAREER_BEST = ['chain', 'mult', 'score', 'grazes', 'relics', 'pacts', 'bomb'];
  const CAREER_FEATS = ['ascend', 'ascendClassic', 'ascendNightmare', 'ascendExtended', 'flawless', 'fullCombo', 'evolve', 'synergy', 'burger', 'unicorn', 'thunder', 'jackpot', 'shrineRelic', 'legendary'];
  const STICKERS = {};
  const sticker = (id, page, icon, name, goal, rarity, need, of) => (STICKERS[id] = { id, page, icon, name, goal, rarity, need, of });
  // 👑 every boss, in the order a long game meets them (the arcade three only come in Extended; the sea and the
  // snow only in Party); the Aubergine is gold
  for (const i of [0, 1, 6, 2, 7, 3, 8, 9, 10, 4, 5]) {
    const id = ROUNDS[i].boss;
    const b = BOSSES[id];
    const where = i >= 9 ? ' · 🎉 Party' : i >= 6 ? ' · 🌌 Extended' : '';
    sticker(`boss_${id}`, 'bosses', b.icon, b.name, `Beat it${where}`, b.final ? 'gold' : i >= 6 ? 'rare' : 'common', 1, (c) => (c.boss[id] ? 1 : 0));
  }
  // 🏆 big wins
  sticker('win', 'wins', '🏆', 'Champion', 'Win a match', 'common', 1, (c) => c.wins);
  sticker('wins10', 'wins', '🥇', 'Ten Wins', 'Win 10 matches', 'rare', 10, (c) => c.wins);
  sticker('ascend', 'wins', '🗿', 'Become Stone', 'Ascend: beat the 🍆', 'rare', 1, (c) => c.got.ascend || 0);
  sticker('ascendClassic', 'wins', '🕹️', 'Old School', 'Ascend in Classic', 'rare', 1, (c) => c.got.ascendClassic || 0);
  sticker('ascendExtended', 'wins', '🌌', 'The Long Way', 'Ascend in Extended', 'rare', 1, (c) => c.got.ascendExtended || 0);
  sticker('ascendNightmare', 'wins', '💀', 'Nightmare Over', 'Ascend in Nightmare', 'gold', 1, (c) => c.got.ascendNightmare || 0);
  sticker('score', 'wins', '🤑', 'Big Score', '250,000 in one game', 'rare', 250000, (c) => c.best.score);
  sticker('games', 'wins', '🎮', 'Regular', 'Play 25 games', 'common', 25, (c) => c.games);
  // 🎯 skill
  sticker('perfect', 'skill', '⭕', 'Perfect!', 'Strike a PERFECT', 'common', 1, (c) => c.perfects);
  sticker('fullCombo', 'skill', '💯', 'Full Combo', 'All PERFECTs in a chain', 'rare', 1, (c) => c.got.fullCombo || 0);
  sticker('parry', 'skill', '💗', 'Parry Pro', 'Parry 25 pink bullets', 'rare', 25, (c) => c.parries);
  sticker('super', 'skill', '💥', 'SUPER!', 'Fire a SUPER special', 'common', 1, (c) => c.supers);
  sticker('combo', 'skill', '🔥', 'On Fire', 'A 200 combo', 'rare', 200, (c) => c.best.chain);
  sticker('mult', 'skill', '✖️', 'Untouchable', 'Reach ×5', 'common', 5, (c) => c.best.mult);
  sticker('graze', 'skill', '✨', 'Close Shave', '60 grazes in one game', 'rare', 60, (c) => c.best.grazes);
  sticker('flawless', 'skill', '🏅', 'Flawless', 'Beat a boss without a scratch', 'common', 1, (c) => c.got.flawless || 0);
  // 🍀 luck
  sticker('burger', 'luck', '🍔', 'Mega Burger', 'Win one from a 🎁', 'common', 1, (c) => c.got.burger || 0);
  sticker('unicorn', 'luck', '🦄', 'Rainbow Rush', 'Win one from a 🎁', 'common', 1, (c) => c.got.unicorn || 0);
  sticker('thunder', 'luck', '⚡', 'Thunderbolt', 'Win one from a 🎁', 'common', 1, (c) => c.got.thunder || 0);
  sticker('jackpot', 'luck', '💰', 'Jackpot', 'Win one from a 🎁', 'common', 1, (c) => c.got.jackpot || 0);
  sticker('loot', 'luck', '📦', 'Grabbed It', 'Catch a loot box', 'common', 1, (c) => c.loot);
  sticker('loot10', 'luck', '🛍️', 'Hat Hoarder', 'Catch 10 loot boxes', 'rare', 10, (c) => c.loot);
  sticker('shrine', 'luck', '⛩️', 'Blessed', 'A shrine gives you a relic', 'rare', 1, (c) => c.got.shrineRelic || 0);
  sticker('legendary', 'luck', '💎', 'Legendary', 'A legendary loot hat', 'gold', 1, (c) => c.got.legendary || 0);
  // 💪 builds (and the long haul)
  sticker('evolve', 'build', '🧬', 'Evolution', 'Evolve a weapon', 'common', 1, (c) => c.got.evolve || 0);
  sticker('synergy', 'build', '🔗', 'Team-up', 'Find a synergy', 'common', 1, (c) => c.got.synergy || 0);
  sticker('relics', 'build', '🧰', 'Treasure Hunter', '5 relics in one game', 'rare', 5, (c) => c.best.relics);
  sticker('pacts', 'build', '😈', 'Deal Maker', '3 deals in one game', 'rare', 3, (c) => c.best.pacts);
  sticker('bomb', 'build', '💣', 'Clean Sweep', 'One bomb, 40 bullets', 'rare', 40, (c) => c.best.bomb);
  sticker('ko', 'build', '⭐', 'Knockout', 'Knock a player out', 'common', 1, (c) => c.kos);
  sticker('hands', 'build', '👋', 'High Fives', '100 high fives', 'common', 100, (c) => c.hands);
  sticker('kills', 'build', '💥', 'Exterminator', '5,000 kills', 'rare', 5000, (c) => c.kills);
  sticker('heroes', 'build', '🦸', 'All-Stars', 'Play all 12 heroes', 'gold', HERO_IDS.length, (c) => Object.keys(c.hero).length);
  const STICKER_IDS = Object.keys(STICKERS);

  function newCareer() {
    const c = { boss: {}, hero: {}, best: {}, got: {} };
    for (const k of CAREER_COUNTS) c[k] = 0;
    for (const k of CAREER_BEST) c.best[k] = 0;
    return c;
  }
  // a career from what the browser saved (JSON), or a copy of one: anything odd is dropped
  function careerFrom(raw) {
    let o = raw;
    if (typeof raw === 'string') {
      try {
        o = JSON.parse(raw);
      } catch {
        o = null;
      }
    }
    const c = newCareer();
    if (!o || typeof o !== 'object') return c;
    const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(1e12, Math.floor(Number(v))) : 0);
    for (const k of CAREER_COUNTS) c[k] = num(o[k]);
    for (const k of CAREER_BEST) c.best[k] = num(o.best && o.best[k]);
    for (const k of CAREER_FEATS) if (o.got && o.got[k]) c.got[k] = 1;
    for (const id of Object.keys(BOSSES)) if (o.boss && num(o.boss[id])) c.boss[id] = num(o.boss[id]);
    for (const id of HERO_IDS) if (o.hero && num(o.hero[id])) c.hero[id] = num(o.hero[id]);
    return c;
  }
  // a career with one more game (or game so far) added on
  function careerAdd(career, game) {
    const c = careerFrom(career);
    const g = careerFrom(game);
    for (const k of CAREER_COUNTS) c[k] += g[k];
    for (const k of CAREER_BEST) c.best[k] = Math.max(c.best[k], g.best[k]);
    for (const k of Object.keys(g.got)) c.got[k] = 1;
    for (const [id, n] of Object.entries(g.boss)) c.boss[id] = (c.boss[id] || 0) + n;
    for (const [id, n] of Object.entries(g.hero)) c.hero[id] = (c.hero[id] || 0) + n;
    return c;
  }
  // the stickers a career has earned
  const stickersEarned = (career) => STICKER_IDS.filter((id) => STICKERS[id].of(career) >= STICKERS[id].need);
  // how far along a sticker is (0..need)
  const stickerProgress = (id, career) => Math.max(0, Math.min(STICKERS[id].need, STICKERS[id].of(career) || 0));
  // the stickers someone has, from what their browser saved ("win,boss_meownicide"): anything unknown is dropped
  function stickerOwned(saved) {
    return String(saved || '')
      .split(',')
      .filter((id, i, all) => own(STICKERS, id) && all.indexOf(id) === i);
  }
  // a whole page (or the whole book: 'all') stuck in?
  const pageDone = (page, owned) => STICKER_IDS.filter((id) => page === 'all' || STICKERS[id].page === page).every((id) => owned.includes(id));
  // the Sticker Book hats someone has won
  const bookHats = (owned) => BOOK_HAT_IDS.filter((id) => pageDone(HATS[id].book, owned));
  // how crooked a sticker is stuck in (degrees, -8..8: always the same for the same sticker, as if stuck by hand)
  function stickerTilt(id) {
    let h = 7;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 9973;
    return (h % 17) - 8;
  }

  // One game, as it goes: what its arena's events say (a high five, a boss beaten, a lucky Mega Burger...) plus the
  // arena's own counters (kills, the best combo...). `of` gives it as a career of one game.
  class Tally {
    constructor() {
      this.ev = newCareer();
    }

    note(e, a) {
      const c = this.ev;
      switch (e.type) {
        case 'highfive':
          c.hands += 1;
          break;
        case 'special':
          if (e.super) c.supers += 1;
          break;
        case 'loot':
          c.loot += 1;
          break;
        case 'bossDown':
          if (own(BOSSES, e.boss)) c.boss[e.boss] = (c.boss[e.boss] || 0) + 1;
          if (a && !a.bossHit) c.got.flawless = 1; // (not a heart lost in the whole fight)
          break;
        case 'ascended':
          c.got.ascend = 1;
          if (a && a.nightmare) c.got.ascendNightmare = 1;
          else if (a && a.classic) c.got.ascendClassic = 1;
          break;
        case 'fullCombo':
          c.got.fullCombo = 1;
          break;
        case 'evolved':
          c.got.evolve = 1;
          break;
        case 'synergy':
          c.got.synergy = 1;
          break;
        case 'power':
          if (['burger', 'unicorn', 'thunder', 'jackpot'].includes(e.kind)) c.got[e.kind] = 1;
          break;
        case 'jackpot':
          c.got.jackpot = 1;
          break;
        case 'shrine':
          if (e.gift === 'relic') c.got.shrineRelic = 1;
          break;
        case 'smartbomb':
          c.best.bomb = Math.max(c.best.bomb, (e.cleared || []).length);
          break;
        default:
      }
    }

    // (from outside the arena) you knocked somebody out; a loot box gave you a hat of this rarity
    knockout() {
      this.ev.kos += 1;
    }

    lootHat(rarity) {
      if (rarity === 'legendary') this.ev.got.legendary = 1;
    }

    // the game so far as a career of one game (`won`, `played`: it is over; `extended`: a 9-stage game)
    of(a, { won = false, played = false, extended = false } = {}) {
      const c = careerFrom(this.ev);
      if (a) {
        c.kills = a.kills || 0;
        c.perfects = (a.beatStats && a.beatStats.perfect) || 0;
        c.parries = a.parries || 0;
        c.best.chain = Math.max(a.bestChain || 0, a.chain || 0);
        c.best.mult = Math.floor(a.bestMult || 1);
        c.best.score = Math.floor(a.score || 0);
        c.best.grazes = a.grazes || 0;
        c.best.relics = Object.keys(a.relics || {}).length;
        c.best.pacts = Object.keys(a.pacts || {}).length;
        if (!a.classic && own(HEROES, a.hero)) c.hero[a.hero] = 1; // (Classic and Nightmare: everybody is Smiley)
      }
      if (won) c.wins = 1;
      if (played) c.games = 1;
      if (extended && c.got.ascend) c.got.ascendExtended = 1;
      return careerFrom(c);
    }
  }

  // is `k` really one of this table's own entries? (not something every object has, like "constructor" or "__proto__")
  const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const xpFor = (level) => 4 + level * 4 + Math.max(0, level - 4) ** 2 * 2; // XP needed to go from this level to the next (cheap at first)

  // The shop items on sale in a round (the same for everybody in that round)
  function shopFor(round, tier = round) {
    const self = Object.keys(SHOP_SELF);
    const att = Object.keys(SHOP_ATTACK);
    const pick = (list, k) => [list[(round * 2) % list.length], list[(round * 2 + 1) % list.length], list[(round * 2 + 3) % list.length]].slice(0, k);
    const items = [...new Set(pick(self, 3))].concat([...new Set(pick(att, 3))]);
    return items.map((id) => ({ id, price: Math.round((SHOP_SELF[id] ?? SHOP_ATTACK[id]) * (1 + tier * 0.12)) }));
  }

  // ---------------------------------------------------------------------------
  // The arena
  // ---------------------------------------------------------------------------
  class Arena {
    constructor({ random = Math.random, name = '', hero = 'classic', mutator = null, classic = false, nightmare = false, wide = false, loot = 0 } = {}) {
      this.random = random;
      this.lootChance = clamp(Number(loot) || 0, 0, 1); // (a loot box's chance each round: only a player's own arena)
      this.nightmare = !!nightmare; // Nightmare mode (see NIGHTMARE): Classic's rules, made far harder
      this.classic = !!classic || this.nightmare; // Classic mode (see CLASSIC)
      // 🖥️ Big Screen mode (see WIDE): Party's rules on a widescreen field
      this.wide = !!wide && !this.classic;
      this.F = this.wide ? WIDE_FIELD : FIELD; // this arena's field
      this.A = this.wide ? WIDE_AREA : AREA; // ...and the field with its strip
      this.wf = this.F.w / FIELD.w; // how many normal fields wide it is
      this.mutator = !this.classic && own(MUTATORS, mutator) ? mutator : null;
      this.name = name;
      // (in Classic everybody flies Smiley: the same ship for all, no hero's perks)
      this.hero = this.classic ? 'classic' : own(HEROES, hero) ? hero : 'classic';
      this.events = []; // for whoever runs the arena: sounds, effects, attacks to send, a KO...
      this.nextId = 1;
      this.reset();
    }

    // (🖥️ Big Screen) how many enemies, for a count made for the normal field
    many(n) {
      return this.wide ? Math.round(n * WIDE.spawn) : n;
    }

    // (🖥️ Big Screen) how many of something that covers the whole field (rain, meteors), so it is as thick as usual
    fill(n) {
      return this.wide ? Math.round(n * this.wf) : n;
    }

    // somewhere across the field for a thing meant for you (a hand to high-five); on 🖥️ Big Screen, somewhere within a
    // normal field's width of you, so it is as easy to reach as usual
    nearX(m = 50) {
      if (!this.wide) return this.rand(m, this.F.w - m);
      const c = this.nearC();
      return this.rand(c - FIELD.w / 2 + m, c + FIELD.w / 2 - m);
    }

    // the middle of that stretch (the middle of the field, on the normal one)
    nearC() {
      return this.wide ? clamp(this.player.x, FIELD.w / 2, this.F.w - FIELD.w / 2) : this.F.w / 2;
    }

    // where a wanderer (a poo) heads next; on 🖥️ Big Screen, somewhere not much more than half a normal field's width
    // from where it is (it takes as long to get anywhere, so a spot right across the wide field had it zipping there)
    roamX(x, m = 40) {
      if (!this.wide) return this.rand(m, this.F.w - m);
      return this.rand(Math.max(m, x - FIELD.w * 0.6), Math.min(this.F.w - m, x + FIELD.w * 0.6));
    }

    // n places in a row across the middle of the field (or round `cx`), `gap` apart
    rowXs(n, gap, cx = this.F.w / 2) {
      const x0 = cx - ((n - 1) * gap) / 2;
      return Array.from({ length: n }, (_, i) => x0 + i * gap);
    }

    reset() {
      this.phase = 'idle'; // idle | wave | boss | cleared | break | dead | ascended
      this.round = 0;
      this.tier = 0; // how hard this round is (see tierFor)
      this.t = 0;
      this.phaseT = 0;
      this.player = { x: this.F.w / 2, y: this.F.h * 0.8, tx: this.F.w / 2, ty: this.F.h * 0.8, squash: 0, inv: 0, tilt: 0 };
      const hero = HEROES[this.hero];
      // (🖥️ Big Screen: a heart more, for a battlefield with that much more going on at once)
      this.hearts = (this.mutator === 'glass' ? Math.max(1, hero.hearts - 1) : hero.hearts) + (this.wide ? WIDE.hearts : 0);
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
      this.stars = {}; // weapon id -> ★ power stars past its top level (see STARS)
      this.weapons = { [hero.weapon]: 1 };
      if (hero.also) this.weapons[hero.also] = 1;
      this.passives = {};
      this.power = null; // the power-up being held
      this.spin = null; // a lucky box spinning: { t, dur, item, luck }
      this.standing = null; // where you are in the match ({ place, of }: whoever runs the arena keeps it up to date)
      this.crushT = 0;
      this.lootT = null; // seconds until this round's loot box comes by (none: null)
      this.effects = {}; // name -> seconds left (fog, mirror, slow, overdrive, magnet, burger, unicorn)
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
      this.snipe = null; // (the Sniper Laser) a sight locking on: { t, dur, marks: [{ q, x, y }] }
      this.snipes = []; // sniper shots to draw: { x0, y0, x1, y1, half, life, max, evo }
      this.moonF = 0; // (the Moon Cannon) how far it has charged, 0..1
      this.noon = null; // (the Cowboy's High Noon) { t, marks: [{ q, x, y, ox, fired }], shot }
      this.corn = { on: false, t: 0 }; // (the Popcorn Gatling) firing a burst, or cooling down
      this.beams = []; // boss lasers and tractor beams: { kind, x0, y0, ang, w, warn, dur, t }
      this.bombs = BOMBS; // smart bombs (X)
      this.grazes = 0;
      this.ptrail = []; // where you have been lately (the Wingmen follow it)
      this.trailT = 0;
      this.warpT = 0; // the Alien's Time Warp
      this.rainbowOn = false;
      this.tractorPull = false;
      this.handT = 3;
      this.boxT = 16;
      this.docked = false;
      this.dockT = 0;
      this.dockBan = 0;
      this.shop = shopFor(0);
      this.shopHold = null;
      this.alive = true;
      this.relics = {}; // relics found (id -> true): they last the whole game
      this.pacts = {}; // deals taken (id -> true)
      this.syn = {}; // synergies found (id -> true)
      this.relicPending = []; // opened chests waiting for you to choose (the rarity of each)
      this.chick = false; // the Phoenix Egg has hatched (it only works once)
      this.dmg = {}; // damage done, by where it came from (for the run summary)
      this.src = 'beam'; // what is doing the damage right now
      this.stormT = 1;
      this.dealSeen = false;
      this.upKills = 0; // (Classic) kills since the last 🆙 dropped
      this.lastBomb = -9;
      if (this.classic) {
        // everybody flies the same ship: five hearts, the Smile Beam, three bombs, no shop
        this.hearts = this.maxHearts = CLASSIC.hearts;
        this.weapons = { beam: 1 };
        this.gunLv = 1; // (1..gunTop(): see gun())
        this.bombs = CLASSIC.bombs;
        this.shop = [];
      }
      if (this.nightmare) {
        // (Nightmare: three hearts and a single bomb; grazing earns more)
        this.hearts = this.maxHearts = NIGHTMARE.hearts;
        this.bombs = NIGHTMARE.bombs;
      }
      // ⚡ the timing game (see BEAT)
      this.beats = []; // beat rings on screen: { id, n, of, on, ox, oy, x, y, at, chain }
      this.beatT = BEAT.first.wave;
      this.beatChain = null; // the chain being played: { id, of, perfect, broken }
      this.beatCombo = 0; // rings hit in a row
      this.bestBeat = 0;
      this.beatStats = { perfect: 0, great: 0, ok: 0, miss: 0 };
      this.parries = 0;
      this.parryBuf = 0; // a strike held a moment, in case a pink bullet is about to arrive
      this.meter = 0; // super meter cards (0..BEAT.max, in halves)
      this.superT = 0; // a SUPER special's double damage
      this.brng = rng32(0xbea75eed); // (its own dice: the rest of the game rolls just as it did before)
      this.grazeBank = 0; // (Nightmare) grazes towards the next bomb
      this.flawless = 0; // (Nightmare) bosses beaten without being hit
      this.bossHit = false; // (Nightmare) hit during this boss fight?
      // the snow
      this.lobs = []; // ☃️🛷 friendly snowballs and presents in the air: { x0, y0, x1, y1, x, y, t, dur, r, dmg, src, kind }
      this.sleigh = null; // 🛷 the Sleigh Ride flying over: { t, dir, x, y, next }
      this.wind = 0; // 🌨️ how hard a blizzard blows right now (-1 left .. 1 right)
      this.windOff = 0; // ...and how far it blows you off your pointer (px)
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

    startRound(i, tier = i, plan = null) {
      if (!this.alive) return;
      this.round = i;
      this.tier = tier;
      // (Classic always plays the hand-made stage: no surprises, no boss twists; Nightmare's bosses are fiercer)
      this.plan = this.nightmare ? nightmarePlan(i, tier) : this.classic || !plan ? classicPlan(i, tier) : plan;
      this.happenings = this.plan.happenings.map((h) => ({ ...h, done: false }));
      this.goldenUntil = 0;
      this.beams = [];
      this.bombs = Math.max(this.bombs, this.nightmare ? NIGHTMARE.bombs : this.classic ? CLASSIC.bombs : BOMBS + (this.passives.bombbag || 0)); // a fresh stock every round
      this.phase = 'wave';
      this.phaseT = 0;
      this.cards = null;
      this.cardHold = null;
      this.spawnT = {};
      this.shop = this.classic ? [] : shopFor(i, tier);
      this.handT = 2;
      this.snipe = null; // (a sight still locked onto last round's enemies lets go)
      this.noon = null;
      this.beats = [];
      this.beatChain = null;
      this.beatT = BEAT.first.wave;
      // will a loot box come by this round, and when? (see LOOT)
      this.lootT = this.lootChance && this.random() < this.lootChance ? this.rand(LOOT.after[0], LOOT.after[1]) : null;
      if (this.passives.armor) this.shield = Math.max(this.shield, this.passives.armor);
      if (this.relics.piggy) {
        this.coins += 6;
        this.emit({ type: 'text', text: '🐷 +6 🪙', x: this.player.x, y: this.player.y - 50, color: '#ffd23f' });
      }
      this.lobs = [];
      this.sleigh = null;
      this.wind = 0;
      this.windOff = 0;
      if (this.relics.scarf && this.shield < 1) {
        this.shield = 1;
        this.emit({ type: 'text', text: '🧣 +🛡️', x: this.player.x, y: this.player.y - 74, color: '#9be7ff' });
      }
      if (this.relics.stocking) {
        // a lucky box spins for you, out of the stocking
        this.emit({ type: 'text', text: '🧦 🎁', x: this.player.x, y: this.player.y - 96, color: '#ff8fb1' });
        this.openBox({ x: this.player.x, y: this.player.y });
      }
      this.checkSynergies();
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
      this.beams = [];
      // this game's version of the boss: its attacks and its twists come from the round's plan
      const pb = (this.plan && this.plan.boss) || classicPlan(this.round, this.tier).boss;
      const mods = {};
      let hpMul = 1;
      let scale = 1;
      let speedMul = 1;
      for (const m of pb.mods) {
        const md = BOSS_MODS[m];
        if (!md) continue;
        mods[m] = true;
        hpMul *= md.hp || 1;
        scale *= md.size || 1;
        speedMul *= md.speed || 1;
      }
      // a boss met later than usual is tougher, as you will be too
      const nominal = ROUNDS[this.round].tier ?? this.round;
      // (and a little tougher again the further in you are, as you carry more relics)
      // (Classic: one gun, so the bosses keep to their own health, a little more when met late in a long game, and
      // they stop getting tougher past the last stage of a Full game)
      const bossTier = this.classic ? Math.min(this.tier, CLASSIC.tierMax) : this.tier;
      const hp = this.classic
        ? Math.round(def.hp * CLASSIC.bossHp * (1 + Math.max(0, bossTier - nominal) * 0.05) * (this.nightmare && def.final ? NIGHTMARE.finalHp : 1))
        : Math.round(def.hp * ((1 + this.tier) / (1 + nominal)) * (1 + this.tier * 0.07) * hpMul * (this.mutator === 'giants' ? MUTATORS.giants.bossHp : 1) * (this.wide && def.final ? WIDE.finalHp : 1));
      this.boss = {
        id: ROUNDS[this.round].boss, def, x: this.F.w / 2, y: -def.size, tx: this.F.w / 2, ty: 170, hp, maxHp: hp,
        r: def.r * scale, scale, speedMul, mods, attacks: pb.attacks, rage: pb.rage,
        t: 0, cd: pb.attacks.map(([, every]) => every * 0.6), rcd: pb.rage.map(([, every]) => every * 0.5), flash: 0, enraged: false, spin: 0, dash: null, entering: true,
        fury: 1 + Math.max(0, bossTier - 2) * 0.05, // (later bosses attack faster)
        rageAt: mods.berserk ? 0.75 : this.nightmare ? NIGHTMARE.rageAt : 0.5, rageSpeed: mods.berserk ? 1.6 : 1.4, shieldT: 0, shieldCd: 3, blinkCd: 4.5, lastHit: 0, swayPhase: 0,
        // how it moves (see updateBoss): its own sway clocks, its hop, its speed and which way it faces
        swayT: 0, bobT: 0, hop: null, hopCd: 0, vx: 0, vy: 0, face: 1,
        tells: [], // (Nightmare) attacks it is winding up: { kind, o, t, max }
      };
      this.bossHit = false;
      this.beats = [];
      this.beatChain = null;
      this.beatT = BEAT.first.boss;
      this.emit({ type: 'boss', boss: this.boss.id, mods: pb.mods });
      this.emit({ type: 'sfx', name: 'warning' });
    }

    // The break between rounds: everything clears away, and the upgrade cards come out.
    startBreak() {
      if (!this.alive) return;
      if (this.phase === 'wave' || this.phase === 'boss' || this.phase === 'cleared') {
        this.survived += 1;
        this.addScore(SCORE.survive * (this.tier + 1));
        if (!this.classic) this.picks += 1; // a pick for surviving the round
      }
      if (this.boss) this.boss = null;
      for (const e of this.enemies) this.burst(e, 5);
      this.enemies = [];
      this.foes = [];
      this.beams = [];
      this.wind = 0;
      this.windOff = 0;
      this.lobs = [];
      this.sleigh = null;
      this.warpT = 0;
      this.incoming = [];
      this.phase = 'break';
      this.phaseT = 0;
      this.effects = {};
      if (this.passives.heart) this.hearts = Math.min(this.maxHearts, this.hearts + 1); // a breather
      // 🛟 the Warm-up is over: every heart back, for the real thing
      if (this.safeRound() && this.hearts < this.maxHearts) {
        this.hearts = this.maxHearts;
        this.emit({ type: 'refill', hearts: this.hearts });
        this.emit({ type: 'sfx', name: 'heal' });
      }
      // a chest you did not fly into opens by itself; a shrine nobody visited goes away
      for (const k of this.pickups) {
        if (k.kind === 'chest' && !k.gone) this.openChest(k);
        else if (k.kind === 'shrine') k.gone = true;
      }
      this.pickups = this.pickups.filter((k) => !k.gone);
      this.dealSeen = false;
      // (a chest's relics already on the table stay as they are)
      if (!(this.cards && this.cards[0] && this.cards[0].chest)) this.dealCards();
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
        opts.push({ kind: 'weapon', id, level: lv + 1, w: (lv ? 3 : 2) * (this.tier <= 2 ? 1.6 : 1) });
      }
      const nPass = Object.keys(this.passives).length;
      for (const id of PASSIVE_IDS) {
        const lv = this.passives[id] || 0;
        if (lv >= PASSIVES[id].max) continue;
        if (!lv && nPass >= MAX_PASSIVES) continue;
        opts.push({ kind: 'passive', id, level: lv + 1, w: id === 'heart' && this.hearts < 2 ? 4 : 1.5 });
      }
      for (const id of Object.keys(EVOLUTIONS)) if (this.canEvolve(id)) opts.push({ kind: 'evolve', id, level: 0, w: 40 });
      // ★ a weapon at its top level keeps going
      for (const id of Object.keys(this.weapons)) {
        const n = this.stars[id] || 0;
        if (this.weapons[id] >= WEAPONS[id].max && n < STARS.max) opts.push({ kind: 'star', id, level: n + 1, w: STARS.w });
      }
      if (!opts.length) opts.push({ kind: 'coins', id: 'coins', level: 0, w: 1 }, { kind: 'heal', id: 'heal', level: 0, w: 1 });
      return opts;
    }

    canEvolve(id) {
      const ev = EVOLUTIONS[id];
      return !!ev && !this.evolved[id] && (this.weapons[id] || 0) >= WEAPONS[id].max && (this.passives[ev.with] || 0) >= 1;
    }

    // ---- relics, deals and synergies ----

    critMult() {
      return this.relics.bullseye ? 3 : 2;
    }

    critChance() {
      return this.relics.clover ? 0.16 : 0.08;
    }

    // what a shop item costs you (the Greedy Deal puts the prices up)
    priceOf(item) {
      return Math.round(item.price * (this.pacts.greed ? 1.5 : 1));
    }

    // the Golden Crown and the Chaos Deal make every point worth more
    scoreMult() {
      return (this.relics.crown ? 1.25 : 1) * (this.pacts.chaos ? 1.3 : 1);
    }

    tally(n) {
      if (n > 0) this.dmg[this.src] = (this.dmg[this.src] || 0) + n;
    }

    // where your damage came from (the top five, in per cent), for the run summary
    damageShare() {
      const all = Object.entries(this.dmg);
      const tot = all.reduce((s, [, v]) => s + v, 0);
      if (!tot) return [];
      return all.sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => [k, Math.round((v / tot) * 100)]);
    }

    // a chest's three relics: one of the chest's own rarity, two more no rarer than it
    relicCards(rarity) {
      const order = ['common', 'rare', 'legendary'];
      const top = Math.max(0, order.indexOf(rarity));
      const free = RELIC_IDS.filter((id) => !this.relics[id]);
      const cards = [];
      const add = (id) => {
        free.splice(free.indexOf(id), 1);
        cards.push({ kind: 'relic', id, level: 0, rarity: RELICS[id].rarity, chest: true });
      };
      const same = free.filter((id) => RELICS[id].rarity === order[top]);
      if (same.length) add(same[Math.floor(this.random() * same.length)]);
      while (cards.length < 3) {
        const pool = free.filter((id) => order.indexOf(RELICS[id].rarity) <= top);
        if (!pool.length) break;
        const total = pool.reduce((s, id) => s + RARITY[RELICS[id].rarity].w, 0);
        let r = this.random() * total;
        add(pool.find((id) => (r -= RARITY[RELICS[id].rarity].w) <= 0) || pool[0]);
      }
      if (!cards.length) cards.push({ kind: 'coins', id: 'coins', level: 0, chest: true }, { kind: 'heal', id: 'heal', level: 0, chest: true });
      return cards;
    }

    // fly into a chest (or let the break open it): a relic to choose
    openChest(k) {
      k.gone = true;
      this.relicPending.push(own(RARITY, k.rarity) ? k.rarity : 'common');
      this.picks += 1;
      for (let i = 0; i < 6; i++) this.pickups.push({ id: this.nextId++, kind: 'coin', value: 1, x: k.x, y: k.y, vx: this.rand(-200, 200), vy: this.rand(-320, -160), t: 0, life: 10, pop: 0.4 });
      this.emit({ type: 'chest', rarity: k.rarity, x: k.x, y: k.y });
      this.emit({ type: 'sfx', name: 'chest', x: k.x });
      if (!this.cards) this.dealCards();
    }

    // a shrine: hover over it (with enough coins) to pray
    shrineTick(k, dt) {
      const p = this.player;
      const near = Math.hypot(k.x - p.x, k.y - p.y) < 60;
      if (near && this.coins >= k.cost && this.alive) {
        k.hold = (k.hold || 0) + dt;
        if (k.hold >= 0.8) this.pray(k);
      } else {
        k.hold = 0;
        if (near && this.t - (k.nag || 0) > 1.2) {
          k.nag = this.t;
          this.emit({ type: 'text', text: `🪙 ${k.cost} needed`, x: k.x, y: k.y - 70, color: '#ff8a8a' });
        }
      }
      if (k.t > k.life) k.gone = true;
    }

    pray(k) {
      k.gone = true;
      this.coins -= k.cost;
      const r = this.random();
      let gift = 'nothing';
      if (r < 0.25) {
        gift = 'relic';
        this.relicPending.push(this.random() < 0.3 ? 'rare' : 'common');
        this.picks += 1;
        if (!this.cards) this.dealCards();
      } else if (r < 0.65) {
        gift = 'gifts'; // (the likeliest)
        for (const dx of [-50, 50]) this.pickups.push({ id: this.nextId++, kind: 'box', x: clamp(k.x + dx, 40, this.F.w - 40), y: k.y - 30, vx: 0, vy: 70, t: 0, life: 12 });
      } else if (r < 0.85) {
        gift = 'heal';
        this.hearts = this.maxHearts;
      }
      this.emit({ type: 'shrine', gift, x: k.x, y: k.y });
      this.emit({ type: 'sfx', name: gift === 'nothing' ? 'buzz' : 'chime', x: k.x });
    }

    gainRelic(id) {
      if (!own(RELICS, id) || this.relics[id]) return;
      this.relics[id] = true;
      if (id === 'love') {
        this.maxHearts = Math.min(PLAYER.maxHearts, this.maxHearts + 2);
        this.hearts = this.maxHearts;
      }
      if (id === 'wish') for (const w of Object.keys(this.weapons)) this.weapons[w] = Math.min(WEAPONS[w].max, this.weapons[w] + 1);
      if (id === 'donut') {
        this.maxHearts = Math.min(PLAYER.maxHearts, this.maxHearts + 1);
        this.hearts = Math.min(this.maxHearts, this.hearts + 1);
      }
      this.emit({ type: 'relic', id, rarity: RELICS[id].rarity });
    }

    makePact(id) {
      if (!own(PACTS, id) || this.pacts[id]) return;
      this.pacts[id] = true;
      if (id === 'blood') {
        this.maxHearts = Math.max(1, this.maxHearts - 1);
        this.hearts = Math.min(this.hearts, this.maxHearts);
      }
      if (id === 'zombie') {
        this.maxHearts = Math.min(PLAYER.maxHearts, this.maxHearts + 2);
        this.hearts = Math.min(this.maxHearts, this.hearts + 2);
      }
      this.emit({ type: 'pact', id });
      if (id === 'void') {
        const leg = RELIC_IDS.filter((r) => RELICS[r].rarity === 'legendary' && !this.relics[r]);
        if (leg.length) this.gainRelic(leg[Math.floor(this.random() * leg.length)]);
      }
    }

    // two things that work together: found as soon as you have both
    checkSynergies() {
      for (const id of SYNERGY_IDS) {
        if (this.syn[id]) continue;
        if (SYNERGIES[id].needs.every(([t, k]) => ((t === 'w' ? this.weapons[k] : this.passives[k]) || 0) > 0)) {
          this.syn[id] = true;
          this.emit({ type: 'synergy', id });
        }
      }
    }

    // the Storm Cloud: a bolt of lightning every second
    stormTick(dt) {
      if (this.phase !== 'wave' && this.phase !== 'boss') return;
      this.stormT -= dt;
      if (this.stormT > 0) return;
      this.stormT = 1;
      const live = this.enemies.filter((e) => e.hp > 0 && e.y > 10 && e.y < this.F.h);
      const b = this.boss && !this.boss.entering ? this.boss : null;
      const src = this.src;
      this.src = 'storm';
      if (b && (!live.length || this.random() < 0.5)) {
        this.emit({ type: 'strike', x: b.x, y: b.y });
        this.hurtBoss(6 * this.might());
      } else if (live.length) {
        const e = live[Math.floor(this.random() * live.length)];
        this.emit({ type: 'strike', x: e.x, y: e.y });
        this.damage(e, 5 * this.might(), true);
      }
      this.src = src;
    }

    dealCards() {
      if (this.picks <= 0) {
        this.cards = null;
        return;
      }
      this.cardHold = null;
      // an opened chest comes first: three relics to choose from
      if (this.relicPending.length) {
        this.cards = this.relicCards(this.relicPending[0]);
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
      // now and then the break offers a deal 😈 in place of the third card (one chance per break)
      if (this.phase === 'break' && !this.dealSeen) {
        this.dealSeen = true;
        const open = PACT_IDS.filter((id) => !this.pacts[id] && (id !== 'blood' || this.maxHearts > 2));
        if (cards.length === 3 && this.tier >= 1 && Object.keys(this.pacts).length < MAX_PACTS && open.length && this.random() < 0.35) {
          cards[2] = { kind: 'pact', id: open[Math.floor(this.random() * open.length)], level: 0 };
        }
      }
      this.cards = cards;
    }

    cardRects() {
      if (!this.cards) return [];
      if (this.phase !== 'break') {
        // quick picks mid-fight: a strip of small cards across the top (fly up into one)
        const w = 150;
        const gap = 16;
        const x0 = (this.F.w - (w * this.cards.length + gap * (this.cards.length - 1))) / 2;
        // (in a boss fight they sit low, above the shop, so they never hide the boss)
        const y = this.boss ? this.F.h - 124 : 86;
        return this.cards.map((c, i) => ({ x: x0 + i * (w + gap), y, w, h: 104, card: c, quick: true }));
      }
      // (🖥️ Big Screen's are bigger: there is the room)
      const big = this.wide ? WIDE.cards : 1;
      const w = 180 * big;
      const gap = 20 * big;
      const x0 = (this.F.w - (w * this.cards.length + gap * (this.cards.length - 1))) / 2;
      return this.cards.map((c, i) => ({ x: x0 + i * (w + gap), y: this.wide ? 250 : 300, w, h: 250 * big, card: c, big }));
    }

    take(card) {
      if (!card) return;
      if (card.kind === 'weapon') this.weapons[card.id] = (this.weapons[card.id] || 0) + 1;
      else if (card.kind === 'star') {
        this.stars[card.id] = Math.min(STARS.max, (this.stars[card.id] || 0) + 1);
        this.emit({ type: 'star', id: card.id, n: this.stars[card.id] });
      } else if (card.kind === 'evolve') {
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
      else if (card.kind === 'relic') this.gainRelic(card.id);
      else if (card.kind === 'pact') this.makePact(card.id);
      if (card.chest) this.relicPending.shift();
      this.picks = Math.max(0, this.picks - 1);
      this.emit({ type: 'picked', card });
      this.emit({ type: 'sfx', name: 'pick' });
      this.checkSynergies();
      this.dealCards();
    }

    // Nobody picked in time: take a card at random.
    autoPick() {
      let n = 0;
      while (this.picks > 0 && this.cards && n++ < 8) {
        // (never a deal: that has to be your own choice)
        const safe = this.cards.filter((c) => c.kind !== 'pact');
        const from = safe.length ? safe : this.cards;
        this.take(from[Math.floor(this.random() * from.length)]);
      }
    }

    // ---- scoring and resources ----

    // points from playing are multiplied by the no-hit multiplier (`raw` for bonuses that come from outside)
    addScore(n, raw = false) {
      this.score += Math.round(raw ? n : n * this.noHitMult() * this.scoreMult());
    }

    // the multiplier's steps (Nightmare's climb faster)
    noHitTable() {
      return this.nightmare ? NIGHTMARE_NO_HIT : NO_HIT;
    }

    noHitMult() {
      let m = 1;
      for (const [secs, mult] of this.noHitTable()) if (this.clean >= secs) m = mult;
      return this.pacts && this.pacts.void ? Math.min(3, m) : m; // (the Void Deal caps it)
    }

    // how far along to the next step of the multiplier (0..1), and what that next step is
    noHitProgress() {
      const table = this.noHitTable();
      const i = table.findIndex(([secs]) => this.clean < secs);
      if (i < 0 || (this.pacts.void && table[i][1] > 3)) return { f: 1, next: null };
      const [from] = table[i - 1];
      const [to, mult] = table[i];
      return { f: (this.clean - from) / (to - from), next: mult };
    }

    // How close something has to come to hurt you: your face (less a little `slack`), or in Nightmare only the dot
    // in the middle of it.
    reachOf(r, slack = 0) {
      return this.nightmare ? r + NIGHTMARE.hitR : r + PLAYER.r - slack;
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
      // (a full super meter: a SUPER, twice as strong, and it goes off even while the special is still charging)
      const sup = !this.classic && this.meter >= BEAT.max;
      if (this.classic || !this.alive || (this.specialCd > 0 && !sup) || this.phase === 'break' || this.phase === 'idle') return false;
      const hero = HEROES[this.hero];
      if (sup) {
        this.meter = 0;
        this.superT = BEAT.superT;
      } else this.specialCd = hero.special.cd;
      this.src = 'special';
      const p = this.player;
      this.emit({ type: 'special', hero: this.hero, super: sup });
      if (sup) this.emit({ type: 'sfx', name: 'super' });
      this.emit({ type: 'sfx', name: 'special' });
      if (this.hero === 'classic') {
        for (let i = 0; i < 4; i++) this.pickups.push({ id: this.nextId++, kind: 'hand', x: this.nearX(60), y: this.rand(260, this.F.h - 80), vx: 0, vy: 0, t: 0, life: 6 });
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
          p.x = clamp(input.x, PLAYER.r, this.F.w - PLAYER.r);
          p.y = clamp(input.y, PLAYER.r, this.F.h - PLAYER.r - 4);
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
        // (a heart back; with every heart, a shield, one at a time: banked up through the easy rounds, blessings used to
        // carry the Angel through the last boss)
        if (this.hearts < this.maxHearts) this.hearts += 1;
        else if (this.shield < 1) this.shield += 1;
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
      } else if (this.hero === 'robo') {
        // the Wave Cannon: a giant beam straight up for a moment
        this.specialFx = 1.6;
        this.waveT = 0;
        this.emit({ type: 'wavecannon', x: p.x, y: p.y });
        this.emit({ type: 'shake', n: 10 });
      } else if (this.hero === 'alien') {
        // Time Warp: everything but you slows right down
        this.warpT = 4;
        this.emit({ type: 'warp', x: p.x, y: p.y });
      } else if (this.hero === 'cowboy') {
        // High Noon: six sights lock onto the toughest things on screen (doubling up when there are fewer), then six
        // laser shots ring out one after another (tickSpecial)
        const marks = this.toughest(6).map((q) => ({ q, x: q.x, y: q.y, ox: 0 }));
        if (!marks.length) for (let i = 0; i < 6; i++) marks.push({ q: null, x: clamp(p.x + (i - 2.5) * 70, 20, this.F.w - 20), y: 60, ox: 0 }); // (nothing there: a fan of shots up the screen)
        const base = marks.length;
        for (let i = 0; marks.length < 6; i++) {
          const m = marks[i % base];
          marks.push({ ...m, ox: m.q ? (i % 2 ? 1 : -1) * m.q.r * 0.5 * (1 + Math.floor(i / base) * 0.4) : 0 });
        }
        this.noon = { t: 0, marks, shot: 0 };
        this.specialFx = NOON.aim + NOON.gap * 6 + 0.05;
        this.emit({ type: 'sfx', name: 'noonDraw', x: p.x });
      } else if (this.hero === 'astro') {
        // Moonrise: a giant moon rolls up the whole screen through everything, wiping out the bullets in its way, and
        // bursts at the top (or on the boss)
        this.shots.push({ x: p.x, y: p.y - 80, vx: 0, vy: -170, dmg: 22 * this.might(), r: 74, pierce: 999, kind: 'moon', hit: new Set(), life: 6, blast: 200, giant: true, src: 'special' });
        this.emit({ type: 'moonFire', x: p.x, y: p.y - 80, big: true });
        this.emit({ type: 'sfx', name: 'moonrise', x: p.x });
      }
      return true;
    }

    // The smart bomb (X): every bullet on screen vanishes (and pays out), everything takes a blast, and you are
    // untouchable for a moment. A few every round.
    useBomb() {
      if (this.bombs <= 0 || !this.alive || !['wave', 'boss', 'cleared'].includes(this.phase)) return false;
      this.bombs -= 1;
      this.src = 'bomb';
      const p = this.player;
      const cleared = this.foes.slice(0, 40).map((f) => [Math.round(f.x), Math.round(f.y)]);
      this.addScore(this.foes.length * SCORE.bombBullet);
      this.foes = [];
      this.beams = [];
      this.noPop = true; // (a mine blown up by a bomb does not burst into bullets)
      for (const e of this.enemies) this.damage(e, 12 * this.might(), true);
      this.noPop = false;
      if (this.boss) this.hurtBoss(25 * this.might());
      p.inv = Math.max(p.inv, 1.5);
      this.emit({ type: 'smartbomb', x: p.x, y: p.y, cleared });
      this.emit({ type: 'shake', n: 18 });
      this.emit({ type: 'sfx', name: 'smartbomb', x: p.x });
      return true;
    }

    // ---- Classic mode ----

    // (Classic) the bomb button: a moment between two bombs, so a double-click never wastes one
    classicBomb() {
      if (this.t - this.lastBomb < CLASSIC.bombLock) return false;
      if (!this.useBomb()) return false;
      this.lastBomb = this.t;
      return true;
    }

    // (Classic) how strong your gun is: 1..5 are the Smile Beam's levels, 6 is the Mega Grin, 7..12 add more guns
    gun() {
      return this.gunLv || Math.min(5, this.weapons.beam || 1) + (this.evolved.beam ? 1 : 0);
    }

    // (Classic) the gun's top level (Nightmare's stops sooner: a hit there should still cost you the Mega Grin)
    gunTop() {
      return this.nightmare ? NIGHTMARE.gunMax : CLASSIC.gunMax;
    }

    setGun(n) {
      const lv = clamp(Math.round(n), 1, this.gunTop());
      this.gunLv = lv;
      this.weapons = { beam: Math.min(5, lv), ...(lv >= 7 ? CLASSIC_EXTRAS[lv - 7].w : {}) };
      if (lv >= 6) this.evolved.beam = true;
      else delete this.evolved.beam;
    }

    // (Classic) the kills it takes to drop the next 🆙 (more at every level; past the Mega Grin, fewer more)
    upNeed() {
      const g = this.gun();
      return CLASSIC.upFirst + (Math.min(g, 6) - 1) * CLASSIC.upStep + Math.max(0, g - 6) * (this.nightmare ? NIGHTMARE : CLASSIC).upLate;
    }

    // (Classic) no gems or coins: a full kill bar drops a 🆙, and now and then a golden elite drops one too
    classicDrop(e) {
      this.upKills += 1;
      if (e.elite && this.random() < CLASSIC.eliteUp) this.dropUp(e.x, e.y);
      if (this.upKills < this.upNeed()) return;
      this.upKills = 0;
      this.dropUp(e.x, e.y);
    }

    // a 🆙 floats down slowly (`pop`: it flies free for a moment first; `home`: it flies straight to you)
    dropUp(x, y, o = {}) {
      this.pickups.push({ id: this.nextId++, kind: 'up', x: clamp(x, 30, this.F.w - 30), y: clamp(y, 30, this.F.h - 60), vx: o.vx ?? this.rand(-50, 50), vy: o.vy ?? -110, t: 0, life: o.life ?? 14, pop: o.pop || 0, home: !!o.home });
    }

    tickSpecial(dt) {
      this.specialFx = Math.max(0, this.specialFx - dt);
      this.src = 'special';
      if (this.hero === 'robo') {
        this.waveT -= dt;
        if (this.waveT <= 0) {
          this.waveT = 0.08;
          const p = this.player;
          const inBeam = (x, r) => Math.abs(x - p.x) < 70 + r;
          for (const e of this.enemies) if (inBeam(e.x, e.r) && e.y < p.y + 20) this.damage(e, 2.5 * this.might(), true);
          const b = this.boss;
          if (b && !b.entering && inBeam(b.x, b.r) && b.y < p.y) this.hurtBoss(3 * this.might());
          this.foes = this.foes.filter((f) => !(inBeam(f.x, 4) && f.y < p.y));
        }
      }
      if (this.hero === 'archer') {
        this.volleyT -= dt;
        if (this.volleyT <= 0) {
          this.volleyT = 0.06;
          const p = this.player;
          const a = -Math.PI / 2 + this.rand(-0.5, 0.5);
          this.shots.push({ x: p.x + this.rand(-20, 20), y: p.y - 20, vx: Math.cos(a) * 1000, vy: Math.sin(a) * 1000, dmg: 2 * this.might(), r: 7, pierce: 4, kind: 'arrow', hit: new Set(), life: 1.4 });
        }
      }
      if (this.hero === 'cowboy' && this.noon) {
        // High Noon: the sights follow what they are locked onto, then the shots go off one by one
        const nn = this.noon;
        nn.t += dt;
        for (const m of nn.marks) {
          const q = m.q;
          if (q && (q === this.boss ? !q.entering && q.hp > 0 : q.hp > 0 && this.enemies.includes(q))) {
            m.x = q.x + m.ox;
            m.y = q.y;
          }
        }
        const p = this.player;
        while (nn.shot < nn.marks.length && nn.t >= NOON.aim + nn.shot * NOON.gap) {
          const m = nn.marks[nn.shot++];
          m.fired = true;
          this.snipeLine(p.x, p.y - 30, m.x, m.y, NOON.dmg * this.might(), NOON.half, false, { src: 'special', sfx: 'noonShot', noon: true });
        }
        if (nn.shot >= nn.marks.length) this.noon = null;
      }
    }

    usePower() {
      const p = this.power;
      if (!p || !this.alive) return false;
      this.power = null;
      this.activate(p, 'power');
      return true;
    }

    // ---- the lucky boxes ----

    // how lucky your boxes are right now (0 to 3: see luckFor)
    luck() {
      return luckFor(this.standing, this.hearts);
    }

    // You fly into a 🎁: it spins, then shows what you got. (Holding a power-up, or with a box already spinning:
    // a couple of coins instead.)
    openBox(k) {
      if (this.power || this.spin) {
        this.coins += 2;
        this.emit({ type: 'text', text: '+2 🪙', x: k.x, y: k.y - 30, color: '#ffe14d' });
        this.emit({ type: 'sfx', name: 'coin', x: k.x });
        return;
      }
      const luck = this.luck();
      const item = boxItem(luck, this.random());
      this.spin = { t: 0, dur: LUCKY.spin, item, luck };
      this.emit({ type: 'spin', item, luck, dur: LUCKY.spin });
    }

    spinTick(dt) {
      const s = this.spin;
      s.t += dt;
      if (s.t < s.dur) return;
      this.spin = null;
      this.power = s.item;
      const big = !!POWERS[s.item].big;
      this.emit({ type: 'power', kind: s.item, luck: s.luck, big });
      this.emit({ type: 'sfx', name: big ? 'bigwin' : 'powerup' });
    }

    // 🛟 the Warm-up: you cannot be knocked out (see WARMUP)
    safeRound() {
      return this.round === 0 && !this.nightmare;
    }

    // a Mega Burger or a Rainbow Rush: nothing can hurt you
    unstoppable() {
      return !!(this.effects.burger || this.effects.unicorn);
    }

    // how far around you things get squashed (a Mega Burger makes you huge)
    crushR() {
      return this.effects.burger ? PLAYER.size * LUCKY.giant * 0.4 : PLAYER.size * 0.45;
    }

    // (a Mega Burger or a Rainbow Rush) bullets that touch you are swallowed, and whatever you touch is squashed:
    // enemies, and the boss too
    crushTick(dt) {
      const p = this.player;
      const reach = this.crushR();
      const before = this.foes.length;
      this.foes = this.foes.filter((f) => !(f.life > 0 && Math.hypot(f.x - p.x, f.y - p.y) < reach + f.r));
      if (this.foes.length < before) this.emit({ type: 'gulp', n: before - this.foes.length, x: p.x, y: p.y });
      if ((this.crushT -= dt) > 0) return;
      this.crushT = LUCKY.crushEvery;
      this.src = 'power';
      let n = 0;
      for (const e of this.enemies) {
        if (e.hp > 0 && !e.gone && Math.hypot(e.x - p.x, e.y - p.y) < reach + e.r) {
          this.damage(e, LUCKY.crush * this.might());
          n += 1;
        }
      }
      const b = this.boss;
      const stomp = !!(b && !b.entering && b.hp > 0 && Math.hypot(b.x - p.x, b.y - p.y) < reach + b.r);
      if (stomp) this.hurtBoss(Math.max(LUCKY.crush * this.might(), b.maxHp * LUCKY.stomp));
      if (n || stomp) this.emit({ type: 'crush', x: p.x, y: p.y, n, boss: stomp, giant: !!this.effects.burger });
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
      if (kind === 'smart') this.bombs = Math.min(6, this.bombs + 1);
      if (kind === 'burger' || kind === 'unicorn') {
        // (one at a time: a new one takes over from the other)
        delete this.effects[kind === 'burger' ? 'unicorn' : 'burger'];
        this.effects[kind] = def.dur;
        this.crushT = 0;
        this.emit({ type: 'mode', kind, dur: def.dur, x: this.player.x, y: this.player.y });
      }
      if (kind === 'jackpot') {
        // coins burst out of you, then fly back in
        const p = this.player;
        for (let i = 0; i < LUCKY.coins; i++) {
          const a = this.rand(0, Math.PI * 2);
          const sp = this.rand(260, 520);
          this.pickups.push({ id: this.nextId++, kind: 'coin', value: 1, x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, t: 0, life: 8, pop: this.rand(0.35, 0.6), home: true });
        }
        this.emit({ type: 'jackpot', x: p.x, y: p.y });
      }
      if (kind === 'nuke') {
        this.src = 'power';
        this.noPop = true;
        for (const e of this.enemies) this.damage(e, 30);
        this.noPop = false;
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
      // the Ping Pong paddle sends a third of it on to your own target
      if (this.relics.pong && this.random() < 1 / 3) {
        this.emit({ type: 'attack', kind, n, dur, via: 'bounce' });
        this.emit({ type: 'pong', kind, x: this.player.x, y: this.player.y });
        return;
      }
      // the Crystal Ball halves it
      if (this.relics.crystal) {
        n = Math.max(1, Math.round(n / 2));
        if (POWERS[kind] && POWERS[kind].dur) dur = (dur || POWERS[kind].dur) / 2;
      }
      this.incoming.push({ kind, n, from, dur, at: this.t + 1.4 });
      this.emit({ type: 'incoming', kind, n, from });
      this.emit({ type: 'sfx', name: 'incoming' });
    }

    landAttack(a) {
      const def = POWERS[a.kind];
      if (!def) return;
      if (def.dur) {
        // (a Mega Burger or a Rainbow Rush shrugs it off)
        if (this.unstoppable()) {
          this.emit({ type: 'text', text: `${def.icon} NOPE!`, x: this.player.x, y: this.player.y - 70, color: '#fff3a0' });
          return;
        }
        this.effects[a.kind] = Math.max(this.effects[a.kind] || 0, a.dur || def.dur);
        return;
      }
      if (a.kind === 'thunder') {
        // a Thunderbolt: its mark follows you for a moment, stops, and the lightning strikes there
        this.beams.push({ kind: 'bolt', x0: this.player.x, y0: 0, w: LUCKY.boltW, warn: LUCKY.boltWarn, track: LUCKY.boltTrack, dur: 0.3, t: 0, from: a.from || null });
        this.emit({ type: 'sfx', name: 'boltwarn', x: this.player.x });
        return;
      }
      const n = Math.min(14, a.n || def.n || 1);
      if (a.kind === 'poos') for (let i = 0; i < n; i++) this.spawn('poo', { sent: true });
      if (a.kind === 'swarm') for (let i = 0; i < this.many(n); i++) this.spawn('germ', { sent: true, x: this.rand(40, this.F.w - 40) });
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
      this.snipes = this.snipes.filter((z) => (z.life -= dt) > 0);
      if (!this.alive || this.phase === 'idle') return;
      // the Alien's Time Warp: the world runs at a third of the speed (you and your weapons do not)
      const slow = this.warpT > 0 ? 0.3 : 1;
      this.warpT = Math.max(0, this.warpT - dt);

      this.movePlayer(dt, input);
      if (this.spin) this.spinTick(dt);
      if (this.classic) {
        // Classic has one button: every button is the bomb
        if (input.fire || input.special || input.bomb) this.classicBomb();
      } else {
        // (a strike that hits a beat ring or parries a bullet does not also fire off your power-up)
        const struck = input.strike ? this.strike() : false;
        if (input.fire && !struck) this.usePower();
        if (input.bomb) this.useBomb();
        if (input.buy != null) this.buySlot(input.buy);
        if (input.pick != null) this.pickCard(input.pick);
        this.specialCd = Math.max(0, this.specialCd - dt * (this.relics.battery ? 1.3 : 1));
        if (input.special) this.useSpecial(input);
      }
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

      if (this.phase === 'wave' && this.happenings) {
        for (const h of this.happenings) {
          if (!h.done && this.phaseT >= h.at) {
            h.done = true;
            this.runHappening(h.id);
          }
        }
      }
      if (this.phase === 'wave') {
        this.spawner(dt * slow);
        if (this.mutator === 'poo') {
          this.pooT = (this.pooT ?? 1.4) - dt * slow;
          if (this.pooT <= 0) {
            this.pooT = 1.4;
            if (this.enemies.filter((e) => e.kind === 'poo').length < 10) this.spawn('poo');
          }
        }
      }
      // a loot box comes by (see LOOT)
      if (this.lootT != null && (this.phase === 'wave' || this.phase === 'boss') && this.alive) {
        this.lootT -= dt;
        if (this.lootT <= 0) {
          this.lootT = null;
          this.spawnLoot();
        }
      }
      this.spawnExtras(dt);
      this.trailTick(dt);
      this.fire(dt);
      this.updateShots(dt);
      this.updateEnemies(dt * slow);
      if (this.boss) this.updateBoss(dt * slow);
      this.updateBeams(dt * slow);
      this.updateFoes(dt * slow);
      this.beatTick(dt);
      if (this.unstoppable()) this.crushTick(dt);
      this.updatePickups(dt);
      this.updateShop(dt);
      this.updateCards(dt);
      if (this.relics.storm) this.stormTick(dt);
      if (this.relics.guitar) this.chordTick(dt);
      if (this.relics.buddy) this.buddyTick(dt);
      if (this.relics.sleigh) this.sleighTick(dt);
      if (this.lobs.length) this.updateLobs(dt);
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
        if (this.effects.mirror) x = this.F.w - x;
        p.tx = clamp(x, PLAYER.r, this.F.w - PLAYER.r);
        p.ty = clamp(input.y, PLAYER.r, (this.classic ? this.F.h : this.A.h) - PLAYER.r); // (Classic has no shop to fly down into)
        const mb = this.boss;
        if (mb && mb.mods && mb.mods.magnetic && !mb.entering && p.ty < this.F.h) {
          // a Magnetic boss drags you a good way towards it
          p.tx += (mb.x - p.tx) * 0.15;
          p.ty += (mb.y - p.ty) * 0.1;
        }
      }
      // (🖥️ Big Screen: the shop is only the middle of the strip; either side of it are your hearts and kit)
      if (this.wide) {
        const r = this.shopRects();
        if (!r.length || p.tx < r[0].x + 4 || p.tx > r[r.length - 1].x + r[r.length - 1].w - 4) p.ty = Math.min(p.ty, this.F.h - PLAYER.r - 4);
      }
      // a docked stay has a limit; after that the strip pushes you out for a while
      if (this.dockBan > 0) {
        this.dockBan -= dt;
        p.ty = Math.min(p.ty, this.F.h - PLAYER.r - 4);
      }
      // (a Rainbow Rush makes you quick)
      // (❄️ chilled: a bit slower; 🐢 slowed: a lot; ⛸️ Ice Skates: neither, and quicker)
      const cold = this.relics.skates ? 0 : this.effects.slow ? 0.9 : this.effects.chill ? 0.72 : 0;
      const base = this.effects.unicorn ? 0.3 : cold || 0.45 - (this.passives.zoom || 0) * 0.06 - (this.relics.boots ? 0.08 : 0) - (this.relics.skates ? 0.06 : 0);
      const k = 1 - Math.pow(base, dt * 60);
      const ox = p.x;
      // (🌨️ a blizzard blows you a way off your pointer: lean into it)
      const tx = this.windOff ? clamp(p.tx + this.windOff, PLAYER.r, this.F.w - PLAYER.r) : p.tx;
      p.x += (tx - p.x) * k;
      if (this.tractorPull) {
        // caught in a tractor beam: it hauls you up, and you cannot pull back down (slide sideways out of the light)
        p.y = Math.max(PLAYER.r, p.y - 210 * dt);
        if (p.ty < p.y) p.y += (p.ty - p.y) * k;
      } else p.y += (p.ty - p.y) * k;
      p.tilt += ((clamp((p.x - ox) / Math.max(dt, 0.001) / 900, -0.35, 0.35)) - p.tilt) * Math.min(1, dt * 10);
      const docked = !this.classic && p.y > this.F.h - 2;
      if (docked && !this.docked) this.emit({ type: 'sfx', name: 'dock' });
      this.docked = docked;
      if (docked && this.phase !== 'break') {
        this.dockT += dt;
        if (this.dockT > DOCK_LIMIT) {
          this.dockBan = 3;
          this.dockT = 0;
          p.y = this.F.h - PLAYER.r - 6;
          this.emit({ type: 'sfx', name: 'buzz' });
          this.emit({ type: 'text', text: 'DOCK CLOSED', x: p.x, y: p.y - 40, color: '#ff8a8a' });
        }
      } else if (!docked) this.dockT = Math.max(0, this.dockT - dt * 0.5);
    }

    // ---- spawning ----

    spawner(dt) {
      const spawns = (this.plan && this.plan.spawns) || ROUNDS[this.round].spawns;
      for (const [kind, [every, max0, group0]] of Object.entries(spawns)) {
        // (🖥️ Big Screen: more of them at once, to fill the width; not more of the ones that come for you)
        const k = !this.wide ? 1 : HUNTERS.has(kind) ? WIDE.hunt : WIDE.spawn;
        const max = Math.round(max0 * k);
        const group = Math.max(1, Math.round(group0 * k));
        this.spawnT[kind] = (this.spawnT[kind] ?? every * this.rand(0.3, 1)) - dt;
        if (this.spawnT[kind] > 0) continue;
        this.spawnT[kind] = every * this.rand(0.8, 1.2);
        const have = this.enemies.filter((e) => e.kind === kind && !e.sent).length;
        if (have >= max) continue;
        const n = Math.min(group, max - have);
        if (kind === 'butterfly') this.spawnFormation(n);
        else if (kind === 'invader') {
          const y = -30;
          const span = Math.min(this.F.w - 120, n * 70);
          for (let i = 0; i < n; i++) this.spawn('invader', { x: this.F.w / 2 - span / 2 + (n > 1 ? (span * i) / (n - 1) : span / 2), y, row: this.rand(110, 300) });
        } else if (kind === 'germ') {
          const x = this.rand(60, this.F.w - 60);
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
          x = this.nearX(50);
          y = this.rand(220, this.F.h - 60);
        } while (Math.hypot(x - this.player.x, y - this.player.y) < 200 && n++ < 30);
        this.pickups.push({ id: this.nextId++, kind: 'hand', x, y, vx: 0, vy: 0, t: 0, life: 7 });
      }
      if (this.classic) return; // (no gifts in Classic)
      this.boxT -= dt * (1 + (this.passives.luck || 0) * 0.25) * (this.mutator === 'gifts' ? 3 : 1);
      if (this.boxT <= 0) {
        this.boxT = this.rand(15, 21);
        this.pickups.push({ id: this.nextId++, kind: 'box', x: this.nearX(60), y: -20, vx: 0, vy: 70, t: 0, life: 14 });
      }
    }

    // A surprise in the middle of a wave (the same for everybody in the match, at the same moment)
    runHappening(id) {
      const p = this.player;
      if (id === 'storm') for (let i = 0; i < this.fill(18); i++) this.spawn('germ', { x: this.rand(30, this.F.w - 30), y: -20 - i * 28 });
      else if (id === 'hands') for (let i = 0; i < 6; i++) this.pickups.push({ id: this.nextId++, kind: 'hand', x: this.nearX(60), y: this.rand(220, this.F.h - 80), vx: 0, vy: 0, t: 0, life: 7 });
      else if (id === 'coins') for (let i = 0; i < this.fill(20); i++) this.pickups.push({ id: this.nextId++, kind: 'coin', value: 1, x: this.rand(30, this.F.w - 30), y: -20 - this.rand(0, 200), vx: 0, vy: 140, t: 0, life: 12 });
      else if (id === 'gifts') for (const x of this.rowXs(3, 200, this.nearC())) this.pickups.push({ id: this.nextId++, kind: 'box', x, y: -20, vx: 0, vy: 70, t: 0, life: 14 });
      else if (id === 'golden') this.goldenUntil = this.t + 8;
      else if (id === 'squadron') {
        this.spawnFormation(5);
        setTimeoutLike(this, 1.5, () => this.phase === 'wave' && this.spawnFormation(5));
      } else if (id === 'bombs') for (let i = 0; i < 4; i++) this.spawn('bomb');
      else if (id === 'meteors') {
        for (let k = 0; k < 3; k++) {
          setTimeoutLike(this, k * 1.2, () => {
            if (this.phase !== 'wave') return;
            const gap = this.rand(80, this.F.w - 80);
            for (let i = 0; i < this.fill(6); i++) {
              let x = this.rand(20, this.F.w - 20);
              if (Math.abs(x - gap) < 75) x = gap + (x < gap ? -75 : 75);
              this.foes.push({ x, y: -10 - this.rand(0, 120), vx: this.rand(-20, 20), vy: 300 * this.rand(0.85, 1.15), r: 12, icon: '☄️', life: 5 });
            }
          });
        }
      } else if (id === 'rockslide') this.rowXs(this.many(5), 125).forEach((x, i) => this.spawn('rock', { x, y: -40 - (i % 5) * 30 }));
      else if (id === 'invaders') {
        for (const row of [150, 230]) for (const x of this.rowXs(this.many(6), 92)) this.spawn('invader', { x, y: -30, row });
      } else if (id === 'blackout') this.effects.fog = Math.max(this.effects.fog || 0, 5);
      else if (id === 'blizzard') {
        this.gust(4, 1.2);
        setTimeoutLike(this, 6.5, () => this.phase === 'wave' && this.gust(3.5, 1.2));
      }
      else if (id === 'shrine') {
        // a shrine settles somewhere you can reach; it costs more in later rounds
        this.pickups.push({ id: this.nextId++, kind: 'shrine', cost: 10 + this.tier * 3, x: this.nearX(110), y: this.rand(330, 520), vx: 0, vy: 0, t: 0, life: 16, hold: 0 });
      }
      this.emit({ type: 'happening', id, x: p.x });
      this.emit({ type: 'sfx', name: EVENTS[id] && EVENTS[id].good ? 'powerup' : 'incoming' });
    }

    // Galaga: a squadron swoops in from one side, loops through the middle and takes its place in formation
    spawnFormation(n) {
      const side = this.random() < 0.5 ? -1 : 1;
      const slotY = this.rand(110, 220);
      const span = Math.min(this.F.w - 120, n * 74);
      const escort = this.wide && this.boss && !this.boss.entering;
      const mid = this.wide ? clamp(escort ? this.boss.x : this.player.x, FIELD.w / 2, this.F.w - FIELD.w / 2) : this.F.w / 2; // (see WIDE.dive)
      for (let i = 0; i < n; i++) {
        // (in from its side, as far from the middle as the normal field's edge: on 🖥️ Big Screen that is out of the
        // sky, not the far edge of the wide screen, which had them whipping through the middle twice as fast)
        const y0 = this.wide ? -40 : 40;
        const e = this.spawn('butterfly', { x: mid + side * (FIELD.w / 2 + 30), y: y0 });
        e.side = side;
        e.mid = mid;
        e.delay = i * 0.22;
        e.k = 0;
        e.sx0 = e.x;
        e.sy0 = y0;
        e.slotX = mid - span / 2 + (n > 1 ? (span * i) / (n - 1) : span / 2);
        e.slotY = slotY + (i % 2) * 34;
        if (escort) {
          e.escort = true;
          e.slotDX = e.slotX - mid;
        }
        e.stage = 'enter';
      }
    }

    spawn(kind, o = {}) {
      const def = ENEMIES[kind];
      // (enemies toughen up round by round, as you do; Classic's single gun gets gentler steps)
      // (Classic: tougher by a little every stage, up to the last stage of a Full game)
      const hpScale = this.classic ? 1 + Math.min(this.tier, CLASSIC.tierMax) * CLASSIC.hpPerTier : (1 + this.tier * 0.42) * (this.pacts.chaos ? 1.3 : 1);
      const spT = Math.min(this.tier, 6); // (speeds stop climbing after a while; health keeps going)
      const e = {
        id: this.nextId++, kind, x: o.x ?? this.rand(50, this.F.w - 50), y: o.y ?? -30, vx: 0, vy: 0, hp: Math.ceil(def.hp * hpScale), maxHp: 0,
        r: def.r, t: 0, flash: 0, sent: !!o.sent, life: o.life || 0, hitT: {},
      };
      // now and then a golden elite: tougher, bigger, and it drops a lot more
      const golden = this.goldenUntil > this.t;
      if (!o.sent && !o.minion && !o.body && kind !== 'bomb' && kind !== 'germ' && kind !== 'snake' && kind !== 'flake' && (this.tier >= 1 || golden) && this.random() < (golden ? 0.35 : 0.025 + spT * 0.012)) {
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
        e.to = { x: this.roamX(e.x), y: this.rand(60, this.F.h * 0.72) };
        e.k = 0;
        e.dur = Math.max(1.1, 3.2 - spT * 0.35);
        e.wob = this.rand(0, 6);
      }
      if (kind === 'germ') {
        e.vy = this.rand(150, 210) + spT * 12;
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
        e.x = e.dir > 0 ? -40 : this.F.w + 40;
        e.y = this.rand(90, 240);
        e.shootT = 1.2;
      }
      if (kind === 'bomb') {
        // the original's bombs: a fuse, a blast, then fire
        e.x = this.rand(60, this.F.w - 60);
        e.y = this.rand(160, this.F.h - 80);
        e.stage = 'fuse';
        e.timer = 2.4;
      }
      if (kind === 'aub' || kind === 'ghost') e.y = o.y ?? -40;
      if (kind === 'mine') {
        e.vy = 40 + spT * 4;
        e.wob = this.rand(0, 6);
      }
      if (kind === 'rock') {
        e.small = !!o.small;
        if (e.small) {
          e.r = 17;
          e.hp = e.maxHp = Math.ceil(2 * hpScale);
        }
        e.vx = this.rand(-40, 40);
        e.vy = this.rand(60, 110) + spT * 6;
        e.spin = this.rand(-2, 2);
        e.rot = 0;
      }
      if (kind === 'butterfly') {
        // (spawnFormation sets the real swoop; these defaults just keep a lone butterfly sensible)
        e.stage = 'enter';
        e.side = 1;
        e.delay = 0;
        e.k = 0;
        e.sx0 = e.x;
        e.sy0 = e.y;
        e.slotX = e.x;
        e.slotY = this.rand(110, 220);
      }
      if (kind === 'puffer') {
        e.vy = 55 + spT * 5;
        e.wob = this.rand(0, 6);
        e.stage = 'drift';
        e.r0 = e.r;
        e.puff = 0;
      }
      if (kind === 'squid') {
        e.stage = 'swim';
        e.zapT = this.rand(2.2, 3.6);
        e.dirA = Math.PI / 2 + this.rand(-0.6, 0.6);
        e.pulse = this.rand(0, 1);
      }
      if (kind === 'snake') {
        e.lead = null; // (the piece in front; none: it is a head)
        e.seg = 0;
        e.wob = this.rand(0, 6);
        e.dir = this.random() < 0.5 ? -1 : 1;
        e.ang = Math.PI / 2;
      }
      if (kind === 'snowman') {
        // slides down to a spot near the top, then stands there lobbing snowballs
        e.stage = 'in';
        e.stopY = this.rand(80, 290);
        e.lobT = this.rand(0.8, 1.6);
      }
      if (kind === 'penguin') {
        // (always from one side or the other, at about the height you are at)
        e.dir = this.random() < 0.5 ? 1 : -1;
        e.x = e.dir > 0 ? -30 : this.F.w + 30;
        e.y = clamp(this.player.y + this.rand(-35, 35), 120, this.F.h - 50);
        e.stage = 'in';
        e.aimT = 0;
      }
      if (kind === 'flake') {
        e.vy = this.rand(55, 85) + spT * 5;
        e.wob = this.rand(0, 6);
        e.spin = this.rand(-1.5, 1.5);
        e.rot = 0;
      }
      if (o.minion) e.minion = true;
      this.enemies.push(e);
      if (kind === 'snake' && !o.body) {
        // a sea serpent: the head, then six more pieces following on behind it
        let lead = e;
        for (let i = 1; i <= 6; i++) {
          const q = this.spawn('snake', { x: e.x, y: e.y - i * 22, body: true, sent: o.sent, minion: o.minion, life: o.life });
          q.lead = lead.id;
          q.seg = i;
          lead = q;
        }
      }
      return e;
    }

    // ---- weapons ----

    fireRate() {
      return (1 + (this.passives.rapid || 0) * 0.12 + (HEROES[this.hero].rate || 0)) * (this.effects.overdrive ? 1.6 : 1) * (this.effects.unicorn ? LUCKY.rushRate : 1) * (this.mutator === 'turbo' ? 1.2 : 1) * (this.pacts.fever ? 1.3 : 1);
    }

    might() {
      return (1 + (this.passives.might || 0) * 0.2 + (HEROES[this.hero].might || 0)) * (this.mutator === 'glass' ? 1.3 : 1) * (this.pacts.blood ? 1.5 : 1) * (this.superT > 0 ? 2 : 1) * (this.relics.tooth ? 1 + 0.15 * Math.max(0, this.maxHearts - this.hearts) : 1);
    }

    // remember where you have been (the Wingmen fly along it, like options in the old shooters)
    trailTick(dt) {
      this.trailT -= dt;
      if (this.trailT > 0) return;
      this.trailT = 0.03;
      this.ptrail.unshift({ x: this.player.x, y: this.player.y });
      if (this.ptrail.length > 48) this.ptrail.length = 48;
    }

    wingmen() {
      const L = this.weapons.wingmen || 0;
      if (!L) return [];
      const n = this.evolved.wingmen ? 5 : [1, 2, 2, 3, 4][L - 1];
      const out = [];
      for (let i = 0; i < n; i++) {
        const q = this.ptrail[Math.min(this.ptrail.length - 1, (i + 1) * 8)] || this.player;
        out.push({ x: q.x, y: q.y });
      }
      return out;
    }

    fire(dt) {
      const p = this.player;
      const docked = this.docked;
      this.rainbowOn = false;
      const rate = this.fireRate();
      const dmg = this.might();
      const cd = (id, every) => {
        this.cool[id] = (this.cool[id] ?? 0) - dt * rate * (1 + STARS.rate * (this.stars[id] || 0));
        if (this.cool[id] > 0) return false;
        this.cool[id] = every;
        return true;
      };
      const shot = (x, y, vx, vy, d, extra = {}) => this.shots.push({ x, y, vx, vy, dmg: d * dmg, r: extra.r || 6, pierce: extra.pierce || 0, kind: extra.kind || 'beam', hit: new Set(), life: extra.life || 1.6, blast: extra.blast || 0 });
      // the orbiters and the garlic work even while docked (they are always around you)
      const W = this.weapons;
      const E = this.evolved;
      if (W.orbit) this.orbitA += dt * (2.8 + (W.orbit >= 5 ? 1.2 : 0) + (E.orbit ? 1 : 0));
      if (W.garlic) {
        this.garlicT -= dt;
        if (this.garlicT <= 0) {
          this.garlicT = GARLIC.tick;
          this.garlicPulse = 1; // the renderer throbs the aura on every tick
          this.src = 'garlic';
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
      // (Classic: below the Mega Grin, the gun fans out one more beam at every level)
      const cg = this.classic && !E.beam ? CLASSIC_GUN[clamp(W.beam || 1, 1, 5) - 1] : null;
      if (W.beam && cd('beam', cg ? cg[0] : E.beam ? 0.15 : W.beam >= 3 ? 0.18 : 0.24)) {
        p.recoil = 1;
        if (cg) for (const [o, vx] of cg[1]) shot(p.x + o, p.y - 26, vx, -1000, 1);
        else {
          const lanes = E.beam ? [-32, -16, 0, 16, 32] : W.beam >= 4 ? [-14, 0, 14] : W.beam >= 2 ? [-8, 8] : [0];
          for (const o of lanes) shot(p.x + o, p.y - 26, 0, -1000, E.beam ? (this.classic ? CLASSIC.megaDmg : 1.6) : 1, E.beam ? { pierce: 5, kind: 'mega', r: 9 } : { pierce: W.beam >= 5 ? 2 : 0 });
        }
        // Starlight: every other volley throws a pair of stars too
        if (this.syn.starlight && (this.starTick = (this.starTick || 0) + 1) % 2 === 0) for (const s of [-1, 1]) shot(p.x + s * 10, p.y - 22, s * 240, -780, 0.8, { kind: 'star', r: 8 });
        this.emit({ type: 'sfx', name: 'pew', quiet: true, x: p.x });
      }
      if (W.spread && cd('spread', E.spread ? 0.32 : W.spread >= 4 ? 0.42 : W.spread >= 2 ? 0.5 : 0.6)) {
        const n = E.spread ? 9 : W.spread >= 5 ? 7 : W.spread >= 3 ? 5 : 3;
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (i - (n - 1) / 2) * (E.spread ? 0.17 : 0.2);
          p.recoil = 1;
          shot(p.x, p.y - 20, Math.cos(a) * (E.spread ? 820 : 720), Math.sin(a) * (E.spread ? 820 : 720), E.spread ? 1.4 : 1, { kind: 'star', r: E.spread ? 10 : 8, pierce: E.spread ? 1 : 0 });
        }
        this.emit({ type: 'sfx', name: 'twinkle', quiet: true, x: p.x });
      }
      if (W.zap && cd('zap', E.zap ? 0.55 : W.zap >= 3 ? 1.0 : 1.3)) {
        this.src = 'zap';
        const jumps = (E.zap ? 9 : 1 + W.zap) + (this.syn.prism ? 3 : 0);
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
          // the boss: lightning arcs up to it from you (or from the last thing it jumped to), and every jump left
          // goes into it
          if (this.boss && !hit.has(this.boss) && Math.hypot(this.boss.x - from.x, this.boss.y - from.y) < (from === p ? ZAP_BOSS_REACH : 300) && (!best || j === jumps - 1)) {
            hit.add(this.boss);
            pts.push({ x: this.boss.x, y: this.boss.y });
            this.hurtBoss(((E.zap ? 4 : W.zap >= 5 ? 3 : 2) + (jumps - j) * ZAP_BOSS_PER_JUMP) * dmg);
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
          this.emit({ type: 'sfx', name: 'zap', quiet: true, x: p.x });
        }
      }
      if (W.hearts && cd('hearts', E.hearts ? LOVE.evoCd : LOVE.cd[W.hearts >= 4 ? 2 : W.hearts >= 2 ? 1 : 0])) {
        const n = E.hearts ? 5 : W.hearts >= 5 ? 3 : W.hearts >= 3 ? 2 : 1;
        for (let i = 0; i < n; i++) shot(p.x + (i - (n - 1) / 2) * 18, p.y - 20, (i - (n - 1) / 2) * 120, -420, E.hearts ? LOVE.evoDmg : LOVE.dmg, { kind: 'heart', r: E.hearts ? 13 : 10, life: 3, blast: this.syn.lovebomb ? 50 : 0 });
        this.emit({ type: 'sfx', name: 'boing', quiet: true, x: p.x });
      }
      if (W.wingmen && cd('wingmen', E.wingmen ? WING.egap : W.wingmen >= 3 ? WING.gap3 : WING.gap)) {
        for (const o of this.wingmen()) {
          shot(o.x, o.y - 12, 0, -900, E.wingmen ? WING.edmg : WING.dmg, { kind: 'option', r: 5 });
          if (E.wingmen) {
            shot(o.x - 6, o.y - 12, -170, -880, 0.8, { kind: 'option', r: 5 });
            shot(o.x + 6, o.y - 12, 170, -880, 0.8, { kind: 'option', r: 5 });
          }
        }
        this.emit({ type: 'sfx', name: 'option', quiet: true, x: p.x });
      }
      // Air Strike: the wingmen launch little rockets too
      if (this.syn.airstrike && W.wingmen && cd('airstrike', 2)) {
        for (const o of this.wingmen()) this.shots.push({ x: o.x, y: o.y - 12, vx: 0, vy: -140, dmg: (1.6 + (W.rockets || 0) * 0.4) * dmg, r: 8, pierce: 0, kind: 'rocket', hit: new Set(), life: 0.9, blast: 44, cluster: false });
        this.emit({ type: 'sfx', name: 'rocket', quiet: true, x: p.x });
      }
      if (W.rainbow) {
        // a laser straight up: it hurts everything in its column, a few times a second
        this.rainbowOn = true;
        if (cd('rainbow', 0.1)) {
          this.src = 'rainbow';
          const lanes = E.rainbow ? [-22, 22] : [0];
          const half = (E.rainbow ? 26 : 6 + W.rainbow * 3) + (this.syn.prism ? 6 : 0);
          const d = (E.rainbow ? 1.3 : 0.35 + W.rainbow * 0.12) * dmg;
          for (const off of lanes) {
            const lx = p.x + off;
            for (const e of this.enemies) if (Math.abs(e.x - lx) < half + e.r && e.y < p.y) this.damage(e, d, true);
            const b = this.boss;
            if (b && !b.entering && Math.abs(b.x - lx) < half + b.r && b.y < p.y) this.hurtBoss(d);
          }
        }
      }
      // 🔫 the Blaster: a shotgun blast, strong up close, that shoves enemies back
      if (W.blaster && cd('blaster', E.blaster ? 0.5 : W.blaster >= 4 ? 0.62 : W.blaster >= 2 ? 0.72 : 0.85)) {
        const n = E.blaster ? 14 : [5, 5, 7, 8, 9][W.blaster - 1];
        const cone = E.blaster ? 0.62 : W.blaster >= 4 ? 0.55 : 0.45; // (half the spread, in radians)
        for (let i = 0; i < n; i++) {
          const ang = -Math.PI / 2 + (i / (n - 1) - 0.5) * 2 * cone + this.rand(-0.05, 0.05);
          const sp = this.rand(880, 1040);
          this.shots.push({ x: p.x, y: p.y - 24, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, dmg: (E.blaster ? 2.2 : 1.5) * dmg, r: 6, pierce: E.blaster ? 2 : W.blaster >= 5 ? 1 : 0, kind: 'pellet', hit: new Set(), life: E.blaster ? 0.5 : 0.4, push: E.blaster ? 16 : 8 });
        }
        p.recoil = 2;
        this.emit({ type: 'blasterFire', x: p.x, y: p.y - 34, big: !!E.blaster });
        this.emit({ type: 'sfx', name: 'blaster', x: p.x });
      }
      // 🔭 the Sniper Laser: a sight locks onto the toughest thing on screen (the boss first), then one laser shot goes
      // straight through it and everything else in the line (the Hyper Scope locks onto three, every shot a crit)
      if (W.scope) {
        const sn = this.snipe;
        if (sn) {
          sn.t += dt;
          // the sights follow what they are locked onto (if it dies, they hold where it was)
          for (const m of sn.marks) {
            const q = m.q;
            if (q && (q === this.boss ? !q.entering && q.hp > 0 : q.hp > 0 && this.enemies.includes(q))) {
              m.x = q.x + m.ox;
              m.y = q.y;
            } else m.q = null;
          }
          if (sn.t >= sn.dur) {
            this.snipe = null;
            const d = (E.scope ? 12 : [7, 9, 11, 14, 18][W.scope - 1]) * dmg;
            const half = E.scope ? 12 : W.scope >= 5 ? 10 : 6;
            for (const m of sn.marks) this.snipeLine(p.x, p.y - 30, m.x, m.y, d, half, !!E.scope);
          }
        } else if (cd('scope', E.scope ? 1.5 : [2.2, 2.1, 1.9, 1.8, 1.5][W.scope - 1])) {
          const marks = this.toughest(E.scope ? 3 : 1).map((q) => ({ q, x: q.x, y: q.y, ox: 0 }));
          // (the Hyper Scope with fewer than three things to aim at: the spare sights double up on the toughest)
          for (let i = 0; E.scope && marks.length && marks.length < 3; i++) marks.push({ ...marks[0], ox: i ? 22 : -22 });
          if (marks.length) {
            this.snipe = { t: 0, dur: E.scope ? 0.35 : W.scope >= 3 ? 0.4 : 0.55, marks };
            this.emit({ type: 'sfx', name: 'scopeAim', x: p.x });
          } else this.cool.scope = 0.25; // (nothing to aim at: look again in a moment)
        }
      }
      // 🌕 the Moon Cannon: it charges up (the moon in front of you fills in), then fires the moon through everything in
      // its way; it bursts at the top of the screen, or on the boss
      if (W.moon) {
        const before = this.moonF;
        this.moonF = Math.min(1, this.moonF + (dt * rate) / (E.moon ? 1.1 : [2.4, 2.2, 2, 1.85, 1.7][W.moon - 1]));
        if (before < 0.7 && this.moonF >= 0.7) this.emit({ type: 'sfx', name: 'moonCharge', x: p.x }); // (the last stretch whines up)
        if (this.moonF >= 1) {
          this.moonF = 0;
          const lv = W.moon;
          this.shots.push({ x: p.x, y: p.y - 90, vx: 0, vy: -360, dmg: (E.moon ? 23 : 5.5 + lv * 2.2) * dmg, r: E.moon ? 36 : 16 + lv * 2 + (lv >= 3 ? 4 : 0), pierce: 999, kind: 'moon', hit: new Set(), life: 3, blast: E.moon ? 150 : 66 + lv * 8 + (lv >= 5 ? 24 : 0), evo: !!E.moon });
          p.recoil = 3;
          this.emit({ type: 'moonFire', x: p.x, y: p.y - 90, big: !!E.moon });
          this.emit({ type: 'sfx', name: 'moonFire', x: p.x });
        }
      }
      // 🍿 the Popcorn Gatling: a minigun that spins up, fires a burst, then cools down (the Corn Storm never stops)
      if (W.popcorn) {
        const c = this.corn;
        c.t += dt * (c.on ? 1 : rate);
        if (!c.on && c.t >= CORN.cool) {
          c.on = true;
          c.t = 0;
          this.emit({ type: 'sfx', name: 'cornSpin', x: p.x });
        }
        if (c.on && !E.popcorn && c.t >= (W.popcorn >= 2 ? CORN.burst2 : CORN.burst)) {
          c.on = false;
          c.t = 0;
          this.emit({ type: 'sfx', name: 'cornStop', x: p.x });
        }
        if (c.on && cd('popcorn', E.popcorn ? 0.05 : W.popcorn >= 3 ? 0.06 : 0.075)) {
          const barrels = E.popcorn ? [-14, 0, 14] : W.popcorn >= 4 ? [-8, 8] : [0];
          for (const o of barrels) {
            const ang = -Math.PI / 2 + this.rand(-0.09, 0.09);
            this.shots.push({ x: p.x + o, y: p.y - 26, vx: Math.cos(ang) * 960, vy: Math.sin(ang) * 960, dmg: (E.popcorn ? CORN.edmg : CORN.dmg) * dmg, r: 5, pierce: 0, kind: 'corn', hit: new Set(), life: 1.1, pop: !!E.popcorn || W.popcorn >= 5 });
          }
          p.recoil = Math.max(p.recoil || 0, 0.6);
          this.emit({ type: 'sfx', name: 'corn', x: p.x });
        }
      }
      if (W.rockets && cd('rockets', E.rockets ? 0.7 : W.rockets >= 4 ? 0.9 : W.rockets >= 2 ? 1.05 : 1.25)) {
        const n = E.rockets ? 4 : [1, 1, 2, 2, 3][W.rockets - 1];
        for (let i = 0; i < n; i++) {
          this.shots.push({
            x: p.x + (i - (n - 1) / 2) * 22, y: p.y - 20, vx: (i - (n - 1) / 2) * 60, vy: -160, dmg: (2.4 + W.rockets * 0.6) * dmg * (E.rockets ? 1.4 : 1),
            r: 10, pierce: 0, kind: 'rocket', hit: new Set(), life: 0.95, blast: E.rockets ? 86 : 46 + W.rockets * 8, cluster: !!E.rockets,
          });
        }
        this.emit({ type: 'sfx', name: 'rocket', quiet: true, x: p.x });
      }
    }

    // a rocket goes off: everything near it takes the blast (the Fireworks Show adds a shower of sparks)
    explodeRocket(s) {
      s.life = 0;
      for (const e of this.enemies) if (Math.hypot(e.x - s.x, e.y - s.y) < s.blast + e.r) this.damage(e, s.dmg, true);
      const b = this.boss;
      if (b && !b.entering && Math.hypot(b.x - s.x, b.y - s.y) < s.blast + b.r) this.hurtBoss(s.dmg);
      if (s.cluster) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this.shots.push({ x: s.x, y: s.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, dmg: this.might(), r: 6, pierce: 0, kind: 'spark', hit: new Set(), life: 0.45 });
        }
      }
      this.emit({ type: 'rocketBoom', x: s.x, y: s.y, r: s.blast });
      this.emit({ type: 'sfx', name: 'rocketboom', quiet: true, x: s.x });
    }

    // (the Sniper Laser) the toughest things on screen: the boss first, then whatever has the most health left
    toughest(n) {
      const out = [];
      const b = this.boss;
      if (b && !b.entering && b.hp > 0) out.push(b);
      const es = this.enemies.filter((e) => e.hp > 0 && e.x > 0 && e.x < this.F.w && e.y > 0 && e.y < this.F.h).sort((x, y) => y.hp - x.hp);
      for (const e of es) {
        if (out.length >= n) break;
        out.push(e);
      }
      return out;
    }

    // one sniper laser: from (x0, y0) through (x1, y1) to the edge of the field, hurting everything along the way
    snipeLine(x0, y0, x1, y1, d, half, sure = false, o = {}) {
      let dx = x1 - x0;
      let dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 1) {
        dx = 0;
        dy = -1;
      } else {
        dx /= len;
        dy /= len;
      }
      const out = Math.min(dx > 0 ? (this.F.w - x0) / dx : dx < 0 ? -x0 / dx : 1e9, dy > 0 ? (this.F.h - y0) / dy : dy < 0 ? -y0 / dy : 1e9);
      const on = (q, r) => {
        const along = (q.x - x0) * dx + (q.y - y0) * dy;
        return along > -r && along < out + r && Math.abs((q.x - x0) * dy - (q.y - y0) * dx) < half + r;
      };
      this.src = o.src || 'scope';
      let hits = 0;
      const struck = [];
      for (const e of this.enemies) {
        if (e.hp <= 0 || !on(e, e.r)) continue;
        e.kx = dx;
        e.ky = dy;
        this.damage(e, d, false, sure);
        struck.push(e);
        hits++;
      }
      // Railgun: everything the Sniper Laser goes through zaps the nearest thing next to it
      if (this.syn.railgun && !o.src && struck.length) {
        for (const e of struck) {
          let best = null;
          let bd = 170;
          for (const g of this.enemies) {
            if (g.hp <= 0 || struck.includes(g)) continue;
            const dd = Math.hypot(g.x - e.x, g.y - e.y);
            if (dd < bd) {
              bd = dd;
              best = g;
            }
          }
          if (!best) continue;
          this.damage(best, d * 0.5, true);
          this.zaps.push({ pts: [{ x: e.x, y: e.y }, { x: best.x, y: best.y }], life: 0.25 });
        }
        this.emit({ type: 'sfx', name: 'zap', quiet: true, x: x0 });
      }
      const b = this.boss;
      if (b && !b.entering && b.hp > 0 && on(b, b.r)) {
        const crit = sure || this.random() < this.critChance();
        this.hurtBoss(d * (crit ? this.critMult() : 1));
        this.emit({ type: 'dmg', x: b.x, y: b.y, n: d * (crit ? this.critMult() : 1), crit, boss: true });
        hits++;
      }
      const x2 = x0 + dx * out;
      const y2 = y0 + dy * out;
      this.snipes.push({ x0, y0, x1: x2, y1: y2, half, life: 0.32, max: 0.32, evo: sure, noon: !!o.noon });
      this.emit({ type: 'snipe', x0, y0, x1: x2, y1: y2, hits, evo: sure, noon: !!o.noon });
      this.emit({ type: 'sfx', name: o.sfx || 'scopeFire', x: x0 });
    }

    // (the Moon Cannon) the moon bursts: everything near it takes the blast, the boss a third as much again
    moonBurst(s) {
      s.life = 0;
      for (const e of this.enemies) if (e.hp > 0 && Math.hypot(e.x - s.x, e.y - s.y) < s.blast + e.r) this.damage(e, s.dmg, true);
      const b = this.boss;
      if (b && !b.entering && Math.hypot(b.x - s.x, b.y - s.y) < s.blast + b.r) {
        this.hurtBoss(s.dmg * 1.3);
        this.emit({ type: 'dmg', x: b.x, y: b.y, n: s.dmg * 1.3, crit: true, boss: true });
      }
      this.emit({ type: 'moonBoom', x: s.x, y: s.y, r: s.blast, big: !!s.evo });
      this.emit({ type: 'sfx', name: 'moonBoom', x: s.x });
    }

    garlicRadius() {
      const L = this.weapons.garlic || 0;
      return L ? (GARLIC.r0 + L * GARLIC.rL) * (this.evolved.garlic ? 1.6 : 1) : 0;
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
        this.src = s.src || SHOT_SRC[s.kind] || 'beam';
        if (s.kind === 'rocket') {
          // rockets speed up as they climb, and go off on the first thing they touch (or at the end of their fuse)
          s.vy -= 900 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.life -= dt;
          let boom = s.life <= 0 || s.y < 10;
          if (!boom) for (const e of this.enemies) if (Math.hypot(e.x - s.x, e.y - s.y) < e.r + s.r) boom = true;
          const bb = this.boss;
          if (!boom && bb && !bb.entering && Math.hypot(bb.x - s.x, bb.y - s.y) < bb.r + s.r) boom = true;
          if (boom) this.explodeRocket(s);
          continue;
        }
        if (s.kind === 'moon') {
          // the moon rolls on up through everything (hurting each thing once), and bursts at the top or on the boss
          s.vy -= 260 * dt;
          s.y += s.vy * dt;
          s.life -= dt;
          // Eclipse: it pulls in the enemies around it as it passes
          if (this.syn.eclipse) {
            const k = Math.min(1, dt * 4);
            for (const e of this.enemies) {
              if (e.hp <= 0 || s.hit.has(e.id) || e.kind === 'bomb' || Math.hypot(e.x - s.x, e.y - s.y) > s.r + ECLIPSE_REACH) continue;
              e.x += (s.x - e.x) * k;
              e.y += (s.y - e.y) * k;
              if (e.from) e.from = { x: e.x, y: e.y };
            }
          }
          // (Moonrise's giant moon wipes out the bullets in its way)
          if (s.giant && this.foes.length) this.foes = this.foes.filter((f) => Math.hypot(f.x - s.x, f.y - s.y) > s.r + (f.r || 6));
          for (const e of this.enemies) {
            if (e.hp <= 0 || s.hit.has(e.id) || Math.hypot(e.x - s.x, e.y - s.y) >= e.r + s.r) continue;
            s.hit.add(e.id);
            e.kx = 0;
            e.ky = -1;
            this.damage(e, s.dmg);
          }
          const mb = this.boss;
          if ((mb && !mb.entering && Math.hypot(mb.x - s.x, mb.y - s.y) < mb.r + s.r) || s.y < 40 || s.life <= 0) this.moonBurst(s);
          continue;
        }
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
        // Riot Shield: the Blaster's pellets knock enemy bullets out of the air
        if (s.kind === 'pellet' && this.syn.riot && this.foes.length) {
          let knocked = null;
          this.foes = this.foes.filter((f) => {
            if (Math.hypot(f.x - s.x, f.y - s.y) > s.r + (f.r || 6) + 6) return true;
            knocked = f;
            return false;
          });
          if (knocked && this.t - (this.lastEat || 0) > 0.06) {
            this.lastEat = this.t;
            this.emit({ type: 'eat', x: knocked.x, y: knocked.y });
          }
        }
        for (const e of this.enemies) {
          if (s.hit.has(e.id)) continue;
          if (Math.hypot(e.x - s.x, e.y - s.y) < e.r + s.r) {
            const v = Math.hypot(s.vx, s.vy) || 1;
            e.kx = s.vx / v;
            e.ky = s.vy / v;
            this.damage(e, s.dmg);
            s.hit.add(e.id);
            if (s.push && e.kind !== 'bomb' && e.hp > 0) {
              // (the Blaster) the pellet shoves it back
              e.x = clamp(e.x + e.kx * s.push, 0, this.F.w);
              e.y = Math.max(-20, e.y + e.ky * s.push);
              if (e.from) e.from = { x: e.x, y: e.y };
            }
            if (s.pop) {
              // (the Popcorn Gatling) the kernel pops into bits
              for (let i = 0; i < 3; i++) {
                const ang = this.rand(0, Math.PI * 2);
                this.shots.push({ x: s.x, y: s.y, vx: Math.cos(ang) * 380, vy: Math.sin(ang) * 380, dmg: s.dmg * 0.5, r: 4, pierce: 0, kind: 'bit', hit: new Set([e.id]), life: 0.22 });
              }
              s.pop = false;
            }
            if (s.blast) {
              // a Love Bomb goes off
              this.explodeRocket(s);
              break;
            }
            if (s.pierce-- <= 0) {
              s.life = 0;
              break;
            }
          }
        }
        const b = this.boss;
        if (s.life > 0 && b && !b.entering && Math.hypot(b.x - s.x, b.y - s.y) < b.r + s.r) {
          const crit = this.random() < this.critChance();
          this.hurtBoss(s.dmg * (crit ? this.critMult() : 1));
          this.emit({ type: 'dmg', x: s.x, y: s.y, n: s.dmg * (crit ? this.critMult() : 1), crit, boss: true });
          if (s.blast) this.explodeRocket(s);
          s.life = 0;
        }
      }
      this.shots = this.shots.filter((s) => s.life > 0 && s.y > -40 && s.y < this.F.h + 20 && s.x > -40 && s.x < this.F.w + 40);
      // orbiters: contact damage, once in a while per enemy
      const orbs = this.orbiters();
      if (orbs.length) {
        this.src = 'orbit';
        // Gravity Well: the planets eat enemy bullets
        if (this.syn.gravity && this.foes.length) {
          let ate = null;
          this.foes = this.foes.filter((f) => {
            const hit = orbs.some((o) => Math.abs(f.x - o.x) < 18 + f.r && Math.abs(f.y - o.y) < 18 + f.r);
            if (hit) ate = f;
            return !hit;
          });
          if (ate && this.t - (this.lastEat || 0) > 0.1) {
            this.lastEat = this.t;
            this.emit({ type: 'eat', x: ate.x, y: ate.y });
          }
        }
        const d = (this.weapons.orbit >= 3 ? 2 : 1.5) * (this.evolved.orbit ? 2 : 1) * (this.syn.stinky ? 2 : 1) * this.might();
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

    // the weapon doing the damage right now: ★ its power stars; (Classic) the guns past the Mega Grin hit softer
    starMult() {
      if (this.classic) return this.src !== 'beam' && this.weapons[this.src] ? (this.nightmare ? NIGHTMARE : CLASSIC).extraDmg : 1;
      const n = this.stars[this.src];
      return n ? 1 + STARS.dmg * n : 1;
    }

    damage(e, d, quiet = false, sure = false) {
      if (e.hp <= 0) return;
      d *= this.starMult();
      const crit = sure || (!quiet && this.random() < this.critChance()); // now and then a critical hit: double damage, a big number
      if (crit) d *= this.critMult();
      this.tally(Math.min(d, e.hp));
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
      const mult = (1 + Math.min(this.chain, 50) * 0.04) * (e.elite ? 3 : 1) * (e.small ? 0.4 : 1);
      // (Classic's spread gun mows down far more, so each kill there is worth a little less: scores, and the hat
      // tickets they win, come out about the same in both modes)
      this.addScore(def.pts * mult * (this.mutator === 'poo' && e.kind === 'poo' ? 2 : 1) * (this.nightmare ? NIGHTMARE.killPts : this.classic ? CLASSIC.killPts : 1));
      if (this.nightmare && !this.noPop) this.revenge(e);
      if (e.kind === 'mine' && !this.noPop) {
        // a mine bursts into a ring of bullets (shoot it from afar)
        const off = this.rand(0, Math.PI);
        const spd = 160 + Math.min(this.tier, 6) * 6;
        for (let i = 0; i < 8; i++) {
          const a = off + (i / 8) * Math.PI * 2;
          this.foes.push({ x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 7, life: 4 });
        }
        this.emit({ type: 'sfx', name: 'minepop', x: e.x });
      }
      if (e.kind === 'rock' && !e.small) {
        // a big rock splits in two
        for (const side of [-1, 1]) {
          const bit = this.spawn('rock', { x: e.x + side * 12, y: e.y, small: true, minion: true });
          bit.vx = side * this.rand(90, 150);
          bit.vy = Math.max(60, e.vy * 0.8);
        }
      }
      const steal = !this.classic && HEROES[this.hero].lifesteal; // (in Classic the heroes are just faces)
      if (steal && this.kills % steal === 0 && this.hearts < this.maxHearts) {
        this.hearts += 1;
        this.emit({ type: 'text', text: '🩸 +1 ❤️', x: this.player.x, y: this.player.y - 50, color: '#ff6b81' });
      }
      if (e.elite) {
        if (!this.classic) {
          for (let i = 0; i < 4; i++) this.pickups.push({ id: this.nextId++, kind: 'coin', value: 2, x: e.x + this.rand(-30, 30), y: e.y, vx: this.rand(-120, 120), vy: this.rand(-200, -60), t: 0, life: 10 });
          if (this.random() < 0.3) this.pickups.push({ id: this.nextId++, kind: 'box', x: e.x, y: e.y, vx: 0, vy: 40, t: 0, life: 12 });
        }
        this.emit({ type: 'text', text: 'ELITE!', x: e.x, y: e.y - 30, color: '#ffd23f', big: true });
      }
      // a defused bomb: no blast
      if (e.kind === 'bomb' && e.stage === 'fuse') this.emit({ type: 'text', text: 'DEFUSED!', x: e.x, y: e.y - 30, color: '#7dffb0' });
      // the Volcano: it erupts, and the fire catches whatever is close (only a couple of eruptions deep)
      if (this.relics.volcano && (this.erupting || 0) < 2 && !this.noPop) {
        this.erupting = (this.erupting || 0) + 1;
        const src = this.src;
        this.src = 'volcano';
        const d = 1.2 * this.might();
        for (const o of this.enemies) if (o !== e && o.hp > 0 && Math.hypot(o.x - e.x, o.y - e.y) < 62 + o.r) this.damage(o, d, true);
        this.src = src;
        this.erupting -= 1;
        this.emit({ type: 'erupt', x: e.x, y: e.y });
      }
      if (this.relics.ice && this.kills % 15 === 0) this.freezeAt(e.x, e.y, 170, 2);
      if (this.relics.bell && this.kills % BELL.every === 0) this.ringBell();
      if (e.elite && !this.classic && this.brng() < 0.25) this.pickups.push({ id: this.nextId++, kind: 'clock', x: e.x, y: e.y, vx: 0, vy: -80, t: 0, life: 10 });
      if (this.relics.bone && this.random() < 0.01) this.pickups.push({ id: this.nextId++, kind: 'heart', x: e.x, y: e.y, vx: 0, vy: -60, t: 0, life: 10 });
      this.burst(e, 14);
      this.emit({ type: 'sfx', name: e.kind === 'bomb' ? 'pop' : 'kill', quiet: true, x: e.x });
      // drops: XP always, sometimes a coin, now and then a gift (Classic: now and then a 🆙, and that is all)
      if (this.classic) this.classicDrop(e);
      else {
        const luck = this.passives.luck || 0;
        this.pickups.push({ id: this.nextId++, kind: def.xp >= 5 || e.elite ? 'gem5' : 'gem', value: e.small ? 1 : def.xp * (e.elite ? 3 : 1), x: e.x, y: e.y, vx: this.rand(-40, 40), vy: this.rand(-80, -20), t: 0, life: 12 });
        if (this.random() < 0.32 + luck * 0.04 || def.xp >= 5) this.pickups.push({ id: this.nextId++, kind: 'coin', value: def.xp >= 5 ? 3 : 1, x: e.x + 10, y: e.y, vx: this.rand(-60, 60), vy: this.rand(-120, -40), t: 0, life: 10 });
        if (this.random() < 0.012 + luck * 0.006) this.pickups.push({ id: this.nextId++, kind: 'box', x: e.x, y: e.y, vx: 0, vy: 40, t: 0, life: 12 });
        // Caramel Corn: a popcorn kill drops a coin as well
        if (this.syn.caramel && this.src === 'popcorn') this.pickups.push({ id: this.nextId++, kind: 'coin', value: 1, x: e.x - 10, y: e.y, vx: this.rand(-60, 60), vy: this.rand(-140, -60), t: 0, life: 10 });
      }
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

    // (Nightmare) a dying enemy spits a slow bullet at you (a golden elite, a ring of them); never from right next to
    // you, and never germs (there are far too many of them)
    revenge(e) {
      if (e.kind === 'germ' || e.kind === 'mine') return;
      const p = this.player;
      if (Math.hypot(e.x - p.x, e.y - p.y) < NIGHTMARE.revengeNear || e.y < 0 || e.y > this.F.h) return;
      const spd = NIGHTMARE.revenge;
      if (e.elite) {
        const off = this.rand(0, Math.PI);
        for (let i = 0; i < 8; i++) {
          const a = off + (i / 8) * Math.PI * 2;
          this.foes.push({ x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 7, life: 5, revenge: true });
        }
      } else {
        const a = Math.atan2(p.y - e.y, p.x - e.x);
        this.foes.push({ x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 7, life: 5, revenge: true });
      }
    }

    hurtBoss(d) {
      const b = this.boss;
      if (!b || b.hp <= 0 || b.entering) return;
      d *= this.starMult();
      if (b.shieldT > 0) {
        // a Shielded boss's bubble takes it
        if (this.t - (b.lastBlock || 0) > 0.5) {
          b.lastBlock = this.t;
          this.emit({ type: 'text', text: 'BLOCKED', x: b.x, y: b.y - b.r - 20, color: '#9be7ff' });
        }
        return;
      }
      this.tally(Math.min(d, b.hp));
      b.hp -= d;
      b.flash = 0.1;
      b.lastHit = b.t;
      if (!b.enraged && b.hp < b.maxHp * (b.rageAt || 0.5)) {
        b.enraged = true;
        this.emit({ type: 'text', text: b.def.sweat ? 'SWEATY MODE! 💦' : 'ENRAGED!', x: b.x, y: b.y - 90, color: b.def.sweat ? '#7fd8ff' : '#ff5a5a', big: true });
        this.emit({ type: 'sfx', name: 'roar' });
        this.emit({ type: 'enraged', boss: b.id, x: b.x, y: b.y });
      }
      if (b.hp <= 0) this.bossDown();
    }

    bossDown() {
      const b = this.boss;
      this.bosses += 1;
      if (this.relics.juice && this.hearts < this.maxHearts && !this.pacts.zombie) {
        this.hearts = Math.min(this.maxHearts, this.hearts + 2);
        this.emit({ type: 'sfx', name: 'heal' });
        this.emit({ type: 'text', text: '🧃 +2 ❤️', x: this.player.x, y: this.player.y - 60, color: '#7dffb0' });
      }
      this.addScore(SCORE.boss * (this.tier + 1) * (this.mutator === 'giants' ? 2 : 1));
      this.burst(b, 60, true);
      this.emit({ type: 'bossDown', boss: b.id });
      this.emit({ type: 'sfx', name: 'bossdown' });
      this.emit({ type: 'flash' });
      if (this.classic) {
        // Classic: the boss leaves a 🆙 and a ❤️, and both fly straight to you
        // (Nightmare: the ❤️ only if you beat it without being hit; that is the only healing there is)
        this.dropUp(b.x - 30, b.y, { vx: -90, vy: -220, pop: 0.6, home: true, life: 60 });
        const flawless = this.nightmare && !this.bossHit;
        if (!this.nightmare || flawless) this.pickups.push({ id: this.nextId++, kind: 'heart', x: clamp(b.x + 30, 30, this.F.w - 30), y: clamp(b.y, 30, this.F.h - 60), vx: 90, vy: -220, t: 0, life: 60, pop: 0.6, home: true });
        if (flawless) {
          this.flawless += 1;
          this.addScore(NIGHTMARE.flawlessPts * (this.tier + 1));
          this.emit({ type: 'flawless', x: b.x, y: b.y, pts: NIGHTMARE.flawlessPts * (this.tier + 1) });
        }
      } else {
        // a shower of loot
        for (let i = 0; i < 14; i++) this.pickups.push({ id: this.nextId++, kind: i % 3 ? 'gem5' : 'coin', value: i % 3 ? 5 : 3, x: b.x + this.rand(-60, 60), y: b.y + this.rand(-40, 40), vx: this.rand(-160, 160), vy: this.rand(-200, 0), t: 0, life: 14 });
      }
      // and a treasure chest 🧰: open it for a relic (rarer ones later in the game)
      if (!b.def.final && !this.classic) {
        const roll = this.random();
        const rarity = roll < 0.05 + this.tier * 0.035 ? 'legendary' : roll < 0.4 + this.tier * 0.055 ? 'rare' : 'common';
        this.pickups.push({ id: this.nextId++, kind: 'chest', rarity, x: clamp(b.x, 80, this.F.w - 80), y: clamp(b.y, 60, 400), vx: 0, vy: 0, t: 0, life: 999 });
        this.emit({ type: 'chestDrop', rarity, x: b.x, y: b.y });
      }
      this.boss = null;
      this.foes = [];
      this.beams = [];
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
        // (❄️ frozen: it stays put, its clocks stopped; touching it still hurts)
        const ice = e.frozen > 0;
        if (ice) e.frozen -= dt;
        switch (ice ? '' : e.kind) {
          case 'poo': {
            e.k += dt / e.dur;
            const k = easeInOut(Math.min(1, e.k));
            e.x = e.from.x + (e.to.x - e.from.x) * k;
            e.y = e.from.y + (e.to.y - e.from.y) * k;
            if (e.k >= 1) {
              e.from = { x: e.x, y: e.y };
              e.to = { x: this.roamX(e.x), y: this.rand(60, this.F.h - 40) };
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
            const spT = Math.min(this.tier, 6);
            // (Nightmare: a boss's chasing aubergines go at the slower pace of a sent one)
            const sp = e.kind === 'aub' ? (e.sent || (this.nightmare && e.minion) ? 96 + spT * 10 : 120 + spT * 14) : 70 + spT * 8;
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
                const sp = 430 + Math.min(this.tier, 6) * 20;
                e.vx = Math.cos(e.ang) * sp;
                e.vy = Math.sin(e.ang) * sp;
                e.stage = 'dive';
              }
            } else {
              e.x += e.vx * dt;
              e.y += e.vy * dt;
              if (e.x < -60 || e.x > this.F.w + 60 || e.y < -80) e.gone = true;
            }
            break;
          case 'butterfly':
            this.moveButterfly(e, dt);
            break;
          case 'puffer':
            this.movePuffer(e, dt);
            break;
          case 'squid':
            this.moveSquid(e, dt);
            break;
          case 'snake':
            this.moveSnake(e, dt);
            break;
          case 'snowman':
            this.moveSnowman(e, dt);
            break;
          case 'penguin':
            this.movePenguin(e, dt);
            break;
          case 'flake':
            e.y += e.vy * dt;
            e.x += Math.sin(e.t * 1.1 + e.wob) * 48 * dt + this.wind * 60 * dt;
            e.rot += e.spin * dt;
            break;
          case 'mine':
            e.y += e.vy * dt;
            e.x += Math.sin(e.t * 1.5 + e.wob) * 22 * dt;
            break;
          case 'rock':
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            e.rot += e.spin * dt;
            if (e.x < e.r || e.x > this.F.w - e.r) {
              e.vx *= -1;
              e.x = clamp(e.x, e.r, this.F.w - e.r);
            }
            break;
          case 'invader':
            if (e.y < e.row) e.y += e.vy * dt;
            else {
              e.x += e.dir * 70 * dt;
              if (e.x < 40 || e.x > this.F.w - 40) e.dir *= -1;
              e.shootT -= dt;
              if (e.shootT <= 0) {
                if (this.nightmare) {
                  // (Nightmare: more often, and aimed at you)
                  e.shootT = this.rand(1.4, 2.5);
                  const a = Math.atan2(p.y - e.y - 20, p.x - e.x);
                  this.foes.push({ x: e.x, y: e.y + 20, vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, r: 7, life: 5, pink: this.pinkRoll() });
                } else {
                  e.shootT = this.rand(2, 3.4);
                  this.foes.push({ x: e.x, y: e.y + 20, vx: 0, vy: 260, r: 7, life: 5, pink: this.pinkRoll() });
                }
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
              // (Nightmare: a fan of three)
              for (const da of this.nightmare ? [-0.2, 0, 0.2] : [0]) this.foes.push({ x: e.x, y: e.y, vx: Math.cos(a + da) * 270, vy: Math.sin(a + da) * 270, r: 8, life: 5, pink: this.pinkRoll() });
            }
            if ((e.dir > 0 && e.x > this.F.w + 60) || (e.dir < 0 && e.x < -60)) e.gone = true;
            break;
          case 'bomb':
            e.timer -= dt;
            if (e.timer <= 0) {
              if (e.stage === 'fuse') {
                e.stage = 'boom';
                e.timer = 0.9;
                this.emit({ type: 'sfx', name: 'boom', x: e.x });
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
        // ❄️ a snowflake doesn't hurt: it chills you and melts
        if (e.kind === 'flake') {
          if (this.alive && !this.docked && Math.hypot(e.x - p.x, e.y - p.y) < this.reachOf(e.r)) this.chillBy(e);
          continue;
        }
        // touching an enemy hurts (a fizzing bomb does not; its blast and its fire do)
        const reach = e.kind === 'bomb' ? (e.stage === 'boom' ? 82 : e.stage === 'fire' ? 44 : -999) : e.r;
        if (reach > 0 && Math.hypot(e.x - p.x, e.y - p.y) < this.reachOf(reach)) this.hurtPlayer(e.kind);
      }
      this.enemies = this.enemies.filter((e) => e.hp > 0 && !e.gone && e.y < this.F.h + 60);
    }

    // 🐡 drifts down; come close (or leave it long enough) and it puffs up, a yellow ring round it, then bursts into
    // a ring of spines. Pop it before it bursts and it just pops.
    movePuffer(e, dt) {
      const p = this.player;
      if (e.stage === 'drift') {
        e.y += e.vy * dt;
        e.x += Math.sin(e.t * 1.3 + e.wob) * 26 * dt;
        if (e.y > 70 && (Math.hypot(e.x - p.x, e.y - p.y) < 175 + e.r0 || e.t > 7)) {
          e.stage = 'puff';
          e.puff = 0;
          this.emit({ type: 'sfx', name: 'puff', x: e.x });
        }
        return;
      }
      e.puff = Math.min(1, e.puff + dt / 0.85);
      e.r = e.r0 * (1 + 0.6 * e.puff);
      if (e.puff < 1) return;
      const off = this.rand(0, Math.PI);
      const spd = 190 + Math.min(this.tier, 6) * 8;
      for (let i = 0; i < 10; i++) {
        const a = off + (i / 10) * Math.PI * 2;
        this.foes.push({ x: e.x, y: e.y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: 6, life: 4, spine: true, pink: this.pinkRoll() });
      }
      e.gone = true;
      this.emit({ type: 'pufferPop', x: e.x, y: e.y });
      this.emit({ type: 'sfx', name: 'pufferPop', x: e.x });
    }

    // ⛄ slides down to its spot, then lobs a snowball at you every few seconds (a yellow circle shows where it will
    // land: be somewhere else by then); after a while it slides off the bottom
    moveSnowman(e, dt) {
      if (e.stage === 'in') {
        e.y = Math.min(e.stopY, e.y + 130 * dt);
        if (e.y >= e.stopY) e.stage = 'stand';
        return;
      }
      if (e.stage === 'leave') {
        e.y += 150 * dt;
        return;
      }
      e.lobT -= dt;
      if (e.lobT <= 0) {
        e.lobT = this.rand(2.1, 2.9) - Math.min(this.tier, 6) * 0.1;
        // two at a time: one where you are, one a little ahead of you (the way you are heading; or just beside you)
        const p = this.player;
        let lx = clamp(p.tx - p.x, -120, 120) * 0.8;
        let ly = clamp(p.ty - p.y, -120, 120) * 0.8;
        if (Math.hypot(lx, ly) < 60) {
          const a = this.rand(0, Math.PI * 2);
          lx = Math.cos(a) * 85;
          ly = Math.sin(a) * 85;
        }
        this.lob(e.x, e.y - e.r * 0.4, p.x, p.y);
        setTimeoutLike(this, 0.18, () => e.hp > 0 && this.lob(e.x, e.y - e.r * 0.4, p.x + lx, p.y + ly));
      }
      if (e.t > 15) e.stage = 'leave';
    }

    // 🐧 waddles in from the side, shows a yellow lane right across the screen, then belly-slides along it and away
    movePenguin(e, dt) {
      if (e.stage === 'in') {
        e.x += e.dir * 95 * dt;
        if ((e.dir > 0 && e.x >= 36) || (e.dir < 0 && e.x <= this.F.w - 36)) {
          e.stage = 'aim';
          e.aimT = PENGUIN.warn;
          this.emit({ type: 'sfx', name: 'squawk', x: e.x });
        }
      } else if (e.stage === 'aim') {
        e.aimT -= dt;
        if (e.aimT <= 0) {
          e.stage = 'slide';
          this.emit({ type: 'sfx', name: 'slide', x: e.x });
        }
      } else {
        e.x += e.dir * (PENGUIN.speed + Math.min(this.tier, 6) * 15) * dt;
        if (e.x < -60 || e.x > this.F.w + 60) e.gone = true;
      }
    }

    // ❄️ a snowflake melts on you: you are chilled (a bit slower) for a moment (⛸️ Ice Skates: not at all)
    chillBy(e) {
      e.gone = true;
      this.emit({ type: 'chill', x: e.x, y: e.y, skates: !!this.relics.skates });
      if (this.relics.skates || this.unstoppable()) return;
      this.effects.chill = Math.min(SNOW.chillMax, (this.effects.chill || 0) + SNOW.chill);
      this.emit({ type: 'sfx', name: 'chill', x: e.x });
    }

    // ⛄ throws a snowball in a high arc: it sails over everything, then lands right where you were
    lob(x0, y0, x1, y1, o = {}) {
      x1 = clamp(x1, 20, this.F.w - 20);
      y1 = clamp(y1, 60, this.F.h - 20);
      this.foes.push({ x: x0, y: y0, vx: 0, vy: 0, r: o.big ? 16 : 12, life: 9, big: !!o.big, lob: { t: 0, dur: o.dur || SNOW.lob, x0, y0, x1, y1 } });
      this.emit({ type: 'sfx', name: 'lobThrow', x: x0, quiet: true });
    }

    // ...and splats: it hurts right there, and bursts into icy shards
    splat(f) {
      f.life = 0;
      const p = this.player;
      const rad = f.big ? SNOW.splat + 8 : SNOW.splat;
      if (Math.hypot(f.x - p.x, f.y - p.y) < this.reachOf(rad)) this.hurtPlayer('snowball');
      const n = f.big ? SNOW.shards + 2 : SNOW.shards;
      const off = this.rand(0, Math.PI);
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2;
        this.foes.push({ x: f.x, y: f.y, vx: Math.cos(a) * SNOW.shardSpd, vy: Math.sin(a) * SNOW.shardSpd, r: 6, life: SNOW.shardLife, shard: true });
      }
      this.emit({ type: 'splat', x: f.x, y: f.y, r: rad });
      this.emit({ type: 'sfx', name: 'splat', x: f.x });
    }

    // ☃️ the Snow Buddy rides beside you (on the inside, near a wall)
    buddySpot() {
      const p = this.player;
      return { x: p.x + (p.x > this.F.w - 70 ? -36 : 36), y: p.y + 8 };
    }

    // ☃️ ...and lobs a snowball at the nearest enemy (or the boss) now and then
    buddyTick(dt) {
      if (this.phase !== 'wave' && this.phase !== 'boss') return;
      this.buddyT = (this.buddyT ?? BUDDY.every) - dt;
      if (this.buddyT > 0) return;
      const at = this.buddySpot();
      let best = null;
      let bd = 460;
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.y < 10 || e.kind === 'flake') continue;
        const d = Math.hypot(e.x - at.x, e.y - at.y);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      const tgt = best || (this.boss && !this.boss.entering ? this.boss : null);
      if (!tgt) {
        this.buddyT = 0.3;
        return;
      }
      this.buddyT = BUDDY.every;
      this.friendlyLob(at.x, at.y - 14, tgt.x, tgt.y, { fly: BUDDY.fly, r: BUDDY.r, dmg: BUDDY.dmg, src: 'buddy', kind: 'snow' });
      this.emit({ type: 'sfx', name: 'lobThrow', x: at.x, quiet: true });
    }

    // 🛷 the Sleigh Ride: every few seconds a sleigh flies across the top, dropping presents on whatever is below
    sleighTick(dt) {
      if (this.phase !== 'wave' && this.phase !== 'boss') return;
      const s = this.sleigh;
      if (!s) {
        this.sleighT = (this.sleighT ?? SLEIGH.every / 2) - dt;
        if (this.sleighT > 0) return;
        this.sleighT = SLEIGH.every;
        const dir = this.random() < 0.5 ? 1 : -1;
        this.sleigh = { t: 0, dir, x: dir > 0 ? -90 : this.F.w + 90, y: SLEIGH.y, next: 0 };
        this.emit({ type: 'sfx', name: 'sleigh' });
        return;
      }
      s.t += dt;
      const u = s.t / SLEIGH.cross;
      s.x = s.dir > 0 ? -90 + (this.F.w + 180) * u : this.F.w + 90 - (this.F.w + 180) * u;
      // a present every so often while it is over the field: onto the enemy nearest below it (the boss if it is
      // there), or just down onto the field
      while (s.next < SLEIGH.drops && u >= 0.14 + s.next * 0.17) {
        s.next += 1;
        let tgt = null;
        let bd = 170;
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.y < 30 || e.kind === 'flake') continue;
          const d = Math.abs(e.x - s.x) + Math.max(0, e.y - 600) * 0.3;
          if (d < bd) {
            bd = d;
            tgt = e;
          }
        }
        const b = this.boss && !this.boss.entering ? this.boss : null;
        if (b && Math.abs(b.x - s.x) < b.r + 60 && (!tgt || this.random() < 0.6)) tgt = b;
        const tx = tgt ? tgt.x : clamp(s.x, 30, this.F.w - 30);
        const ty = tgt ? tgt.y : this.rand(250, 560);
        this.friendlyLob(s.x, s.y + 16, tx, ty, { fly: SLEIGH.fly, r: SLEIGH.r, dmg: SLEIGH.dmg, src: 'sleigh', kind: 'gift' });
      }
      if (u >= 1) this.sleigh = null;
    }

    friendlyLob(x0, y0, x1, y1, o) {
      this.lobs.push({ x0, y0, x1, y1, x: x0, y: y0, t: 0, dur: o.fly, r: o.r, dmg: o.dmg, src: o.src, kind: o.kind });
    }

    // a friendly snowball or present lands: a puff, and everything there takes a hit
    updateLobs(dt) {
      for (const L of this.lobs) {
        L.t += dt;
        const u = Math.min(1, L.t / L.dur);
        L.x = L.x0 + (L.x1 - L.x0) * u;
        L.y = L.y0 + (L.y1 - L.y0) * u;
        if (u < 1) continue;
        L.done = true;
        const was = this.src;
        this.src = L.src;
        for (const e of this.enemies) if (e.hp > 0 && Math.hypot(e.x - L.x, e.y - L.y) < L.r + e.r) this.damage(e, L.dmg * this.might(), true);
        const b = this.boss;
        if (b && !b.entering && Math.hypot(b.x - L.x, b.y - L.y) < L.r + b.r) this.hurtBoss(L.dmg * this.might());
        this.src = was;
        this.emit({ type: 'poof', x: L.x, y: L.y, r: L.r, kind: L.kind });
        this.emit({ type: 'sfx', name: L.kind === 'gift' ? 'giftPop' : 'poof', x: L.x, quiet: true });
      }
      this.lobs = this.lobs.filter((L) => !L.done);
    }

    // 🔔 the Jingle Bell rings: the bullets near you turn into coins
    ringBell() {
      const p = this.player;
      let n = 0;
      this.foes = this.foes.filter((f) => {
        if (Math.hypot(f.x - p.x, f.y - p.y) > BELL.r) return true;
        n += 1;
        if (n <= 12) this.pickups.push({ id: this.nextId++, kind: 'coin', value: 1, x: f.x, y: f.y, vx: this.rand(-40, 40), vy: -70, t: 0, life: 8 });
        return false;
      });
      this.emit({ type: 'bell', x: p.x, y: p.y, r: BELL.r, n });
      this.emit({ type: 'sfx', name: 'bell', x: p.x });
    }

    // 🦑 swims in spurts (a push, then a glide); every few seconds it stops, a yellow ring grows round it, and it
    // gives off a shock: stay out of the ring
    moveSquid(e, dt) {
      const p = this.player;
      if (e.stage === 'swim') {
        e.pulse += dt * 1.2;
        if (e.pulse >= 1) {
          e.pulse -= 1;
          // a new push: across, and on down the screen (but not too far down; after a while it swims off the bottom)
          const tx = this.rand(60, this.F.w - 60);
          const ty = e.t > 16 ? this.F.h + 120 : Math.min(this.F.h * 0.7, e.y + this.rand(40, 140));
          e.dirA = Math.atan2(ty - e.y, tx - e.x);
        }
        const sp = 170 * (1 - e.pulse) ** 2 + 12;
        e.x = clamp(e.x + Math.cos(e.dirA) * sp * dt, 30, this.F.w - 30);
        e.y += Math.sin(e.dirA) * sp * dt + 8 * dt;
        e.zapT -= dt;
        if (e.zapT <= SQUID.warn && e.y > 40) {
          e.stage = 'charge';
          this.emit({ type: 'sfx', name: 'squidCharge', x: e.x });
        }
        return;
      }
      e.zapT -= dt;
      if (e.zapT > 0) return;
      if (Math.hypot(e.x - p.x, e.y - p.y) < this.reachOf(SQUID.reach)) this.hurtPlayer('squid');
      this.emit({ type: 'squidZap', x: e.x, y: e.y, r: SQUID.reach });
      this.emit({ type: 'sfx', name: 'squidZap', x: e.x });
      e.stage = 'swim';
      e.zapT = this.rand(3, 4.4);
    }

    // 🐍 a sea serpent: the head weaves down the screen, and every piece follows the one in front of it. Break a
    // piece and the one behind it becomes a new head: a serpent cut in the middle swims on as two.
    moveSnake(e, dt) {
      const lead = e.lead != null ? this.enemies.find((q) => q.id === e.lead && q.hp > 0 && !q.gone) : null;
      if (lead) {
        const dx = lead.x - e.x;
        const dy = lead.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > 22) {
          e.x += (dx / d) * (d - 22);
          e.y += (dy / d) * (d - 22);
        }
        e.ang = Math.atan2(dy, dx);
        return;
      }
      if (e.lead != null) {
        e.lead = null; // a new head
        e.dir = this.random() < 0.5 ? -1 : 1;
      }
      const vx = Math.cos(e.t * 2.2 + e.wob) * 150 + e.dir * 40;
      const vy = 55 + Math.min(this.tier, 6) * 6;
      e.x += vx * dt;
      e.y += vy * dt;
      if (e.x < e.r + 10) e.dir = 1;
      if (e.x > this.F.w - e.r - 10) e.dir = -1;
      e.x = clamp(e.x, e.r, this.F.w - e.r);
      e.ang = Math.atan2(vy, vx);
    }

    // ❄️ freezing: enemies (and their bullets) stop dead for a while
    freezeAt(x, y, rad, secs) {
      for (const e of this.enemies) if (Math.hypot(e.x - x, e.y - y) < rad + e.r) e.frozen = Math.max(e.frozen || 0, secs);
      for (const f of this.foes) if (Math.hypot(f.x - x, f.y - y) < rad) f.frozen = Math.max(f.frozen || 0, secs);
      this.emit({ type: 'freeze', x, y, r: rad });
      this.emit({ type: 'sfx', name: 'freeze', x });
    }

    freezeAll(secs) {
      for (const e of this.enemies) e.frozen = Math.max(e.frozen || 0, secs);
      for (const f of this.foes) f.frozen = Math.max(f.frozen || 0, secs);
      if (this.boss && !this.boss.entering) this.boss.frozen = Math.max(this.boss.frozen || 0, secs / 2);
      this.emit({ type: 'freeze', x: this.player.x, y: this.player.y, r: 999, all: true });
      this.emit({ type: 'sfx', name: 'freeze' });
    }

    // 🎸 the Power Chord: every few seconds a shockwave rings out from you, wiping the bullets near you and hitting
    // whatever is near
    chordTick(dt) {
      if (this.phase !== 'wave' && this.phase !== 'boss') return;
      this.chordT = (this.chordT ?? CHORD.every) - dt;
      if (this.chordT > 0) return;
      this.chordT = CHORD.every;
      const p = this.player;
      this.foes = this.foes.filter((f) => Math.hypot(f.x - p.x, f.y - p.y) > CHORD.r);
      const was = this.src;
      this.src = 'chord';
      for (const e of this.enemies) if (Math.hypot(e.x - p.x, e.y - p.y) < CHORD.r + e.r) this.damage(e, CHORD.dmg * this.might(), true);
      const b = this.boss;
      if (b && !b.entering && Math.hypot(b.x - p.x, b.y - p.y) < CHORD.r + b.r) this.hurtBoss(CHORD.dmg * this.might());
      this.src = was;
      this.emit({ type: 'chord', x: p.x, y: p.y, r: CHORD.r });
      this.emit({ type: 'sfx', name: 'powerChord', x: p.x });
    }

    // 🦔 the Hedgehog: a ring of spines shoots out of you
    spines() {
      const p = this.player;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        this.shots.push({ x: p.x, y: p.y, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, dmg: 6 * this.might(), r: 6, pierce: 2, kind: 'spike', hit: new Set(), life: 0.8, src: 'hedgehog' });
      }
      this.emit({ type: 'sfx', name: 'spines', x: p.x });
    }

    moveButterfly(e, dt) {
      const p = this.player;
      if (e.escort && this.boss) e.slotX = clamp(this.boss.x, FIELD.w / 2, this.F.w - FIELD.w / 2) + e.slotDX;
      if (e.stage === 'enter') {
        if (e.t < e.delay) return;
        e.k = Math.min(1, e.k + dt / 2.2);
        const k = e.k;
        // a swoop: in from the side, down through the middle, and up into its place
        const cx = (e.mid ?? this.F.w / 2) - e.side * 140;
        const cy = 560;
        e.x = (1 - k) * (1 - k) * e.sx0 + 2 * (1 - k) * k * cx + k * k * e.slotX;
        e.y = (1 - k) * (1 - k) * e.sy0 + 2 * (1 - k) * k * cy + k * k * e.slotY;
        if (k >= 1) {
          e.stage = 'hold';
          e.diveT = this.rand(3, 8);
          e.shootT = this.rand(1.5, 4);
        }
      } else if (e.stage === 'hold') {
        e.x = e.slotX + Math.sin(e.t * 1.6 + e.id) * 18;
        e.y = e.slotY + Math.sin(e.t * 2.3 + e.id) * 6;
        e.shootT -= dt;
        if (e.shootT <= 0) {
          e.shootT = this.nightmare ? this.rand(2, 3.6) : this.rand(2.5, 4.5);
          const a = Math.atan2(p.y - e.y, p.x - e.x);
          this.foes.push({ x: e.x, y: e.y + 14, vx: Math.cos(a) * 220, vy: Math.sin(a) * 220, r: 7, life: 5, pink: this.pinkRoll() });
        }
        e.diveT -= dt;
        if (e.diveT <= 0) {
          e.stage = 'dive';
          e.vx = 0;
          e.vy = 60;
        }
      } else if (e.stage === 'dive') {
        // a curving dive at you; off the bottom, it comes back in at the top and returns to its place
        const cap = this.wide ? WIDE.dive : 500;
        const want = clamp((p.x - e.x) * 2.2, -cap, cap);
        e.vx += (want - e.vx) * Math.min(1, dt * 2);
        e.vy = Math.min(e.vy + 700 * dt, 300 + Math.min(this.tier, 6) * 15);
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.ang = Math.atan2(e.vy, e.vx);
        if (e.y > this.F.h + 40) {
          e.y = -40;
          e.stage = 'return';
        }
      } else if (e.stage === 'return') {
        const a = Math.atan2(e.slotY - e.y, e.slotX - e.x);
        e.x += Math.cos(a) * 220 * dt;
        e.y += Math.sin(a) * 220 * dt;
        if (Math.hypot(e.slotX - e.x, e.slotY - e.y) < 8) {
          e.stage = 'hold';
          e.diveT = this.rand(4, 9);
        }
      }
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
      if (b.frozen > 0) {
        // (❄️ frozen: it hangs there, attacks and all; touching it still hurts)
        b.frozen -= dt;
        if (Math.hypot(b.x - p.x, b.y - p.y) < this.reachOf(b.r, 6)) this.hurtPlayer('boss');
        return;
      }
      const speed = (b.enraged ? b.rageSpeed : 1) * b.speedMul;
      // its twists for this game
      if (b.mods.shielded) {
        if (b.shieldT > 0) b.shieldT -= dt;
        else if ((b.shieldCd -= dt) <= 0) {
          b.shieldT = 2;
          b.shieldCd = 7;
          this.emit({ type: 'sfx', name: 'shield', x: b.x });
        }
      }
      // (a Blinking boss is the only one that ever jumps, and it does so on purpose, in a puff of smoke)
      let blinked = null;
      if (b.mods.blink && !b.hold && (b.blinkCd -= dt) <= 0) {
        b.blinkCd = 4.5;
        blinked = { fromX: b.x, fromY: b.y };
        if (b.def.move === 'sway') b.swayPhase += this.rand(1, 3);
        else {
          b.x = this.rand(b.r + 20, this.F.w - b.r - 20);
          b.y = this.rand(110, 300);
          if (b.hop) b.hop = { x0: b.x, y0: b.y, x1: b.x, y1: b.y, u: 1, dur: 1 };
        }
      }
      if (b.mods.regen && b.t - b.lastHit > 2 && b.hp < b.maxHp) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.015 * dt);
      // How it moves. Everything here is smooth: its clocks only run while it moves (so holding still for a tractor
      // beam, or speeding up when it gets angry, never makes it jump), and it eases into and out of every move.
      if (b.lunge) {
        // a lunge: it shivers while the yellow line shows where, shoots along it, then swims back
        const L = b.lunge;
        L.t += dt;
        if (L.t < L.warn) {
          b.x = L.x0 + Math.sin(L.t * 60) * 3;
        } else if (L.t < L.warn + L.go) {
          if (!L.fired) {
            L.fired = true;
            this.emit({ type: 'sfx', name: 'lunge', x: b.x });
            this.emit({ type: 'shake', n: 8 });
          }
          const u = (L.t - L.warn) / L.go;
          const e = u * u * (3 - 2 * u);
          b.x = L.x0 + (L.x1 - L.x0) * e;
          b.y = L.y0 + (L.y1 - L.y0) * e;
        } else if (L.t < L.warn + L.go + L.back) {
          const u = (L.t - L.warn - L.go) / L.back;
          const e = u * u * (3 - 2 * u);
          b.x = L.x1 + (L.x0 - L.x1) * e;
          b.y = L.y1 + (L.y0 - L.y1) * e;
        } else b.lunge = null;
        // (it turns to face its target as it winds up, and back the way it came on the way home)
        const back = L.t >= L.warn + L.go;
        const want = (L.x1 < L.x0) !== back ? -1 : 1;
        if (Math.abs(L.x1 - L.x0) > 8) b.face += clamp(want - b.face, -dt * 6, dt * 6);
      } else if (b.hold) {
        // holding still (a tractor beam)
      } else if (b.def.move === 'sway') {
        // side to side across the sky, bobbing as it goes
        b.swayT += (dt * 0.7 * speed) / (this.wide ? WIDE.swayRate : 1);
        b.bobT += dt * 1.3;
        // (the shark faces the way it swims; the others always face front)
        const want = b.id === 'shark' ? (Math.cos(b.swayT + b.swayPhase) < 0 ? -1 : 1) : 1;
        b.face += (want - b.face) * Math.min(1, dt * 4);
        const sx = this.F.w / 2 + Math.sin(b.swayT + b.swayPhase) * Math.min(this.F.w / 2 - b.r - 20, WIDE.sway);
        const sy = b.ty + Math.sin(b.bobT) * 26;
        // (it glides onto its path rather than snapping to it: from where it swooped in, say)
        const k = blinked ? 1 : Math.min(1, dt * 8);
        b.x += (sx - b.x) * k;
        b.y += (sy - b.y) * k;
      } else if (b.def.move === 'hop') {
        // from spot to spot: it sets off gently, is fastest half way, and lands softly (with a little hop up on the way)
        if (!b.hop || (b.hopCd -= dt) <= 0) {
          const x1 = this.wide ? clamp(b.x + this.rand(-WIDE.hop, WIDE.hop), b.r + 20, this.F.w - b.r - 20) : this.rand(b.r + 20, this.F.w - b.r - 20);
          b.hop = { x0: b.x, y0: b.y, x1, y1: this.rand(110, 330), u: 0, dur: 1.2 / speed };
          b.hopCd = 2.4 / speed;
        }
        const h = b.hop;
        h.u = Math.min(1, h.u + dt / h.dur);
        if (h.u >= 1 && !h.landed) {
          h.landed = true;
          if (b.id === 'mammoth') this.emit({ type: 'bossStomp', x: b.x, y: b.y + b.r * 0.8 });
        }
        const e = h.u * h.u * (3 - 2 * h.u);
        b.x = h.x0 + (h.x1 - h.x0) * e;
        b.y = h.y0 + (h.y1 - h.y0) * e - Math.sin(h.u * Math.PI) * 28;
      } else if (b.def.move === 'dash') {
        // the Aubergine: hovers, then dashes at you, bouncing off the walls (the original's finale)
        if (!b.dash || b.t > b.dash.until) {
          // (🖥️ Big Screen: once it is more than about a normal field away from you, it comes back your way, so the fight
          // stays where you are rather than across the room)
          const at = (this.wide && Math.abs(b.x - p.x) > FIELD.w * WIDE.leash) || this.random() < 0.55;
          const a = at ? Math.atan2(p.y - b.y, p.x - b.x) + this.rand(-0.3, 0.3) : this.rand(0, Math.PI * 2);
          const sp = this.rand(260, 520) * speed;
          // (Nightmare: it winds up first, an arrow showing which way it will go: `go` is when it sets off)
          // (and outside Nightmare too, for a shorter moment: `FINALE.dashTell`)
          const wait = this.nightmare ? NIGHTMARE.dashTell : FINALE.dashTell;
          b.dash = { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, until: b.t + wait + this.rand(0.5, 1.1), go: b.t + wait, tell: wait, ang: a };
        }
        // (in Classic, where your gun only shoots up, it keeps to the top of the screen like an old arcade boss)
        const low = this.classic ? this.F.h * CLASSIC.bossLow : this.F.h - b.r - 40;
        const go = b.t >= b.dash.go;
        // (it whips up to speed in a moment, rather than jumping straight to it; it bounces off the walls at once)
        const k = Math.min(1, dt * 14);
        b.vx += ((go ? b.dash.vx : 0) - b.vx) * k;
        b.vy += ((go ? b.dash.vy : 0) - b.vy) * k;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < b.r) [b.dash.vx, b.vx] = [Math.abs(b.dash.vx), Math.abs(b.vx)];
        if (b.x > this.F.w - b.r) [b.dash.vx, b.vx] = [-Math.abs(b.dash.vx), -Math.abs(b.vx)];
        if (b.y < b.r) [b.dash.vy, b.vy] = [Math.abs(b.dash.vy), Math.abs(b.vy)];
        if (b.y > low) [b.dash.vy, b.vy] = [-Math.abs(b.dash.vy), -Math.abs(b.vy)];
        b.x = clamp(b.x, b.r, this.F.w - b.r);
        b.y = clamp(b.y, b.r, low);
        // (and it turns round to face the way it is going, rather than flipping over in one frame)
        if (Math.abs(b.vx) > 30) b.face += ((b.vx < 0 ? -1 : 1) - b.face) * Math.min(1, dt * 10);
      }
      if (blinked) this.emit({ type: 'bossBlink', fromX: blinked.fromX, fromY: blinked.fromY, x: b.x, y: b.y });
      // attacks
      b.attacks.forEach(([kind, every, o], i) => {
        b.cd[i] -= dt * speed * (b.fury || 1);
        if (b.cd[i] > 0) return;
        b.cd[i] = every;
        this.bossFire(b, kind, o);
      });
      if (b.enraged && b.rage.length) {
        b.rage.forEach(([kind, every, o], i) => {
          b.rcd[i] -= dt * (b.fury || 1);
          if (b.rcd[i] > 0) return;
          b.rcd[i] = every;
          this.bossFire(b, kind, o);
        });
      }
      // (Nightmare) the attacks it has been winding up go off
      if (b.tells && b.tells.length) {
        for (const w of b.tells) w.t -= dt;
        const go = b.tells.filter((w) => w.t <= 0);
        b.tells = b.tells.filter((w) => w.t > 0);
        for (const w of go) this.bossAttack(b, w.kind, w.o);
      }
      if (Math.hypot(b.x - p.x, b.y - p.y) < this.reachOf(b.r, 6)) this.hurtPlayer('boss');
    }

    // ---- ⚡ the timing game (see BEAT) ----

    pinkRoll() {
      return !this.classic && this.brng() < BEAT.pinkWave;
    }

    // what a ring sits on: the boss, or an enemy (null once it has gone)
    beatHost(r) {
      if (r.on === 'boss') return this.boss && !this.boss.entering ? this.boss : null;
      return this.enemies.find((e) => e.id === r.on && e.hp > 0 && !e.gone) || null;
    }

    // the next ring to hit (rings are hit in order, like the numbers say)
    beatNext() {
      return this.beats.length ? this.beats[0] : null;
    }

    beatTick(dt) {
      this.parryBuf = Math.max(0, this.parryBuf - dt);
      this.superT = Math.max(0, this.superT - dt);
      if (this.classic) return;
      // the rings ride along on what they are on; one left open past its moment is a miss
      for (const r of this.beats) {
        const q = this.beatHost(r);
        if (!q) {
          r.gone = true;
          continue;
        }
        const sc = r.on === 'boss' ? q.r : 1;
        r.x = clamp(q.x + r.ox * sc, 30, this.F.w - 30);
        r.y = clamp(q.y + r.oy * sc, 30, this.F.h - 30);
      }
      if (this.beats.some((r) => r.gone)) {
        this.beats = this.beats.filter((r) => !r.gone);
        if (!this.beats.length) this.beatChain = null;
      }
      const next = this.beatNext();
      if (next && this.t > next.at + BEAT.ok) this.beatJudge(next, 'miss', this.t - next.at);
      const fight = (this.phase === 'wave' || this.phase === 'boss') && this.alive && !this.docked;
      if (!fight || this.beats.length) return;
      this.beatT -= dt;
      if (this.beatT > 0) return;
      // a new chain: on the boss, else on the toughest enemy well inside the field
      const boss = this.phase === 'boss' ? this.beatHost({ on: 'boss' }) : null;
      if (this.phase === 'boss' && !boss) {
        this.beatT = 0.5; // (not while it swoops in)
        return;
      }
      let host = null;
      if (!boss) {
        for (const e of this.enemies) {
          if (e.kind === 'bomb' || e.kind === 'germ' || e.y < 80 || e.y > this.F.h * 0.68 || e.x < 40 || e.x > this.F.w - 40) continue;
          if (!host || e.maxHp * (e.elite ? 2 : 1) > host.maxHp * (host.elite ? 2 : 1)) host = e;
        }
        if (!host) {
          this.beatT = 0.6;
          return;
        }
      }
      const which = boss ? 'boss' : 'wave';
      const [lo, hi] = BEAT.chain[which];
      const n = lo + Math.floor(this.brng() * (hi - lo + 1));
      const shape = Math.floor(this.brng() * 3);
      const chain = { id: this.nextId++, of: n, perfect: 0, broken: false };
      for (let i = 0; i < n; i++) {
        let ox = 0;
        let oy = 0;
        if (boss) {
          // across the boss: a line, an arc or a zigzag (in boss radii)
          const u = n > 1 ? i / (n - 1) - 0.5 : 0;
          if (shape === 0) [ox, oy] = [u * 1.5, 0.2];
          else if (shape === 1) [ox, oy] = [Math.sin(u * 2.6) * 0.85, 0.45 - Math.cos(u * 2.6) * 0.6];
          else [ox, oy] = [u * 1.4, i % 2 ? 0.45 : -0.15];
        } else ox = (i - (n - 1) / 2) * 34;
        this.beats.push({ id: this.nextId++, n: i + 1, of: n, on: boss ? 'boss' : host.id, ox, oy, x: 0, y: 0, at: this.t + BEAT.approach + i * BEAT.gap, chain: chain.id });
      }
      this.beatChain = chain;
      const [a, b] = BEAT.every[which];
      this.beatT = a + this.brng() * (b - a);
      this.beatTick(0); // (put them in place now)
      this.emit({ type: 'beatChain', n, x: this.beats[0].x, y: this.beats[0].y });
    }

    // A strike (click, Space or Z): parry a pink bullet if one is close, else hit the next beat ring.
    // True when it was used here (so the same click does not fire your power-up too).
    strike() {
      if (this.classic || !this.alive || (this.phase !== 'wave' && this.phase !== 'boss')) return false;
      const p = this.player;
      let pink = null;
      let best = Infinity;
      for (const f of this.foes) {
        if (!f.pink || f.life <= 0) continue;
        const gap = Math.hypot(f.x - p.x, f.y - p.y) - this.reachOf(f.r, 3);
        if (gap < BEAT.parry && gap < best) [pink, best] = [f, gap];
      }
      if (pink) {
        this.parry(pink);
        return true;
      }
      const r = this.beatNext();
      if (r) {
        const off = this.t - r.at;
        if (off < -BEAT.early) return true; // (far too early: nothing happens, but the click is the ring's)
        const g = Math.abs(off) <= BEAT.perfect ? 'perfect' : Math.abs(off) <= BEAT.great ? 'great' : Math.abs(off) <= BEAT.ok ? 'ok' : 'miss';
        this.beatJudge(r, g, off);
        return true;
      }
      this.parryBuf = BEAT.buffer;
      return false;
    }

    beatJudge(r, grade, off = 0) {
      this.beats = this.beats.filter((x) => x !== r);
      const chain = this.beatChain && this.beatChain.id === r.chain ? this.beatChain : null;
      if (!this.beats.length) this.beatChain = null;
      this.beatStats[grade] += 1;
      if (grade === 'miss') {
        this.beatCombo = 0;
        if (chain) chain.broken = true;
        this.emit({ type: 'beat', grade, x: r.x, y: r.y, n: r.n, of: r.of, combo: 0, late: off > 0 });
        this.emit({ type: 'sfx', name: 'beatMiss', quiet: true });
        return;
      }
      this.beatCombo += 1;
      this.bestBeat = Math.max(this.bestBeat, this.beatCombo);
      const q = this.beatHost(r);
      const was = this.src;
      this.src = 'perfect';
      if (q && q === this.boss) {
        const d = q.maxHp * BEAT.bossDmg[grade];
        this.hurtBoss(d);
        this.emit({ type: 'dmg', x: r.x, y: r.y, n: d, crit: grade === 'perfect', boss: true });
      } else if (q) {
        const last = r.n === r.of;
        const d = last && grade === 'perfect' ? q.hp + 1 : q.maxHp * BEAT.foeDmg[grade];
        this.damage(q, last ? d : Math.min(d, q.hp - 1), true);
      }
      this.src = was;
      this.addScore(BEAT.pts[grade] * (this.tier + 1) * this.scoreMult(), true);
      this.meterAdd(BEAT.meter[grade]);
      if (chain && grade === 'perfect') chain.perfect += 1;
      const full = !!chain && !chain.broken && r.n === r.of && chain.perfect === chain.of && chain.of > 1;
      this.emit({ type: 'beat', grade, x: r.x, y: r.y, n: r.n, of: r.of, combo: this.beatCombo, full });
      this.emit({ type: 'sfx', name: grade === 'perfect' ? 'beatPerfect' : grade === 'great' ? 'beatGreat' : 'beatOk', x: r.x });
      if (full) {
        // every ring of the chain PERFECT
        this.addScore(BEAT.pts.full * (this.tier + 1) * this.scoreMult(), true);
        this.meterAdd(BEAT.meter.full);
        this.emit({ type: 'fullCombo', n: r.of, x: r.x, y: r.y });
        this.emit({ type: 'sfx', name: 'fullCombo' });
      }
    }

    // a PARRY: the pink bullet is knocked back at whoever sent it, and a card goes in the super meter
    parry(f) {
      const p = this.player;
      f.life = 0;
      this.parries += 1;
      this.parryBuf = 0;
      p.inv = Math.max(p.inv, 0.35);
      this.addScore(BEAT.pts.parry * (this.tier + 1) * this.scoreMult(), true);
      this.meterAdd(BEAT.meter.parry);
      const b = this.boss && !this.boss.entering ? this.boss : null;
      let tgt = b;
      if (!tgt) for (const e of this.enemies) if (e.kind !== 'bomb' && (!tgt || Math.hypot(e.x - f.x, e.y - f.y) < Math.hypot(tgt.x - f.x, tgt.y - f.y))) tgt = e;
      const ang = tgt ? Math.atan2(tgt.y - f.y, tgt.x - f.x) : -Math.PI / 2;
      const dmg = b ? b.maxHp * 0.01 : 14 * this.might();
      this.shots.push({ x: f.x, y: f.y, vx: Math.cos(ang) * 950, vy: Math.sin(ang) * 950, dmg, r: 14, pierce: 0, kind: 'parry', hit: new Set(), life: 1.4, src: 'perfect' });
      this.emit({ type: 'parry', x: f.x, y: f.y });
      this.emit({ type: 'sfx', name: 'parry', x: f.x });
    }

    meterAdd(n) {
      if (!n || this.classic) return;
      const was = this.meter;
      this.meter = Math.min(BEAT.max, this.meter + n);
      if (this.meter >= BEAT.max && was < BEAT.max) {
        this.emit({ type: 'superReady' });
        this.emit({ type: 'sfx', name: 'superReady' });
      }
    }

    // A boss attacks. (In Nightmare it glows first, showing what is coming, and the attack goes off a moment later.)
    bossFire(b, kind, o) {
      if (!this.nightmare || !TOLD.includes(kind)) return this.bossAttack(b, kind, o);
      b.tells.push({ kind, o, t: NIGHTMARE.tell, max: NIGHTMARE.tell, icon: o.icon || null });
      this.emit({ type: 'tell', kind, x: b.x, y: b.y });
    }

    bossAttack(b, kind, o) {
      const p = this.player;
      const icon = o.icon || null;
      // (now and then one bullet of a volley is pink: parry it; a steady spiral gets fewer)
      const pinkP = this.classic ? 0 : BEAT.pink / (kind === 'spiral' ? 50 : Math.max(4, o.n || 8));
      const tag = (f) => {
        if (pinkP && this.brng() < pinkP) f.pink = true;
        if (b.mods && b.mods.explosive && !f.icon) f.split = 0.85;
        if (b.mods && b.mods.explosive && f.icon) f.split = 1.1;
        if (b.mods && b.mods.frost) f.frost = true;
        return f;
      };
      const bullet = (a, spd) => {
        const f = tag({ x: b.x + Math.cos(a) * b.r * 0.6, y: b.y + Math.sin(a) * b.r * 0.6, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, r: o.r || (icon ? 13 : 8), icon, life: 7 });
        this.foes.push(f);
        return f;
      };
      if (kind === 'stream') {
        // (Nightmare) a stream of shots, each one aimed at wherever you are right then: keep moving across
        for (let i = 0; i < o.n; i++) {
          setTimeoutLike(this, i * 0.08, () => {
            if (this.boss !== b) return;
            bullet(Math.atan2(this.player.y - b.y, this.player.x - b.x), o.spd);
          });
        }
      } else if (kind === 'bloom') {
        // (Nightmare) a ring bursts out, slows to a stop, flashes... and then every bullet shoots at where you are
        const off = this.rand(0, Math.PI);
        for (let i = 0; i < o.n; i++) {
          const f = bullet(off + (i / o.n) * Math.PI * 2, o.spd * 2.2);
          f.bloom = { t: 0, stop: 0.8, hold: 0.45, spd: o.spd * 1.5, v0x: f.vx, v0y: f.vy };
        }
      } else if (kind === 'spread') {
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
        const gap = this.rand(80, this.F.w - 80);
        for (let i = 0; i < this.fill(o.n); i++) {
          let x = this.rand(20, this.F.w - 20);
          if (Math.abs(x - gap) < 70) x = gap + (x < gap ? -70 : 70);
          this.foes.push(tag({ x, y: -10 - this.rand(0, 120), vx: this.rand(-15, 15), vy: o.spd * this.rand(0.85, 1.15), r: o.r || 10, icon, life: 5 }));
        }
      } else if (kind === 'laser') {
        // a laser: a yellow line shows where (fixed when it starts), then it fires along it
        const n = o.n || 1;
        const aim = Math.atan2(p.y - b.y, p.x - b.x);
        for (let i = 0; i < n; i++) this.beams.push({ kind: 'laser', x0: b.x, y0: b.y, ang: aim + (i - (n - 1) / 2) * (o.spread || 0), w: o.w || 30, warn: o.warn || 0.9, dur: o.dur || 0.45, t: 0 });
        this.emit({ type: 'sfx', name: 'laserwarn', x: b.x });
      } else if (kind === 'tractor') {
        // Galaga's tractor beam: a cone of light under the boss that hauls you up towards it
        if (!this.beams.some((bm) => bm.kind === 'tractor')) this.beams.push({ kind: 'tractor', x0: b.x, y0: b.y, w: 0, warn: 0.7, dur: o.dur || 2.4, t: 0 });
        this.emit({ type: 'sfx', name: 'tractor', x: b.x });
      } else if (kind === 'sweep') {
        // a flamethrower: one shot after another, sweeping across
        const dir = this.random() < 0.5 ? -1 : 1;
        const arc = o.arc || 1.4;
        for (let i = 0; i < o.n; i++) {
          setTimeoutLike(this, i * 0.06, () => {
            if (this.boss !== b) return;
            bullet(Math.PI / 2 + dir * (i / (o.n - 1) - 0.5) * arc, o.spd);
          });
        }
      } else if (kind === 'lunge') {
        // the shark lunges at where you are now (the line is fixed once it starts: move out of it)
        if (!b.lunge) {
          const x1 = clamp(p.x, b.r, this.F.w - b.r);
          const y1 = clamp(p.y, b.r, this.F.h - b.r - 10);
          // (fast, but never a jump: at most about 1100 px a second there, 700 back)
          const dist = Math.hypot(x1 - b.x, y1 - b.y);
          b.lunge = { t: 0, warn: o.warn || 0.8, go: Math.max(0.3, (1.5 * dist) / 1100), back: Math.max(0.6, (1.5 * dist) / 700), x0: b.x, y0: b.y, x1, y1, fired: false };
          this.emit({ type: 'sfx', name: 'laserwarn', x: b.x });
        }
      } else if (kind === 'rise') {
        // bubbles from below: yellow arrows at the bottom show where, then up they come (with a gap to slip through)
        const gap = this.rand(80, this.F.w - 80);
        const xs = [];
        for (let i = 0; i < this.fill(o.n); i++) {
          let x = this.rand(24, this.F.w - 24);
          if (Math.abs(x - gap) < 70) x = gap + (x < gap ? -70 : 70);
          xs.push(clamp(x, 16, this.F.w - 16));
        }
        this.beams.push({ kind: 'rise', xs, spd: o.spd, warn: o.warn || 0.75, dur: 0.05, t: 0, x0: b.x, y0: b.y, pinkP });
      } else if (kind === 'lob') {
        // big snowballs lobbed at you and around you (a yellow circle where each lands)
        for (let i = 0; i < o.n; i++) {
          const a = this.rand(0, Math.PI * 2);
          const d = i === 0 ? 0 : this.rand(70, 120);
          setTimeoutLike(this, i * 0.16, () => this.boss === b && this.lob(b.x, b.y - b.r * 0.3, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, { big: true, dur: 1.2 }));
        }
      } else if (kind === 'avalanche') {
        // snowballs roll down from the top, growing as they go: yellow arrows at the top first (with a gap to slip through)
        const gap = this.rand(80, this.F.w - 80);
        const xs = [];
        for (let i = 0; i < this.fill(o.n); i++) {
          let x = this.rand(24, this.F.w - 24);
          if (Math.abs(x - gap) < 75) x = gap + (x < gap ? -75 : 75);
          xs.push(clamp(x, 18, this.F.w - 18));
        }
        this.beams.push({ kind: 'avalanche', xs, spd: o.spd, warn: o.warn || 0.85, dur: 0.05, t: 0, x0: b.x, y0: b.y, pinkP });
        this.emit({ type: 'sfx', name: 'rumble', x: b.x });
      } else if (kind === 'gust') {
        // a blizzard: it trumpets, yellow arrows show which way the wind will blow, then it blows
        if (!this.beams.some((bm) => bm.kind === 'gust')) this.gust(o.dur || 2.6, 0.9);
        this.emit({ type: 'sfx', name: 'voice_mammoth', x: b.x });
      } else if (kind === 'summon' && o.kind === 'butterfly') {
        this.spawnFormation(o.n);
      } else if (kind === 'summon') {
        for (let i = 0; i < o.n; i++) {
          const e = this.spawn(o.kind, { x: b.x + (i - (o.n - 1) / 2) * 60, y: b.y + 30, minion: true, life: o.life });
          if (o.kind === 'invader') e.row = b.y + 90;
        }
      } else if (kind === 'bombs') {
        for (let i = 0; i < o.n; i++) this.spawn('bomb');
      }
      if (kind !== 'spiral') this.emit({ type: 'sfx', name: 'bossfire', quiet: true, x: b.x });
    }

    // 🌨️ a gust of wind (the mammoth's blizzard, or Snow Day's surprise one)
    gust(dur, warn) {
      const dir = this.random() < 0.5 ? 1 : -1;
      this.beams.push({ kind: 'gust', dir, warn, dur, t: 0, x0: dir > 0 ? 0 : this.F.w, y0: 0 });
      this.emit({ type: 'sfx', name: 'gustWarn' });
    }

    updateBeams(dt) {
      const p = this.player;
      this.tractorPull = false;
      let wind = 0;
      for (const bm of this.beams) {
        bm.t += dt;
        const live = bm.t >= bm.warn && bm.t < bm.warn + bm.dur;
        if (bm.kind === 'gust') {
          if (!bm.fired && bm.t >= bm.warn) {
            bm.fired = true;
            this.emit({ type: 'sfx', name: 'gust' });
          }
          // (it rises and dies away smoothly: never a jolt)
          if (live) wind += bm.dir * clamp(Math.min((bm.t - bm.warn) / 0.45, (bm.warn + bm.dur - bm.t) / 0.45), 0, 1);
          continue;
        }
        if (bm.kind === 'avalanche') {
          if (!bm.fired && bm.t >= bm.warn) {
            bm.fired = true;
            for (const x of bm.xs) this.foes.push({ x, y: -14, vx: 0, vy: bm.spd * this.rand(0.85, 1.15), r: 11, life: 7, roll: true, pink: !!bm.pinkP && this.brng() < bm.pinkP });
            this.emit({ type: 'sfx', name: 'avalanche' });
          }
          continue;
        }
        if (bm.kind === 'laser') {
          if (!bm.fired && bm.t >= bm.warn) {
            bm.fired = true;
            this.emit({ type: 'sfx', name: 'laserfire', x: bm.x0 });
            this.emit({ type: 'shake', n: 6 });
          }
          if (live) {
            const dx = p.x - bm.x0;
            const dy = p.y - bm.y0;
            const along = dx * Math.cos(bm.ang) + dy * Math.sin(bm.ang);
            const across = Math.abs(-dx * Math.sin(bm.ang) + dy * Math.cos(bm.ang));
            if (along > 0 && across < this.reachOf(bm.w / 2, 6)) this.hurtPlayer('laser');
          }
        } else if (bm.kind === 'rise') {
          if (!bm.fired && bm.t >= bm.warn) {
            bm.fired = true;
            for (const x of bm.xs) this.foes.push({ x, y: this.F.h - 10, vx: 0, vy: -bm.spd * this.rand(0.85, 1.12), r: 12, life: 6, bubble: true, wob: this.rand(0, 6), pink: !!bm.pinkP && this.brng() < bm.pinkP });
            this.emit({ type: 'sfx', name: 'bubbles' });
          }
        } else if (bm.kind === 'bolt') {
          // a Thunderbolt: its mark follows you, then stays put, and the lightning strikes all the way down there
          if (bm.t < bm.track) bm.x0 += (p.x - bm.x0) * Math.min(1, dt * 9);
          if (!bm.fired && bm.t >= bm.warn) {
            bm.fired = true;
            // (hit: it took a heart or a shield; in the shop strip, or unstoppable, it does nothing)
            const before = this.hearts + this.shield;
            if (Math.abs(p.x - bm.x0) < this.reachOf(bm.w / 2, 6)) this.hurtPlayer('bolt');
            this.emit({ type: 'bolt', x: bm.x0, hit: this.hearts + this.shield < before, from: bm.from });
            this.emit({ type: 'shake', n: 12 });
            this.emit({ type: 'sfx', name: 'thunder', x: bm.x0 });
          }
        } else if (bm.kind === 'tractor') {
          const b = this.boss;
          if (!b) {
            bm.t = 99;
            continue;
          }
          bm.x0 = b.x;
          bm.y0 = b.y + b.r * 0.6;
          if (live) {
            const depth = p.y - bm.y0;
            if (depth > 0 && Math.abs(p.x - bm.x0) < 46 + depth * 0.32) this.tractorPull = true;
          }
        }
      }
      this.beams = this.beams.filter((bm) => bm.t < bm.warn + bm.dur);
      this.wind = clamp(wind, -1, 1);
      this.windOff = this.wind * SNOW.gustPush;
      if (this.boss) this.boss.hold = this.beams.some((bm) => bm.kind === 'tractor');
    }

    updateFoes(dt) {
      const p = this.player;
      if (this.later) {
        for (const l of this.later) l.t -= dt;
        for (const l of this.later.filter((x) => x.t <= 0)) l.fn();
        this.later = this.later.filter((x) => x.t > 0);
      }
      const fs = (this.mutator === 'turbo' ? 1.2 : 1) * (this.pacts.fever ? 1.15 : 1) * (this.nightmare ? NIGHTMARE.foeSpd : 1);
      const hitAt = (f) => this.reachOf(f.r, 3);
      const grazeAt = (f) => f.r + (this.nightmare ? NIGHTMARE.grazeR : PLAYER.r + 18);
      for (const f of this.foes) {
        if (f.bloom) {
          // (Nightmare) a bloom bullet slows to a stop, waits (flashing), then shoots at where you are
          const bl = f.bloom;
          bl.t += dt;
          if (bl.t < bl.stop) {
            const k = 1 - bl.t / bl.stop;
            f.vx = bl.v0x * k;
            f.vy = bl.v0y * k;
          } else if (!bl.fired && bl.t < bl.stop + bl.hold) {
            f.vx = 0;
            f.vy = 0;
          } else if (!bl.fired) {
            bl.fired = true;
            const a = Math.atan2(p.y - f.y, p.x - f.x);
            f.vx = Math.cos(a) * bl.spd;
            f.vy = Math.sin(a) * bl.spd;
          }
        }
        if (f.frozen > 0) f.frozen -= dt; // (❄️ frozen in the air)
        else {
          if (f.lob) {
            // ⛄ a snowball in the air: it flies over everything to where it will land
            const L = f.lob;
            L.t += dt * fs;
            const u = Math.min(1, L.t / L.dur);
            f.x = L.x0 + (L.x1 - L.x0) * u;
            f.y = L.y0 + (L.y1 - L.y0) * u;
            if (u >= 1) this.splat(f);
            continue;
          }
          if (f.bubble) f.vx = Math.sin(this.t * 3 + f.wob) * 45; // (a bubble wobbles as it rises)
          if (f.roll) f.r = Math.min(24, f.r + dt * 8); // (an avalanche's snowball grows as it rolls)
          f.x += (f.vx + this.wind * SNOW.gustDrift) * dt * fs;
          f.y += f.vy * dt * fs;
          f.life -= dt;
        }
        if (f.lob) continue; // (a snowball in the air goes right over your head)
        if (f.split && f.life > 0 && (f.age = (f.age || 0) + dt) >= f.split) {
          // an Explosive boss's shot bursts into three
          f.life = 0;
          const a0 = Math.atan2(f.vy, f.vx);
          const sp = Math.hypot(f.vx, f.vy) * 0.9;
          for (const da of [-0.45, 0, 0.45]) this.foes.push({ x: f.x, y: f.y, vx: Math.cos(a0 + da) * sp, vy: Math.sin(a0 + da) * sp, r: 6, life: 3, frost: f.frost });
          continue;
        }
        // the shop strip is out of reach of enemy fire
        if (f.y > this.F.h - 4) f.life = 0;
        const d = Math.hypot(f.x - p.x, f.y - p.y);
        if (f.life > 0 && d < hitAt(f) && f.pink && this.parryBuf > 0) this.parry(f);
        else if (f.life > 0 && d < hitAt(f)) {
          f.life = 0;
          this.hurtPlayer('bullet');
          if (f.frost) this.effects.slow = Math.max(this.effects.slow || 0, 2.5); // a Frosty boss's shot slows you
        } else if (f.life > 0 && !f.grazed && d < grazeAt(f) && p.inv <= 0 && !this.docked && this.alive) {
          f.grazed = true;
          this.grazes += 1;
          if (this.nightmare) this.nightmareGraze();
          else this.addScore(SCORE.graze * (this.relics.shades ? 3 : 1));
          this.specialCd = Math.max(0, this.specialCd - (this.relics.shades ? 0.5 : 0.2));
          if (this.t - (this.lastGraze || 0) > 0.06) {
            this.lastGraze = this.t;
            this.emit({ type: 'graze', x: (f.x + p.x) / 2, y: (f.y + p.y) / 2 });
          }
        }
      }
      this.foes = this.foes.filter((f) => f.life > 0 && f.x > -30 && f.x < this.F.w + 30 && f.y > -150);
    }

    // (Nightmare) a graze pays big, and every so many of them earn a bomb (paid as points when your bombs are full)
    nightmareGraze() {
      this.addScore(NIGHTMARE.grazePts);
      this.grazeBank += 1;
      if (this.grazeBank < NIGHTMARE.grazeBomb) return;
      this.grazeBank = 0;
      const p = this.player;
      if (this.bombs < NIGHTMARE.bombMax) {
        this.bombs += 1;
        this.emit({ type: 'grazeBomb', bombs: this.bombs, x: p.x, y: p.y });
        this.emit({ type: 'sfx', name: 'powerup' });
      } else {
        this.addScore(NIGHTMARE.grazePts * 10);
        this.emit({ type: 'text', text: `✨ +${NIGHTMARE.grazePts * 10}`, x: p.x, y: p.y - 60, color: '#bfe8ff', big: true });
      }
    }

    // After a hit: the bullets around you vanish and the enemies touching you are knocked away, so one mistake
    // does not turn into two or three hits in a row.
    breathingRoom(radius) {
      const p = this.player;
      this.foes = this.foes.filter((f) => Math.hypot(f.x - p.x, f.y - p.y) > radius);
      for (const e of this.enemies) {
        if (e.kind === 'bomb') {
          // a blast or a fire right where you are goes out (or it would just hit you again a moment later)
          if (e.stage !== 'fuse' && Math.hypot(e.x - p.x, e.y - p.y) < radius) e.gone = true;
          continue;
        }
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d > radius * 0.9 || d < 1) continue;
        const push = (radius * 0.9 - d + 40) / d;
        e.x = clamp(e.x + (e.x - p.x) * push, 20, this.F.w - 20);
        e.y = clamp(e.y + (e.y - p.y) * push, -20, this.F.h - 20);
        if (e.from) e.from = { x: e.x, y: e.y };
        if ((e.kind === 'bee' && e.stage === 'dive') || (e.kind === 'penguin' && e.stage === 'slide')) e.gone = true;
      }
      // a laser about to fire right at you is called off too
      this.beams = this.beams.filter((bm) => bm.kind !== 'laser' || bm.t >= bm.warn + 0.05);
    }

    hurtPlayer(by) {
      const p = this.player;
      if (p.inv > 0 || !this.alive || this.docked || this.unstoppable()) return;
      // a shield (or the Teddy Bear) takes the hit, then clears the space around you and keeps you safe for a moment:
      // otherwise whatever hit you (a bomb's fire, a boss you are touching) hits again a moment later and takes the
      // heart, and your multiplier, after all
      if (this.shield > 0) {
        this.shield -= 1;
        p.inv = 1.5;
        this.breathingRoom(150);
        this.emit({ type: 'shieldPop', mult: this.noHitMult() });
        this.emit({ type: 'sfx', name: 'shield', x: p.x });
        return;
      }
      // the Teddy Bear shrugs off one hit in seven
      if (this.relics.teddy && this.random() < 1 / 7) {
        p.inv = 1.5;
        this.breathingRoom(150);
        this.emit({ type: 'teddy', x: p.x, y: p.y });
        this.emit({ type: 'sfx', name: 'shield', x: p.x });
        return;
      }
      // 🛟 (the Warm-up) your last heart is safe: the hit costs everything else, but not that
      const saved = this.hearts <= 1 && this.safeRound();
      if (!saved) this.hearts -= 1;
      p.inv = saved ? WARMUP.inv : 2;
      if (this.boss) this.bossHit = true; // (Nightmare: no flawless heart from this boss)
      if (this.noHitMult() > 1) this.emit({ type: 'multLost', mult: this.noHitMult() });
      this.clean = 0;
      this.breathingRoom(saved ? WARMUP.room : 150);
      p.squash = 1;
      this.chain = 0;
      this.streakSent = 0;
      this.emit({ type: 'hurt', by, hearts: this.hearts, saved });
      if (this.relics.hedgehog) this.spines();
      this.emit({ type: 'shake', n: 16 });
      this.emit({ type: 'sfx', name: 'hurt', x: p.x });
      if (this.classic && this.hearts > 0 && this.gun() > 1) {
        // Classic: a hit knocks a level off your gun, and its 🆙 pops out of you: catch it again!
        this.setGun(this.gun() - 1);
        this.dropUp(p.x, p.y - 20, { vx: this.random() < 0.5 ? -150 : 150, vy: -330, pop: 0.7, life: 8 });
        this.emit({ type: 'gunDown', level: this.gun(), x: p.x, y: p.y });
      }
      if (this.hearts <= 0 && this.relics.chick && !this.chick) {
        // the Phoenix Egg hatches: you are back, with 2 hearts
        this.chick = true;
        this.hearts = Math.min(2, this.maxHearts);
        p.inv = 3;
        this.breathingRoom(260);
        this.emit({ type: 'reborn', x: p.x, y: p.y });
        this.emit({ type: 'sfx', name: 'chime' });
        return;
      }
      if (this.relics.hourglass && this.hearts > 0) {
        this.warpT = Math.max(this.warpT, 3);
        this.emit({ type: 'warp', x: p.x, y: p.y, relic: true });
      }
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

    // a loot box 📦 comes in from one side and zips across on a wavy path: catch it before it gets away (see LOOT)
    spawnLoot() {
      const left = this.random() < 0.5;
      const y = this.rand(150, 400);
      const k = { id: this.nextId++, kind: 'loot', x: left ? -30 : this.F.w + 30, y, y0: y, vx: (left ? 1 : -1) * LOOT.speed, vy: 0, t: 0, life: LOOT.life, wob: this.rand(0, 6) };
      this.pickups.push(k);
      this.emit({ type: 'lootIn', x: left ? 40 : this.F.w - 40, y });
      this.emit({ type: 'sfx', name: 'lootIn' });
      return k;
    }

    // caught it: whoever runs the arena rolls the hat (it lives in the player's own browser)
    grabLoot(k) {
      k.gone = true;
      this.emit({ type: 'loot', x: k.x, y: k.y });
      this.emit({ type: 'sfx', name: 'lootGrab' });
      this.burst({ x: k.x, y: k.y, kind: 'loot' }, 20);
    }

    updatePickups(dt) {
      const p = this.player;
      const magnet = this.effects.magnet ? 900 : 80 + (this.passives.magnet || 0) * 35;
      for (const k of this.pickups) {
        k.t += dt;
        if (k.kind === 'loot') {
          // (no magnet pulls it in: you have to go and get it)
          k.x += k.vx * dt;
          k.y = k.y0 + Math.sin(k.t * 3 + k.wob) * 60;
          if (this.alive && !this.docked && Math.hypot(k.x - p.x, k.y - p.y) < PLAYER.r + LOOT.reach) this.grabLoot(k);
          if (k.t > k.life || k.x < -60 || k.x > this.F.w + 60) k.gone = true;
          continue;
        }
        if (k.kind === 'hand') {
          if (Math.hypot(k.x - p.x, k.y - p.y) < 44) this.collect(k);
          if (k.t > k.life) k.gone = true;
          continue;
        }
        if (k.kind === 'shrine') {
          this.shrineTick(k, dt);
          continue;
        }
        if (k.kind === 'chest') {
          // it floats down, then waits for you
          k.y = Math.min(k.y + 140 * dt, 560);
          if (this.alive && Math.hypot(k.x - p.x, k.y - p.y) < 58) this.openChest(k);
          continue;
        }
        const d = Math.hypot(k.x - p.x, k.y - p.y);
        const popping = k.pop && k.t < k.pop; // (loot bursting out of a chest flies free for a moment)
        if (k.kind === 'up' && !k.home) {
          // (Classic) a 🆙 drifts down slowly, swaying, never pulled in: you have to catch it
          k.vx *= Math.pow(0.25, dt);
          k.vy += (55 - k.vy) * Math.min(1, dt * 1.6);
          k.x = clamp(k.x + (k.vx + Math.sin(k.t * 2.4 + k.id) * 45) * dt, 24, this.F.w - 24);
          k.y = Math.max(24, k.y + k.vy * dt);
          if (d < PLAYER.r + 30 && !popping && this.alive) this.collect(k);
          if (k.t > k.life || k.y > this.F.h + 20) k.gone = true;
          continue;
        }
        if (k.kind !== 'box' && (d < magnet || k.home) && !popping) {
          // (`home`: it comes to you from anywhere)
          const a = Math.atan2(p.y - k.y, p.x - k.x);
          const sp = (k.home ? 600 : 320) + Math.max(0, magnet - d) * 3;
          k.vx = Math.cos(a) * sp;
          k.vy = Math.sin(a) * sp;
        } else {
          k.vx *= Math.pow(0.1, dt);
          k.vy = k.kind === 'box' ? 70 : k.vy * Math.pow(0.1, dt) + 30 * dt;
        }
        k.x = clamp(k.x + k.vx * dt, 10, this.F.w - 10);
        k.y += k.vy * dt;
        if (d < PLAYER.r + 20 && !popping) this.collect(k);
        if (k.t > k.life || k.y > this.F.h + 20) k.gone = true;
      }
      this.pickups = this.pickups.filter((k) => !k.gone);
    }

    collect(k) {
      k.gone = true;
      if (k.kind === 'gem' || k.kind === 'gem5') {
        this.gainXp(k.value || 1);
        this.emit({ type: 'sfx', name: 'gem', quiet: true, x: k.x });
        this.emit({ type: 'got', kind: k.kind, x: k.x, y: k.y });
      } else if (k.kind === 'coin') {
        const v = Math.round((k.value || 1) * (1 + (this.passives.greed || 0) * 0.25) * (this.mutator === 'gold' ? 2 : 1) * (this.pacts.greed ? 2 : 1));
        this.coins += v;
        this.emit({ type: 'sfx', name: 'coin', quiet: true, x: k.x });
        this.emit({ type: 'got', kind: 'coin', x: k.x, y: k.y });
      } else if (k.kind === 'hand') {
        // the original game: high-five the hand
        this.chain += 1;
        this.chainT = CHAIN_WINDOW + 1;
        this.addScore(SCORE.hand * (1 + Math.min(this.chain, 50) * 0.04));
        if (!this.classic) this.coins += 2;
        this.player.squash = 1;
        // every second high-five heals a heart
        // (every one with the Lucky Glove; none at all after the Zombie Deal, or in Nightmare)
        if (this.hearts < this.maxHearts && !this.pacts.zombie && !this.nightmare) {
          this.fives = (this.fives || 0) + 1;
          if (this.fives >= (this.relics.glove ? 1 : 2)) {
            this.fives = 0;
            this.hearts += 1;
            this.emit({ type: 'healed', x: k.x, y: k.y });
          } else this.emit({ type: 'halfHeal', x: k.x, y: k.y });
        }
        this.emit({ type: 'highfive', x: k.x, y: k.y });
        this.emit({ type: 'sfx', name: 'pop', x: k.x });
      } else if (k.kind === 'clock') {
        // ⏰ an alarm clock (golden elites drop them): everything stops for 3 s (the boss for half that)
        this.freezeAll(3);
      } else if (k.kind === 'heart') {
        // a heart from the Lucky Bone or a Classic boss (coins, or points, instead when you are full)
        if (this.hearts < this.maxHearts) {
          this.hearts += 1;
          this.emit({ type: 'healed', x: k.x, y: k.y });
        } else if (this.classic) {
          this.addScore(CLASSIC.upBonus / 2);
          this.emit({ type: 'text', text: `❤️ +${CLASSIC.upBonus / 2}`, x: k.x, y: k.y - 30, color: '#ff9ab0' });
        } else {
          this.coins += 3;
          this.emit({ type: 'text', text: '+3 🪙', x: k.x, y: k.y - 30, color: '#ffe14d' });
        }
      } else if (k.kind === 'up') {
        // (Classic) your gun goes up a level; already at full power, it pays out instead
        if (this.gun() < this.gunTop()) {
          this.setGun(this.gun() + 1);
          const ex = this.gun() >= 7 ? CLASSIC_EXTRAS[this.gun() - 7] : null;
          this.emit({ type: 'gunUp', level: this.gun(), x: k.x, y: k.y, icon: ex ? ex.icon : null, name: ex ? ex.name : null });
          this.emit({ type: 'sfx', name: 'levelup' });
        } else {
          this.addScore(CLASSIC.upBonus);
          this.emit({ type: 'text', text: `MAX POWER +${CLASSIC.upBonus}`, x: k.x, y: k.y - 30, color: '#ffe14d', big: true });
          this.emit({ type: 'sfx', name: 'chime' });
        }
      } else if (k.kind === 'box') this.openBox(k);
    }

    // ---- the shop strip, and the upgrade cards ----

    shopRects() {
      const n = this.shop.length;
      const w = this.wide ? WIDE.shopW : this.F.w / n;
      const x0 = this.wide ? (this.F.w - w * n) / 2 : 0;
      return this.shop.map((item, i) => ({ x: x0 + i * w, y: this.F.h, w, h: DOCK_H, item }));
    }

    // Keyboard shortcuts: buy a shop item from anywhere (no need to fly down), or take an upgrade card.
    buySlot(i) {
      const item = this.shop[i];
      if (!item || !this.alive || this.phase === 'idle') return false;
      const price = this.priceOf(item);
      if (this.coins < price) {
        this.emit({ type: 'text', text: `🪙 ${price} needed`, x: this.player.x, y: this.player.y - 50, color: '#ff8a8a' });
        this.emit({ type: 'sfx', name: 'buzz' });
        return false;
      }
      this.coins -= price;
      this.emit({ type: 'bought', item: item.id, price, slot: i });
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
      const price = this.priceOf(slot.item);
      if (this.coins < price) {
        this.shopHold.t = 0;
        return;
      }
      this.shopHold.t += dt;
      if (this.shopHold.t >= BUY_HOLD) {
        this.shopHold.done = true;
        this.coins -= price;
        this.emit({ type: 'bought', item: slot.item.id, price });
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
      this.emit({ type: 'burst', x: at.x, y: at.y, n, big, kind: at.kind || null, elite: !!at.elite });
    }

    // A small picture of the arena for everybody else's screen: the face, the boss, the nearest enemies and bullets.
    snapshot() {
      const p = this.player;
      const e = [];
      const ne = this.many(26); // (🖥️ Big Screen has more of everything)
      const near = this.enemies.length > ne ? [...this.enemies].sort((a, b) => Math.abs(a.y - p.y) - Math.abs(b.y - p.y)).slice(0, ne) : this.enemies;
      for (const x of near) e.push(ENEMY_KINDS.indexOf(x.kind), Math.round(x.x), Math.round(x.y));
      const f = [];
      for (const x of this.foes.slice(0, this.many(30))) f.push(Math.round(x.x), Math.round(x.y));
      const b = this.boss;
      return {
        t: Math.round(this.t * 1000), // (the arena's own clock, in ms: lets a watcher glide from one picture to the next)
        x: Math.round(p.x), y: Math.round(p.y), h: this.hearts, mh: this.maxHearts, s: this.shield, sc: this.score, c: this.coins, lv: this.level,
        al: this.alive ? 1 : 0, ph: this.phase, ch: this.chain, pw: this.power, fx: Object.keys(this.effects), e, f,
        b: b ? [b.id, Math.round(b.x), Math.round(b.y), Math.round((b.hp / b.maxHp) * 100)] : null,
        rl: Object.keys(this.relics), pc: Object.keys(this.pacts), sy: Object.keys(this.syn), ev: Object.keys(this.evolved), dm: this.damageShare(), bc: this.bestChain, gz: this.grazes,
        w: this.weapons, st: this.stars, gl: this.classic ? this.gun() : 0, bb: this.bombs, m: this.noHitMult(), bm: this.bestMult, k: this.kills, bo: this.bosses, asc: this.ascended ? 1 : 0, hero: this.hero, sp: Math.ceil(this.specialCd),
        fl: this.flawless,
      };
    }
  }

  // a delayed action that follows the arena's own clock (so it works the same in the browser and on the server)
  function setTimeoutLike(arena, seconds, fn) {
    (arena.later ||= []).push({ t: seconds, fn });
  }

  // ---- watching somebody else's arena ----
  // Their pictures (snapshots) come 8 times a second. Drawn as they come, everything in them would jump along in
  // steps, so a watcher shows each arena a moment late and glides everything from one picture to the next.
  // The pictures carry no ids, so things are paired up between two pictures by kind and by being nearest.
  const GLIDE_REACH = 150; // (further apart than this between two pictures: not the same thing)
  function pairUp(prev, cur, stride) {
    // for each thing in `cur` (stride 3: [kind, x, y]; stride 2: [x, y]), the index in `prev` of the same thing, or -1
    const at = stride - 2;
    const n = Math.floor(cur.length / stride);
    const m = Math.floor(prev.length / stride);
    const used = new Uint8Array(m);
    const out = new Int16Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const cx = cur[i * stride + at];
      const cy = cur[i * stride + at + 1];
      let best = -1;
      let bestD = GLIDE_REACH * GLIDE_REACH;
      for (let j = 0; j < m; j++) {
        if (used[j] || (stride === 3 && prev[j * 3] !== cur[i * 3])) continue;
        const dx = prev[j * stride + at] - cx;
        const dy = prev[j * stride + at + 1] - cy;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      }
      if (best >= 0) {
        used[best] = 1;
        out[i] = best;
      }
    }
    return out;
  }
  function pairSnaps(a, b) {
    return { e: pairUp(a.e || [], b.e || [], 3), f: pairUp(a.f || [], b.f || [], 2) };
  }
  // the picture `u` of the way from picture a to picture b (0: a, 1: b; everything that is not a position is b's)
  function blendSnap(a, b, u, pairs) {
    if (!a || !b || !(u < 1)) return b;
    if (!pairs) pairs = pairSnaps(a, b);
    u = Math.max(0, u);
    const mix = (p, q) => p + (q - p) * u;
    const out = { ...b, x: mix(a.x, b.x), y: mix(a.y, b.y) };
    if (a.b && b.b && a.b[0] === b.b[0]) out.b = [b.b[0], mix(a.b[1], b.b[1]), mix(a.b[2], b.b[2]), b.b[3]];
    const glide = (pa, pb, stride, pair) => {
      const at = stride - 2;
      const r = pb.slice();
      for (let i = 0; i < pair.length; i++) {
        const j = pair[i];
        if (j < 0) continue;
        r[i * stride + at] = mix(pa[j * stride + at], pb[i * stride + at]);
        r[i * stride + at + 1] = mix(pa[j * stride + at + 1], pb[i * stride + at + 1]);
      }
      return r;
    };
    out.e = glide(a.e || [], b.e || [], 3, pairs.e);
    out.f = glide(a.f || [], b.f || [], 2, pairs.f);
    return out;
  }

  return {
    FIELD, DOCK_H, AREA, WIDE_FIELD, WIDE_AREA, WIDE, HUNTERS, WARMUP, PLAYER, DOCK_LIMIT, BUY_HOLD, CARD_HOLD, QUICK_HOLD, CHAIN_WINDOW, BOMBS, CLASSIC, CLASSIC_GUN, CLASSIC_EXTRAS, STARS, tierFor,
    NIGHTMARE, FINALE, GARLIC, CORN, WING, NIGHTMARE_NO_HIT, NIGHTMARE_ATTACKS, TOLD, nightmarePlan,
    stageOrder, planRound, classicPlan, EVENTS, BOSS_MODS, ROSTERS,
    ENEMIES, ENEMY_KINDS, BOSSES, ROUNDS, WEAPONS, WEAPON_IDS, MAX_WEAPONS, PASSIVES, PASSIVE_IDS, MAX_PASSIVES,
    RARITY, RELICS, RELIC_IDS, PACTS, PACT_IDS, MAX_PACTS, SYNERGIES, SYNERGY_IDS, SHOT_SRC, DMG_SOURCES, HATS, HAT_IDS, ticketsFor, LOOT, LOOT_RARITY, LOOT_HAT_IDS, lootRoll, lootOwned,
    BOOK_HAT_IDS, STICKERS, STICKER_IDS, STICKER_PAGES, STICKER_RARITY, newCareer, careerFrom, careerAdd, stickersEarned, stickerProgress, stickerOwned, pageDone, bookHats, stickerTilt, Tally,
    EVOLUTIONS, MUTATORS, MUTATOR_IDS, HEROES, HERO_IDS, NOON, LOVE, ZAP_BOSS_REACH, ECLIPSE_REACH, BEAT, SQUID, SNOW, PENGUIN, BUDDY, SLEIGH, BELL, CHORD, POWERS, POWER_IDS, ATTACK_IDS, LUCKY, BOX_ODDS, boxOdds, boxItem, standingOf, luckFor, SHOP_SELF, SHOP_ATTACK, STREAK_ATTACKS, SCORE, NO_HIT, shopFor, xpFor, own, Arena,
    pairSnaps, blendSnap,
  };
});
