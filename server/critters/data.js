// Star Critters: the numbers. Every critter, its element and its job, the team bonuses, the trainers you can be,
// the treats you pick between rounds, the shop odds and the money. (The models are Kenney's Cube Pets, CC0.)

// ---------------------------------------------------------------------------
// Elements: each one beats the next round the wheel (x1.5) and is weak to the one before it (x0.75)
// ---------------------------------------------------------------------------
const TYPES = {
  blaze: { icon: '🔥', name: 'Blaze', color: '#ff7a3d', beats: 'sprout', bonus: [2, 4], text: ['+20% attack', '+45% attack, and hits burn'] },
  sprout: { icon: '🌿', name: 'Sprout', color: '#5fd068', beats: 'rock', bonus: [2, 4], text: ['Heal 3% each second', 'Heal 6% each second'] },
  rock: { icon: '🪨', name: 'Rock', color: '#b08d6a', beats: 'zap', bonus: [2, 4], text: ['Take 18% less damage', 'Take 35% less damage'] },
  zap: { icon: '⚡', name: 'Zap', color: '#ffd23f', beats: 'splash', bonus: [2, 4], text: ['+20% attack speed', '+45% attack speed'] },
  splash: { icon: '💧', name: 'Splash', color: '#4fb3ff', beats: 'blaze', bonus: [2, 4], text: ['Start with 25 energy', 'Start with 50 energy, +3 per hit'] },
};
const TYPE_IDS = Object.keys(TYPES);

const ROLES = {
  guard: { icon: '🛡️', name: 'Guard', bonus: [2, 4], text: ['Guards +300 health', 'Guards +750 health'] },
  brawler: { icon: '🥊', name: 'Brawler', bonus: [2, 4], text: ['Brawlers +20% health and heal on hit', 'Brawlers +45% health and heal more'] },
  shooter: { icon: '🎯', name: 'Shooter', bonus: [2, 4], text: ['Shooters +20% attack speed', 'Shooters +45% attack speed'] },
  mystic: { icon: '🔮', name: 'Mystic', bonus: [2, 4], text: ['Powers +35% stronger', 'Powers +80% stronger'] },
};
const ROLE_IDS = Object.keys(ROLES);

// what each job is like before tier and stars
const BASE = {
  guard: { hp: 720, atk: 42, as: 0.6, range: 1, mana: 90 },
  brawler: { hp: 600, atk: 58, as: 0.75, range: 1, mana: 80 },
  shooter: { hp: 440, atk: 54, as: 0.78, range: 4, mana: 90 },
  mystic: { hp: 450, atk: 38, as: 0.65, range: 3, mana: 70 },
};

// Powers: what happens when the energy bar fills. `p` is the power per star (1, 2, 3).
// bolt: hit the target; nova: hit every enemy within 2 tiles of me; heal: heal the weakest friend;
// shield: shield myself; rally: friends within 2 tiles attack faster for 4 s; stun: hit the target and stun it;
// chain: hit up to n enemies; rain: hit n random enemies; leap: jump onto the farthest enemy and hit it.
const CRITTERS = [
  // tier 1
  { id: 'chick', model: 'animal-chick', name: 'Ember Chick', evo: ['Ember Chick', 'Blaze Hen', 'Phoenix Rooster'], tier: 1, type: 'blaze', role: 'shooter', power: { kind: 'bolt', icon: '🔥', name: 'Spark Spit', p: [160, 260, 420] } },
  { id: 'bunny', model: 'animal-bunny', name: 'Clover Bunny', evo: ['Clover Bunny', 'Meadow Hare', 'Clover King'], tier: 1, type: 'sprout', role: 'brawler', power: { kind: 'shield', icon: '🍀', name: 'Lucky Hop', p: [220, 360, 600] } },
  { id: 'fish', model: 'animal-fish', name: 'Bubble Fish', evo: ['Bubble Fish', 'Bubble Koi', 'Tidal Leviathan'], tier: 1, type: 'splash', role: 'mystic', power: { kind: 'heal', icon: '🫧', name: 'Bubble Bath', p: [180, 280, 450] } },
  { id: 'bee', model: 'animal-bee', name: 'Buzz Bee', evo: ['Buzz Bee', 'Volt Hornet', 'Queen Thunderbee'], tier: 1, type: 'zap', role: 'shooter', power: { kind: 'stun', icon: '🐝', name: 'Sting', p: [120, 200, 320], stun: 1.2 } },
  { id: 'crab', model: 'animal-crab', name: 'Pebble Crab', evo: ['Pebble Crab', 'Boulder Crab', 'Titan Crab'], tier: 1, type: 'rock', role: 'guard', power: { kind: 'shield', icon: '🦀', name: 'Shell Up', p: [260, 420, 700] } },
  { id: 'caterpillar', model: 'animal-caterpillar', name: 'Leafy Crawler', evo: ['Leafy Crawler', 'Leaf Cocoon', 'Storm Moth'], tier: 1, type: 'sprout', role: 'mystic', power: { kind: 'rain', icon: '🍃', name: 'Leaf Storm', p: [90, 150, 240], n: 3 } },
  // tier 2
  { id: 'dog', model: 'animal-dog', name: 'Static Pup', evo: ['Static Pup', 'Spark Hound', 'Thunder Wolf'], tier: 2, type: 'zap', role: 'brawler', power: { kind: 'rally', icon: '🐾', name: 'Good Boy!', p: [0.3, 0.45, 0.7] } },
  { id: 'cat', model: 'animal-cat', name: 'Cinder Cat', evo: ['Cinder Cat', 'Flame Lynx', 'Inferno Panther'], tier: 2, type: 'blaze', role: 'brawler', power: { kind: 'bolt', icon: '😾', name: 'Hiss Swipe', p: [240, 380, 600] } },
  { id: 'pig', model: 'animal-pig', name: 'Mud Pig', evo: ['Mud Pig', 'Mud Boar', 'Swamp Behemoth'], tier: 2, type: 'rock', role: 'guard', power: { kind: 'stun', icon: '💩', name: 'Mud Splat', p: [100, 170, 280], stun: 1.5 } },
  { id: 'penguin', model: 'animal-penguin', name: 'Frost Penguin', evo: ['Frost Penguin', 'Frost Emperor', 'Blizzard Admiral'], tier: 2, type: 'splash', role: 'shooter', power: { kind: 'chain', icon: '❄️', name: 'Ice Skid', p: [140, 230, 370], n: 3 } },
  { id: 'parrot', model: 'animal-parrot', name: 'Flare Parrot', evo: ['Flare Parrot', 'Blaze Macaw', 'Solar Firebird'], tier: 2, type: 'blaze', role: 'mystic', power: { kind: 'nova', icon: '🦜', name: 'Squawk Blast', p: [130, 210, 340] } },
  { id: 'beaver', model: 'animal-beaver', name: 'Dam Beaver', evo: ['Dam Beaver', 'Dam Lord', 'River Titan'], tier: 2, type: 'splash', role: 'guard', power: { kind: 'shield', icon: '🪵', name: 'Log Wall', p: [340, 540, 860] } },
  // tier 3
  { id: 'fox', model: 'animal-fox', name: 'Comet Fox', evo: ['Comet Fox', 'Nova Fox', 'Nine-Comet Kitsune'], tier: 3, type: 'blaze', role: 'mystic', power: { kind: 'rain', icon: '☄️', name: 'Comet Tail', p: [170, 270, 440], n: 4 } },
  { id: 'deer', model: 'animal-deer', name: 'Moss Deer', evo: ['Moss Deer', 'Grove Stag', 'Ancient Forest Elk'], tier: 3, type: 'sprout', role: 'shooter', power: { kind: 'heal', icon: '🌸', name: 'Blossom', p: [280, 450, 720] } },
  { id: 'monkey', model: 'animal-monkey', name: 'Volt Monkey', evo: ['Volt Monkey', 'Storm Ape', 'Tempest Kong'], tier: 3, type: 'zap', role: 'shooter', power: { kind: 'chain', icon: '🍌', name: 'Banana Zap', p: [180, 290, 470], n: 4 } },
  { id: 'hog', model: 'animal-hog', name: 'Boulder Hog', evo: ['Boulder Hog', 'Quake Hog', 'Mountain Tusker'], tier: 3, type: 'rock', role: 'brawler', power: { kind: 'leap', icon: '🪨', name: 'Rock Roll', p: [260, 420, 680] } },
  { id: 'koala', model: 'animal-koala', name: 'Gum Koala', evo: ['Gum Koala', 'Elder Koala', 'Great Gum Guardian'], tier: 3, type: 'sprout', role: 'guard', power: { kind: 'shield', icon: '🌿', name: 'Eucalyptus Nap', p: [480, 760, 1220] } },
  // tier 4
  { id: 'tiger', model: 'animal-tiger', name: 'Blaze Tiger', evo: ['Blaze Tiger', 'Magma Tiger', 'Supernova Tiger'], tier: 4, type: 'blaze', role: 'brawler', power: { kind: 'leap', icon: '🐯', name: 'Fire Pounce', p: [380, 600, 1000] } },
  { id: 'panda', model: 'animal-panda', name: 'Bamboo Panda', evo: ['Bamboo Panda', 'Jade Panda', 'Celestial Panda'], tier: 4, type: 'sprout', role: 'mystic', power: { kind: 'nova', icon: '🎋', name: 'Bamboo Burst', p: [220, 360, 600] } },
  { id: 'polar', model: 'animal-polar', name: 'Glacier Bear', evo: ['Glacier Bear', 'Iceberg Bear', 'Glacier Colossus'], tier: 4, type: 'splash', role: 'guard', power: { kind: 'stun', icon: '🧊', name: 'Glacier Slam', p: [220, 360, 600], stun: 2 } },
  { id: 'giraffe', model: 'animal-giraffe', name: 'Rod Giraffe', evo: ['Rod Giraffe', 'Sky Giraffe', 'Storm Spire Giraffe'], tier: 4, type: 'zap', role: 'shooter', power: { kind: 'rain', icon: '🌩️', name: 'Thunder Neck', p: [200, 320, 540], n: 5 } },
  // tier 5
  { id: 'lion', model: 'animal-lion', name: 'Thunder Lion', evo: ['Thunder Lion', 'Storm King', 'Thunderclap Emperor'], tier: 5, type: 'zap', role: 'brawler', power: { kind: 'nova', icon: '🦁', name: 'Thunder Roar', p: [320, 520, 900] } },
  { id: 'elephant', model: 'animal-elephant', name: 'Mountain Elephant', evo: ['Mountain Elephant', 'Tectonic Elephant', 'World Mammoth'], tier: 5, type: 'rock', role: 'guard', power: { kind: 'stun', icon: '🐘', name: 'Earthquake', p: [200, 330, 560], stun: 1.5, all: true } },
  { id: 'cow', model: 'animal-cow', name: 'Milky Way Cow', evo: ['Milky Way Cow', 'Galaxy Cow', 'Cosmic Moo-ther'], tier: 5, type: 'splash', role: 'mystic', power: { kind: 'heal', icon: '🥛', name: 'Milky Way', p: [300, 480, 800], all: true } },
];
const BY_ID = Object.fromEntries(CRITTERS.map((c) => [c.id, c]));

// a critter's numbers at a star level (1, 2 or 3)
function statsOf(id, star = 1) {
  const c = BY_ID[id];
  const b = BASE[c.role];
  const tierHp = 1 + (c.tier - 1) * 0.22;
  const tierAtk = 1 + (c.tier - 1) * 0.2;
  const s = star === 3 ? 3.4 : star === 2 ? 1.85 : 1; // evolved forms are much stronger
  return {
    name: c.evo[star - 1],
    hp: Math.round(b.hp * tierHp * s),
    atk: Math.round(b.atk * tierAtk * s),
    as: b.as,
    range: b.range,
    mana: b.mana,
    power: c.power.p[star - 1],
  };
}

// ---------------------------------------------------------------------------
// The shop
// ---------------------------------------------------------------------------
const POOL = { 1: 15, 2: 13, 3: 11, 4: 9, 5: 7 }; // copies of each critter in the shared pool
// chance (%) of each tier in a shop slot, by your level
const ODDS = {
  1: [100, 0, 0, 0, 0],
  2: [100, 0, 0, 0, 0],
  3: [75, 25, 0, 0, 0],
  4: [55, 30, 15, 0, 0],
  5: [45, 33, 20, 2, 0],
  6: [30, 40, 25, 5, 0],
  7: [19, 30, 35, 15, 1],
  8: [16, 22, 33, 25, 4],
  9: [10, 18, 27, 33, 12],
};
const XP_TO_NEXT = { 1: 2, 2: 2, 3: 6, 4: 10, 5: 20, 6: 36, 7: 56, 8: 80 };
const MAX_LEVEL = 9;
const SHOP_SIZE = 5;
const BENCH_SIZE = 8;
const BOARD = { cols: 7, rows: 4 }; // your half of the field
const COST = { reroll: 2, xp: 4, xpGain: 4 };
const START_HEALTH = 60;

// ---------------------------------------------------------------------------
// Trainers: who you are. One of three is offered at the start (power: passive, or once a round for gold)
// ---------------------------------------------------------------------------
const TRAINERS = {
  comet: { icon: '☄️', name: 'Captain Comet', text: '+1 gold every round', passive: true },
  nova: { icon: '🔭', name: 'Professor Nova', text: '+2 XP every round', passive: true },
  angler: { icon: '🎣', name: 'Angler Mo', text: 'Reel in (free): swap the first shop critter for one a tier higher', cost: 0 },
  chef: { icon: '🍪', name: 'Chef Biscuit', text: 'Snack: a random critter on your field gets +10% for good', cost: 2 },
  kit: { icon: '🧲', name: 'Collector Kit', text: 'Every evolution pays 2 gold', passive: true },
  warden: { icon: '🛡️', name: 'Warden Ox', text: 'Your front row starts each fight with a 350 shield', passive: true },
  lou: { icon: '🎲', name: 'Lucky Lou', text: 'Roll the dice: win 1 to 6 gold', cost: 2 },
  starling: { icon: '🌟', name: 'Starling', text: 'Lose 3 less health every time you lose', passive: true },
};
const TRAINER_IDS = Object.keys(TRAINERS);

// ---------------------------------------------------------------------------
// Treats: the roguelite picks (one of three, every few rounds)
// ---------------------------------------------------------------------------
const TREATS = {
  bowl: { icon: '🥣', name: 'Golden Bowl', text: '+2 gold every round' },
  slot: { icon: '➕', name: 'Bigger Field', text: '+1 critter on the field' },
  clover: { icon: '🍀', name: 'Four-Leaf Clover', text: 'Better shop odds' },
  spice: { icon: '🌶️', name: 'Spicy Snacks', text: 'All critters +15% attack' },
  coat: { icon: '🧥', name: 'Thick Coats', text: 'All critters take 12% less damage' },
  zoom: { icon: '💨', name: 'Zoomies', text: 'All critters +15% attack speed' },
  hearty: { icon: '🍖', name: 'Hearty Meal', text: 'All critters +18% health' },
  piggy: { icon: '🐖', name: 'Piggy Bank', text: '+12 gold right now' },
  bandage: { icon: '🩹', name: 'Plasters', text: 'Heal 15 health' },
  battery: { icon: '🔋', name: 'Full Battery', text: 'All critters start with 35 energy' },
  twins: { icon: '🥚', name: 'Twin Egg', text: 'Your next 3 buys come with a free copy' },
  bag: { icon: '🎒', name: 'Item Bag', text: 'Two random items' },
  charm_blaze: { icon: '🔥', name: 'Blaze Charm', text: 'Counts as one more Blaze', type: 'blaze' },
  charm_sprout: { icon: '🌿', name: 'Sprout Charm', text: 'Counts as one more Sprout', type: 'sprout' },
  charm_rock: { icon: '🪨', name: 'Rock Charm', text: 'Counts as one more Rock', type: 'rock' },
  charm_zap: { icon: '⚡', name: 'Zap Charm', text: 'Counts as one more Zap', type: 'zap' },
  charm_splash: { icon: '💧', name: 'Splash Charm', text: 'Counts as one more Splash', type: 'splash' },
};
const TREAT_IDS = Object.keys(TREATS);

// ---------------------------------------------------------------------------
// Held items: won from wild critters and Gym Leaders, dragged onto a critter (2 each at most; they come back when
// it is sold). `stat` is what they change in a fight.
// ---------------------------------------------------------------------------
const ITEMS = {
  berry: { icon: '🍓', name: 'Power Berry', text: '+25% attack' },
  apple: { icon: '🍎', name: 'Big Apple', text: '+30% health' },
  banana: { icon: '🍌', name: 'Zoom Banana', text: '+25% attack speed' },
  juice: { icon: '🧃', name: 'Energy Juice', text: 'Starts with 40 energy, +2 per hit' },
  helmet: { icon: '⛑️', name: 'Tough Helmet', text: 'Takes 20% less damage' },
  charcoal: { icon: '🔥', name: 'Charcoal', text: 'Hits make the target burn' },
  honey: { icon: '🍯', name: 'Honey Pot', text: 'Heals 15% of the damage it deals' },
  bell: { icon: '🔔', name: 'Calm Bell', text: 'Heals 3% health each second' },
  scarf: { icon: '🧣', name: 'Lucky Scarf', text: '25% chance to hit twice' },
  orb: { icon: '🔮', name: 'Power Orb', text: 'Its power is 40% stronger' },
  boots: { icon: '👟', name: 'Dash Boots', text: 'Walks twice as fast, +1 reach' },
  thorns: { icon: '🌵', name: 'Cactus Coat', text: 'Attackers take 25% of their hit back' },
};
const ITEM_IDS = Object.keys(ITEMS);
const MAX_ITEMS = 2;

// ---------------------------------------------------------------------------
// The rounds: wild critters early on, a Gym Leader every few rounds, and treats after them
// ---------------------------------------------------------------------------
const WILD = {
  1: { name: 'Wild Critters', units: [['chick', 1, 2, 0], ['bunny', 1, 4, 0]] },
  2: { name: 'Wild Critters', units: [['crab', 1, 3, 0], ['bee', 1, 1, 1], ['fish', 1, 5, 1]] },
  3: { name: 'Wild Pack', units: [['cat', 1, 2, 0], ['pig', 1, 4, 0], ['penguin', 1, 3, 2]] },
  7: { name: 'Gym Leader Fern', gym: true, icon: '🌿', units: [['koala', 2, 3, 0], ['deer', 2, 2, 2], ['deer', 1, 4, 2], ['bunny', 2, 1, 0], ['caterpillar', 2, 5, 1]] },
  13: { name: 'Gym Leader Blaze', gym: true, icon: '🔥', units: [['tiger', 2, 3, 0], ['cat', 2, 2, 0], ['cat', 2, 4, 0], ['fox', 2, 2, 2], ['parrot', 2, 4, 2], ['chick', 3, 3, 3]] },
  19: { name: 'Gym Leader Storm', gym: true, icon: '⚡', units: [['lion', 2, 3, 0], ['dog', 3, 2, 0], ['polar', 2, 4, 0], ['giraffe', 2, 1, 2], ['monkey', 3, 5, 2], ['bee', 3, 3, 3], ['penguin', 3, 2, 3]] },
  25: { name: 'The Champion', gym: true, icon: '🏆', units: [['elephant', 3, 3, 0], ['lion', 2, 2, 0], ['tiger', 2, 4, 0], ['cow', 2, 3, 3], ['giraffe', 3, 1, 2], ['panda', 2, 5, 2], ['fox', 3, 2, 3], ['monkey', 3, 4, 3]] },
};
const TREAT_ROUNDS = [4, 8, 14, 20, 26];
const MAX_ROUNDS = 34;

const TIMES = { pick: 14, shop: 30, firstShop: 22, treat: 12, fightMax: 32, afterFight: 3, countdown: 3 };

function roundPay(round) {
  return round === 1 ? 3 : round === 2 ? 4 : 5;
}

module.exports = {
  TYPES, TYPE_IDS, ROLES, ROLE_IDS, BASE, CRITTERS, BY_ID, statsOf,
  POOL, ODDS, XP_TO_NEXT, MAX_LEVEL, SHOP_SIZE, BENCH_SIZE, BOARD, COST, START_HEALTH,
  TRAINERS, TRAINER_IDS, TREATS, TREAT_IDS, ITEMS, ITEM_IDS, MAX_ITEMS, WILD, TREAT_ROUNDS, MAX_ROUNDS, TIMES, roundPay,
};
